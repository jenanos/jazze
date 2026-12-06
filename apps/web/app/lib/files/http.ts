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

/**
 * Reads the files of an upload: multipart with one or more `file` fields, or
 * the raw file as the body (`?filename=` names it). Returns an error message
 * instead when the request cannot be used.
 */
export async function readUploadedFiles(
  request: Request,
): Promise<IncomingFile[] | string> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_REQUEST_BYTES) return "Forespørselen er for stor.";

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.startsWith("multipart/form-data")) {
      const form = await request.formData();
      const parts = form
        .getAll("file")
        .filter((value): value is File => value instanceof File);
      if (parts.length > MAX_FILES_PER_REQUEST) {
        return `Maks ${MAX_FILES_PER_REQUEST} filer per forespørsel.`;
      }
      const files = await Promise.all(
        parts.map(async (part) => ({
          bytes: new Uint8Array(await part.arrayBuffer()),
          fileName: part.name || null,
        })),
      );
      return files.length > 0 ? files : "Ingen fil ble sendt (feltet heter file).";
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength === 0) return "Ingen fil ble sendt.";
    return [
      { bytes, fileName: new URL(request.url).searchParams.get("filename") },
    ];
  } catch {
    return "Kunne ikke lese filen.";
  }
}
