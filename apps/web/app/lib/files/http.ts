import type { SongFileSummary } from "../application/files/service";

/** HTTP helpers for the song-file routes (ADR 0004). */

/** Most files one request may carry; an upload link caps the total. */
export const MAX_FILES_PER_REQUEST = 10;
/** Whole request; next.config.ts lets the proxy buffer this much. */
export const MAX_REQUEST_BYTES = 100 * 1024 * 1024;

export function songFileUrl(fileId: string) {
  return `/api/song-files/${encodeURIComponent(fileId)}`;
}

export function serializeSongFile(file: SongFileSummary) {
  return {
    id: file.id,
    fileName: file.fileName,
    mimeType: file.mimeType,
    size: file.size,
    createdAt: file.createdAt.toISOString(),
    url: songFileUrl(file.id),
  };
}

/**
 * Upload and delete authenticate with a cookie, so a cross-site request is
 * refused on top of SameSite=Lax. `fetch` always sends Origin on POST/DELETE.
 */
export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export type IncomingFile = { bytes: Uint8Array; fileName: string | null };
export type UploadReadError = { status: 400 | 413; message: string };

function readError(status: 400 | 413, message: string): UploadReadError {
  return { status, message };
}

/**
 * Reads the body, but never more than `limit` bytes: a client can leave out
 * Content-Length (chunked upload) or lie in it, so the bytes are counted as
 * they arrive and reading stops at the limit. Null means too large.
 */
export async function readBodyWithLimit(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/**
 * Reads the files of an upload: multipart with one or more `file` fields, or
 * the raw file as the body (`?filename=` names it). Returns the status and
 * message to answer with instead when the request cannot be used.
 */
export async function readUploadedFiles(
  request: Request,
  limit = MAX_REQUEST_BYTES,
): Promise<IncomingFile[] | UploadReadError> {
  try {
    const body = await readBodyWithLimit(request, limit);
    if (!body) return readError(413, "Forespørselen er for stor.");

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.startsWith("multipart/form-data")) {
      // The body is already read and bounded; parse it from memory.
      const form = await new Response(body, {
        headers: { "content-type": contentType },
      }).formData();
      const parts = form
        .getAll("file")
        .filter((value): value is File => value instanceof File);
      if (parts.length > MAX_FILES_PER_REQUEST) {
        return readError(400, `Maks ${MAX_FILES_PER_REQUEST} filer per forespørsel.`);
      }
      const files = await Promise.all(
        parts.map(async (part) => ({
          bytes: new Uint8Array(await part.arrayBuffer()),
          fileName: part.name || null,
        })),
      );
      return files.length > 0
        ? files
        : readError(400, "Ingen fil ble sendt (feltet heter file).");
    }
    if (body.byteLength === 0) return readError(400, "Ingen fil ble sendt.");
    return [
      { bytes: body, fileName: new URL(request.url).searchParams.get("filename") },
    ];
  } catch {
    return readError(400, "Kunne ikke lese filen.");
  }
}
