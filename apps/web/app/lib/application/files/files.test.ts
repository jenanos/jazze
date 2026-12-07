import { mkdtemp, readdir, readFile, rm, utimes, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { detectFileType } from "./file-type";
import { cleanFileName } from "./service";
import {
  blobPath,
  filesDirectory,
  listBlobs,
  sha256Hex,
  writeBlob,
} from "./storage";
import { readBodyWithLimit, readUploadedFiles } from "../../files/http";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("detectFileType", () => {
  it("recognises the types Jazze keeps", () => {
    expect(detectFileType(text("%PDF-1.7\n…"))?.mimeType).toBe("application/pdf");
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))?.mimeType).toBe("image/jpeg");
    expect(
      detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))?.mimeType,
    ).toBe("image/png");
    expect(detectFileType(text("RIFF\0\0\0\0WEBPVP8 "))?.mimeType).toBe("image/webp");
    expect(detectFileType(text("\0\0\0\x18ftypheic"))?.mimeType).toBe("image/heic");
    expect(detectFileType(bytes(0x49, 0x49, 0x2a, 0x00))?.mimeType).toBe("image/tiff");
  });

  it("finds a PDF header after leading junk, as readers do", () => {
    expect(detectFileType(text("\n\n  %PDF-1.4"))?.extension).toBe("pdf");
  });

  it("refuses everything else, whatever the name says", () => {
    expect(detectFileType(text("<html><script>"))).toBeNull();
    expect(detectFileType(text("PK\x03\x04 a zip"))).toBeNull();
    expect(detectFileType(new Uint8Array())).toBeNull();
  });
});

describe("cleanFileName", () => {
  it("keeps the base name and drops paths, quotes and control characters", () => {
    expect(cleanFileName("C:\\noter\\Dans dans dans.pdf", "pdf")).toBe("Dans dans dans.pdf");
    expect(cleanFileName('../x"y\n.pdf', "pdf")).toBe("xy.pdf");
    expect(cleanFileName("Kjærlighed – å.pdf", "pdf")).toBe("Kjærlighed – å.pdf");
  });

  it("names a nameless file by its type", () => {
    expect(cleanFileName(null, "jpg")).toBe("original.jpg");
    expect(cleanFileName("   ", "pdf")).toBe("original.pdf");
  });
});

describe("storage", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "jazze-files-"));
    vi.stubEnv("JAZZE_FILES_DIR", directory);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(directory, { recursive: true, force: true });
  });

  it("stores bytes once under their SHA-256", async () => {
    const content = text("%PDF-1.7 hello");
    const sha256 = await writeBlob(content);
    expect(sha256).toBe(sha256Hex(content));
    expect(await writeBlob(content)).toBe(sha256);

    const file = blobPath(directory, sha256);
    expect(file).toBe(path.join(directory, sha256.slice(0, 2), sha256));
    expect(new Uint8Array(await readFile(file))).toEqual(content);
    // No temporary file is left behind.
    expect(await readdir(path.dirname(file))).toEqual([sha256]);
  });

  it("lists blobs and leftover temporary files, nothing else", async () => {
    const sha256 = await writeBlob(text("%PDF-1.7 a"));
    const bucket = path.join(directory, sha256.slice(0, 2));
    await writeFile(path.join(bucket, `${sha256}.tmp-abc123`), "half");
    await writeFile(path.join(bucket, "README"), "not ours");
    await mkdir(path.join(directory, "other"));
    const old = new Date("2026-01-01T00:00:00Z");
    await utimes(path.join(bucket, sha256), old, old);

    const blobs = await listBlobs();
    expect(blobs.map((blob) => blob.sha256).sort()).toEqual([sha256, null].sort());
    expect(blobs.find((blob) => blob.sha256 === sha256)?.modifiedAt).toEqual(old);
  });

  it("refuses a path that is not a SHA-256", () => {
    expect(() => blobPath(directory, "../../etc/passwd")).toThrow();
  });

  it("needs JAZZE_FILES_DIR in production", () => {
    expect(filesDirectory({ NODE_ENV: "production" })).toBeNull();
    expect(filesDirectory({ NODE_ENV: "production", JAZZE_FILES_DIR: "/data/files" })).toBe(
      "/data/files",
    );
    expect(filesDirectory({ NODE_ENV: "development" })).toMatch(/\.data\/files$/);
  });
});

describe("readUploadedFiles", () => {
  it("reads every file field of a multipart body", async () => {
    const form = new FormData();
    form.append("file", new File([text("%PDF-1.7")], "a.pdf"));
    form.append("file", new File([bytes(0xff, 0xd8, 0xff)], "b.jpg"));
    const files = await readUploadedFiles(
      new Request("https://jazze.test/api/upload-links/x", { method: "POST", body: form }),
    );
    expect(Array.isArray(files) && files.map((file) => file.fileName)).toEqual(["a.pdf", "b.jpg"]);
  });

  it("takes a raw body named by ?filename=", async () => {
    const files = await readUploadedFiles(
      new Request("https://jazze.test/api/upload-links/x?filename=c.pdf", {
        method: "POST",
        headers: { "content-type": "application/pdf" },
        body: text("%PDF-1.7"),
      }),
    );
    expect(Array.isArray(files) && files[0]?.fileName).toBe("c.pdf");
  });

  it("explains an empty or oversized request", async () => {
    expect(
      await readUploadedFiles(
        new Request("https://jazze.test/x", { method: "POST", body: new FormData() }),
      ),
    ).toEqual({ status: 400, message: "Ingen fil ble sendt (feltet heter file)." });
    expect(
      await readUploadedFiles(
        new Request("https://jazze.test/x", {
          method: "POST",
          headers: { "content-length": String(200 * 1024 * 1024) },
          body: "x",
        }),
      ),
    ).toEqual({ status: 413, message: "Forespørselen er for stor." });
  });
});

/** A chunked request body: no Content-Length, as curl sends with -T -. */
function streamedRequest(chunks: number, chunkSize: number) {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= chunks) return controller.close();
      sent += 1;
      controller.enqueue(new Uint8Array(chunkSize).fill(0x25));
    },
  });
  const request = new Request("https://jazze.test/x", {
    method: "POST",
    body,
    // @ts-expect-error Node needs this for a stream body.
    duplex: "half",
  });
  return { request, pulled: () => sent };
}

describe("readBodyWithLimit", () => {
  it("counts the bytes when Content-Length is missing and stops at the limit", async () => {
    const { request, pulled } = streamedRequest(1000, 1024);
    expect(request.headers.get("content-length")).toBeNull();
    expect(await readBodyWithLimit(request, 10 * 1024)).toBeNull();
    // It stopped reading instead of taking the whole megabyte.
    expect(pulled()).toBeLessThan(20);
  });

  it("returns the whole body under the limit", async () => {
    const { request } = streamedRequest(3, 100);
    expect((await readBodyWithLimit(request, 1000))?.byteLength).toBe(300);
  });

  it("refuses a chunked upload over the limit before parsing it", async () => {
    const { request } = streamedRequest(50, 1024);
    expect(await readUploadedFiles(request, 10 * 1024)).toMatchObject({ status: 413 });
  });
});
