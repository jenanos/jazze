import { NextResponse } from "next/server";

import { errorResponse, requireRequestContext } from "../../../lib/api-context";
import { deleteSongFile, openSongFile } from "../../../lib/application/files/service";
import { isSameOrigin } from "../../../lib/files/http";

type Params = Promise<{ id: string }>;

/** RFC 6266 filename for any name: an ASCII fallback plus the UTF-8 name. */
function contentDisposition(kind: "inline" | "attachment", fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

// GET /api/song-files/[id] - The original file; ?download=1 to save it
export async function GET(request: Request, { params }: { params: Params }) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const { id } = await params;
    const { file, stream } = await openSongFile(resolved.context, id);
    const etag = `"${file.sha256}"`;
    const headers = {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition(
        new URL(request.url).searchParams.has("download") ? "attachment" : "inline",
        file.fileName,
      ),
      "X-Content-Type-Options": "nosniff",
      // The bytes behind an id never change, but who may read them does:
      // a browser may keep a copy, yet must ask every time. An unchanged file
      // then costs a 304, and lost access a 404.
      "Cache-Control": "private, no-cache",
      ETag: etag,
    };
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(stream(), { headers });
  } catch (error) {
    return errorResponse(error, "Failed to read file");
  }
}

// DELETE /api/song-files/[id]
export async function DELETE(request: Request, { params }: { params: Params }) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const { id } = await params;
    await deleteSongFile(resolved.context, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, "Failed to delete file");
  }
}
