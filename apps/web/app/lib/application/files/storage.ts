import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  access,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";

import { ApplicationError } from "../errors";

/**
 * Original files on disk (ADR 0004). A file is stored once under its SHA-256,
 * `<dir>/<first two hex>/<sha256>`, and never changed: the same bytes have
 * the same name, so a second upload of a file costs nothing, and a backup
 * only ever needs to copy new names. In production the directory is a
 * Hetzner volume mounted into the container (JAZZE_FILES_DIR).
 */

const SHA256 = /^[0-9a-f]{64}$/;

export function filesDirectory(
  environment: Record<string, string | undefined> = process.env,
): string | null {
  const configured = environment.JAZZE_FILES_DIR?.trim();
  if (configured) return path.resolve(configured);
  // A developer machine keeps files next to the app; production must say where.
  if (environment.NODE_ENV !== "production") {
    return path.resolve(process.cwd(), ".data/files");
  }
  return null;
}

function requireDirectory() {
  const directory = filesDirectory();
  if (!directory) {
    throw new ApplicationError(
      "INTERNAL_ERROR",
      "Fillagring er ikke satt opp på serveren (JAZZE_FILES_DIR).",
    );
  }
  return directory;
}

export function sha256Hex(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function blobPath(directory: string, sha256: string) {
  if (!SHA256.test(sha256)) throw new Error("Invalid SHA-256");
  return path.join(directory, sha256.slice(0, 2), sha256);
}

async function exists(file: string) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes the bytes under their hash and returns it. The file is written to a
 * temporary name, flushed to disk and renamed, so a crash never leaves a
 * half-written file under a real name.
 */
export async function writeBlob(bytes: Uint8Array): Promise<string> {
  const directory = requireDirectory();
  const sha256 = sha256Hex(bytes);
  const target = blobPath(directory, sha256);
  if (await exists(target)) return sha256;

  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp-${randomBytes(6).toString("hex")}`;
  const handle = await open(temporary, "wx", 0o640);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return sha256;
}

export async function blobSize(sha256: string): Promise<number | null> {
  try {
    return (await stat(blobPath(requireDirectory(), sha256))).size;
  } catch {
    return null;
  }
}

/** A Web stream of the file, for a Response body. */
export function readBlobStream(sha256: string): ReadableStream<Uint8Array> {
  const stream = createReadStream(blobPath(requireDirectory(), sha256));
  return new ReadableStream({
    start(controller) {
      stream.on("data", (chunk) =>
        controller.enqueue(
          typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk),
        ),
      );
      stream.on("end", () => controller.close());
      stream.on("error", (error) => controller.error(error));
    },
    cancel() {
      stream.destroy();
    },
  });
}

export async function deleteBlob(sha256: string) {
  await rm(blobPath(requireDirectory(), sha256), { force: true });
}

export type StoredBlob = {
  path: string;
  /** Null for a leftover temporary file. */
  sha256: string | null;
  modifiedAt: Date;
};

/** Every file in the store, for the cleanup. Empty when there is no store yet. */
export async function listBlobs(): Promise<StoredBlob[]> {
  const directory = filesDirectory();
  if (!directory) return [];
  let buckets: string[];
  try {
    buckets = await readdir(directory);
  } catch {
    return [];
  }

  const blobs: StoredBlob[] = [];
  for (const bucket of buckets) {
    if (!/^[0-9a-f]{2}$/.test(bucket)) continue;
    const bucketPath = path.join(directory, bucket);
    for (const name of await readdir(bucketPath)) {
      const file = path.join(bucketPath, name);
      const info = await stat(file);
      if (!info.isFile()) continue;
      const isBlob = SHA256.test(name) && name.startsWith(bucket);
      const isTemporary = /^[0-9a-f]{64}\.tmp-[0-9a-f]+$/.test(name);
      if (!isBlob && !isTemporary) continue;
      blobs.push({ path: file, sha256: isBlob ? name : null, modifiedAt: info.mtime });
    }
  }
  return blobs;
}

/** Removes a leftover temporary file found by `listBlobs`. */
export async function removeStray(file: string) {
  await rm(file, { force: true });
}
