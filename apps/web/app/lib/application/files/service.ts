import { prisma, Prisma } from "@repo/db";

import { canEdit, visibleWhere } from "../access";
import type { ApplicationContext } from "../context";
import { ApplicationError } from "../errors";
import { validationError } from "../mutations";
import { ALLOWED_FILE_TYPES_TEXT, detectFileType } from "./file-type";
import {
  blobSize,
  deleteBlob,
  listBlobs,
  readBlobStream,
  removeStray,
  writeBlob,
} from "./storage";

/**
 * Original files of a song (ADR 0004). A file follows its song: whoever can
 * see the song can see and download its files, and whoever can edit the song
 * can add and remove them. The bytes are stored once per content on disk;
 * rows point at them by SHA-256.
 */

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILES_PER_SONG = 20;
const MAX_FILE_NAME_LENGTH = 255;

export type SongFileSource = "web" | "upload_link";

export type SongFileSummary = {
  id: string;
  songId: string;
  fileName: string;
  mimeType: string;
  size: number;
  sha256: string;
  createdAt: Date;
};

const fileSelect = {
  id: true,
  songId: true,
  fileName: true,
  mimeType: true,
  size: true,
  sha256: true,
  createdAt: true,
} satisfies Prisma.SongFileSelect;

function songNotFound(): never {
  throw new ApplicationError("NOT_FOUND", "Fant ingen låt med den ID-en.");
}

function fileNotFound(): never {
  throw new ApplicationError("NOT_FOUND", "Fant ingen fil med den ID-en.");
}

/** Keeps the name readable but safe to show and to put in a header. */
export function cleanFileName(name: string | null | undefined, extension: string) {
  const base = (name ?? "")
    .split(/[\\/]/)
    .pop()!
    // Control characters and quotes have no place in a file name.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .trim()
    .slice(0, MAX_FILE_NAME_LENGTH);
  return base || `original.${extension}`;
}

async function editableSong(context: ApplicationContext, songId: string) {
  const song = await prisma.song.findFirst({
    where: { AND: [{ id: songId }, visibleWhere(context)] },
    select: { id: true, userId: true, visibility: true, groupId: true },
  });
  if (!song) songNotFound();
  if (!canEdit(context, song)) {
    throw new ApplicationError(
      "FORBIDDEN",
      "Du kan se denne låten, men ikke endre den.",
    );
  }
  return song;
}

export async function listSongFiles(
  context: ApplicationContext,
  songId: string,
): Promise<SongFileSummary[]> {
  const visible = await prisma.song.count({
    where: { AND: [{ id: songId }, visibleWhere(context)] },
  });
  if (visible === 0) songNotFound();

  return prisma.songFile.findMany({
    where: { songId },
    select: fileSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export type AddSongFileResult = {
  file: SongFileSummary;
  /** The song already had a file with exactly these bytes; nothing was added. */
  duplicate: boolean;
};

export async function addSongFile(
  context: ApplicationContext,
  songId: string,
  input: { bytes: Uint8Array; fileName?: string | null; source: SongFileSource },
): Promise<AddSongFileResult> {
  await editableSong(context, songId);

  if (input.bytes.byteLength === 0) validationError("Filen er tom.");
  if (input.bytes.byteLength > MAX_FILE_BYTES) {
    validationError(
      `Filen er for stor. Maks ${MAX_FILE_BYTES / 1024 / 1024} MB per fil.`,
    );
  }
  const type = detectFileType(input.bytes);
  if (!type) {
    validationError(
      `Filtypen støttes ikke. Last opp ${ALLOWED_FILE_TYPES_TEXT}.`,
    );
  }

  // Bytes first, row second: a crash in between leaves an unreferenced file,
  // which the cleanup removes, never a row without its file.
  const sha256 = await writeBlob(input.bytes);

  return withBlobLock(sha256, async (tx) => {
    const existing = await tx.songFile.findUnique({
      where: { songId_sha256: { songId, sha256 } },
      select: fileSelect,
    });
    if (existing) {
      await ensureBlob(sha256, input.bytes);
      return { file: existing, duplicate: true };
    }

    const count = await tx.songFile.count({ where: { songId } });
    if (count >= MAX_FILES_PER_SONG) {
      validationError(`En låt kan ha maks ${MAX_FILES_PER_SONG} filer.`);
    }

    const file = await tx.songFile.create({
      data: {
        songId,
        sha256,
        fileName: cleanFileName(input.fileName, type.extension),
        mimeType: type.mimeType,
        size: input.bytes.byteLength,
        source: input.source,
        uploadedById: context.userId,
      },
      select: fileSelect,
    });
    // A delete of the last row for these bytes may have removed the file
    // after writeBlob above; it cannot run again until this commits.
    await ensureBlob(sha256, input.bytes);
    return { file, duplicate: false };
  });
}

type Tx = Prisma.TransactionClient;

/**
 * Runs `work` in a transaction holding a lock on one file hash. Adding a row
 * for the bytes and deleting the bytes when no row is left both take it, so
 * a delete can never remove a file a new row is about to point at: either the
 * delete sees the committed row, or the upload runs after it and writes the
 * file again.
 */
async function withBlobLock<T>(sha256: string, work: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`song_file:${sha256}`}, 0))`;
      return work(tx);
    },
    // Writing a large file again inside the lock can take a while.
    { timeout: 60_000, maxWait: 30_000 },
  );
}

/** Writes the bytes again if their file is missing. */
async function ensureBlob(sha256: string, bytes: Uint8Array) {
  if ((await blobSize(sha256)) === null) await writeBlob(bytes);
}

/** The file's metadata and its bytes as a stream, if the caller may read the song. */
export async function openSongFile(context: ApplicationContext, fileId: string) {
  const file = await prisma.songFile.findFirst({
    where: { id: fileId, song: visibleWhere(context) },
    select: fileSelect,
  });
  if (!file) fileNotFound();
  return { file, stream: () => readBlobStream(file.sha256) };
}

export async function deleteSongFile(
  context: ApplicationContext,
  fileId: string,
): Promise<void> {
  const file = await prisma.songFile.findFirst({
    where: { id: fileId, song: visibleWhere(context) },
    select: { id: true, songId: true, sha256: true },
  });
  if (!file) fileNotFound();
  await editableSong(context, file.songId);

  await prisma.songFile.delete({ where: { id: file.id } });
  await deleteUnreferencedBlobs([file.sha256]);
}

/**
 * Removes the files no row points at any more, e.g. after a song with files
 * was deleted. A file another song still uses is kept.
 */
export async function deleteUnreferencedBlobs(sha256s: string[]) {
  const unique = [...new Set(sha256s)];
  if (unique.length === 0) return 0;
  const stillUsed = new Set(
    (
      await prisma.songFile.findMany({
        where: { sha256: { in: unique } },
        select: { sha256: true },
      })
    ).map((row) => row.sha256),
  );
  let deleted = 0;
  for (const sha256 of unique) {
    if (stillUsed.has(sha256)) continue;
    // Checked again under the lock: an upload may have added a row since.
    const removed = await withBlobLock(sha256, async (tx) => {
      if ((await tx.songFile.count({ where: { sha256 } })) > 0) return false;
      await deleteBlob(sha256);
      return true;
    });
    if (removed) deleted += 1;
  }
  return deleted;
}

/**
 * Housekeeping: removes files on disk that no row points at and that are older
 * than `graceMs`, plus temporary files a crashed write left behind. The grace
 * period keeps a file whose row is about to be written.
 */
export async function sweepUnreferencedBlobs(
  graceMs = 24 * 60 * 60 * 1000,
  now = new Date(),
): Promise<number> {
  const found = await listBlobs();
  const cutoff = now.getTime() - graceMs;
  const old = found.filter((blob) => blob.modifiedAt.getTime() < cutoff);

  let deleted = 0;
  const hashes = old.filter((blob) => blob.sha256).map((blob) => blob.sha256!);
  for (let index = 0; index < hashes.length; index += 500) {
    deleted += await deleteUnreferencedBlobs(hashes.slice(index, index + 500));
  }
  for (const blob of old) {
    if (blob.sha256) continue;
    await removeStray(blob.path);
    deleted += 1;
  }
  return deleted;
}
