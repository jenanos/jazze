/**
 * The file types Jazze keeps as originals, recognised from the bytes (magic
 * numbers), never from the file name or the type the client claims.
 */

export type DetectedFileType = {
  mimeType: string;
  extension: string;
  /** Browsers can show it inline. */
  inline: boolean;
};

const PDF = { mimeType: "application/pdf", extension: "pdf", inline: true };
const JPEG = { mimeType: "image/jpeg", extension: "jpg", inline: true };
const PNG = { mimeType: "image/png", extension: "png", inline: true };
const WEBP = { mimeType: "image/webp", extension: "webp", inline: true };
const GIF = { mimeType: "image/gif", extension: "gif", inline: true };
const TIFF = { mimeType: "image/tiff", extension: "tif", inline: false };
const HEIC = { mimeType: "image/heic", extension: "heic", inline: false };

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function ascii(bytes: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...bytes.subarray(start, end));
}

export function detectFileType(bytes: Uint8Array): DetectedFileType | null {
  // PDF readers accept the header anywhere in the first 1024 bytes.
  const head = ascii(bytes, 0, Math.min(bytes.length, 1024));
  if (head.includes("%PDF-")) return PDF;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return JPEG;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return PNG;
  }
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") {
    return WEBP;
  }
  if (ascii(bytes, 0, 4) === "GIF8") return GIF;
  if (
    startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) ||
    startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])
  ) {
    return TIFF;
  }
  if (ascii(bytes, 4, 8) === "ftyp") {
    const brand = ascii(bytes, 8, 12);
    if (["heic", "heix", "heim", "heis", "mif1", "msf1"].includes(brand)) {
      return HEIC;
    }
  }
  return null;
}

export const ALLOWED_FILE_TYPES_TEXT = "PDF, JPEG, PNG, WebP, GIF, TIFF eller HEIC";
