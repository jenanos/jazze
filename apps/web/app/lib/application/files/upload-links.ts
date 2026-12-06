import { createHash, randomBytes } from "node:crypto";

import { prisma } from "@repo/db";

import { canEdit, visibleWhere } from "../access";
import { getApplicationContext, type ApplicationContext } from "../context";
import { ApplicationError, isApplicationError } from "../errors";
import { addSongFile } from "./service";

/**
 * Upload links (ADR 0004, after home-inventory ADR 0011). MCP tools take JSON,
 * and a PDF as base64 in a tool call would fill the assistant's context, so an
 * assistant asks for a link and uploads with `curl -F file=@note.pdf <url>`.
 *
 * The token is the credential, like a password reset link: 256 random bits,
 * shown once, stored only as a SHA-256 hash, valid for a short time and a
 * bounded number of files, and bound to one song. Uploads still run as the
 * user who created the link, through the same service as the web app, so the
 * song's edit rule applies again on every file.
 */

export const UPLOAD_LINK_TTL_MINUTES = 30;
export const UPLOAD_LINK_MAX_FILES = 20;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** A token that is not even the right shape never reaches the database. */
function isTokenShaped(token: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

function expiredLink() {
  return new ApplicationError(
    "NOT_FOUND",
    "Lenken er ugyldig, utløpt eller brukt opp. Be om en ny.",
  );
}

export async function createSongFileUploadLink(
  context: ApplicationContext,
  songId: string,
  options: { clientId?: string | null; now?: Date } = {},
) {
  const song = await prisma.song.findFirst({
    where: { AND: [{ id: songId }, visibleWhere(context)] },
    select: { id: true, title: true, userId: true, visibility: true, groupId: true },
  });
  if (!song) {
    throw new ApplicationError("NOT_FOUND", "Fant ingen låt med den ID-en.");
  }
  if (!canEdit(context, song)) {
    throw new ApplicationError(
      "FORBIDDEN",
      "Du kan se denne låten, men ikke endre den.",
    );
  }

  const token = randomBytes(32).toString("base64url");
  const now = options.now ?? new Date();
  const expiresAt = new Date(now.getTime() + UPLOAD_LINK_TTL_MINUTES * 60_000);

  await prisma.songFileUploadLink.create({
    data: {
      tokenHash: hashToken(token),
      songId: song.id,
      createdById: context.userId,
      clientId: options.clientId ?? null,
      maxFiles: UPLOAD_LINK_MAX_FILES,
      expiresAt,
    },
  });

  return {
    token,
    songId: song.id,
    songTitle: song.title,
    expiresAt,
    maxFiles: UPLOAD_LINK_MAX_FILES,
  };
}

/**
 * Whether the link can still take a file. Checked before the upload's body
 * is read, so a wrong or expired token costs the server nothing.
 */
export async function isUploadLinkUsable(token: string, now: Date = new Date()) {
  if (!isTokenShaped(token)) return false;
  const link = await prisma.songFileUploadLink.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { expiresAt: true, usedCount: true, maxFiles: true },
  });
  return !!link && link.expiresAt > now && link.usedCount < link.maxFiles;
}

/**
 * Stores one file through the link. A slot is claimed atomically first, so
 * parallel uploads cannot exceed `maxFiles`; a failed upload gives it back.
 */
export async function uploadWithLink(
  token: string,
  file: { bytes: Uint8Array; fileName?: string | null },
  now: Date = new Date(),
) {
  if (!isTokenShaped(token)) throw expiredLink();
  const tokenHash = hashToken(token);

  const link = await prisma.songFileUploadLink.findUnique({
    where: { tokenHash },
  });
  if (!link) throw expiredLink();

  const claimed = await prisma.songFileUploadLink.updateMany({
    where: {
      tokenHash,
      expiresAt: { gt: now },
      usedCount: { lt: link.maxFiles },
    },
    data: { usedCount: { increment: 1 } },
  });
  if (claimed.count === 0) throw expiredLink();

  try {
    const context = await getApplicationContext(link.createdById);
    const result = await addSongFile(context, link.songId, {
      bytes: file.bytes,
      fileName: file.fileName,
      source: "upload_link",
    });
    return { ...result, songId: link.songId };
  } catch (error) {
    await prisma.songFileUploadLink.updateMany({
      where: { tokenHash, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
    // Lost access to the song since the link was made: the link is dead.
    if (
      isApplicationError(error) &&
      (error.code === "FORBIDDEN" || error.code === "NOT_FOUND")
    ) {
      throw expiredLink();
    }
    throw error;
  }
}

/** Housekeeping: expired links are useless; every use checks expiry anyway. */
export async function deleteExpiredUploadLinks(now: Date = new Date()) {
  const result = await prisma.songFileUploadLink.deleteMany({
    where: { expiresAt: { lt: now } },
  });
  return result.count;
}
