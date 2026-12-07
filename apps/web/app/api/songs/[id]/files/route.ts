import { NextResponse } from "next/server";

import { errorResponse, requireRequestContext } from "../../../../lib/api-context";
import { addSongFile, listSongFiles } from "../../../../lib/application/files/service";
import {
  isSameOrigin,
  readUploadedFiles,
  serializeSongFile,
} from "../../../../lib/files/http";

type Params = Promise<{ id: string }>;

// GET /api/songs/[id]/files - The song's original files
export async function GET(_request: Request, { params }: { params: Params }) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const { id } = await params;
    const files = await listSongFiles(resolved.context, id);
    return NextResponse.json(
      { files: files.map(serializeSongFile) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error, "Failed to list files");
  }
}

// POST /api/songs/[id]/files - Upload original files (multipart, field "file")
export async function POST(request: Request, { params }: { params: Params }) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  const files = await readUploadedFiles(request);
  if (!Array.isArray(files)) {
    return NextResponse.json({ error: files.message }, { status: files.status });
  }

  try {
    const { id } = await params;
    const uploaded = [];
    for (const file of files) {
      const result = await addSongFile(resolved.context, id, {
        bytes: file.bytes,
        fileName: file.fileName,
        source: "web",
      });
      uploaded.push({ ...serializeSongFile(result.file), duplicate: result.duplicate });
    }
    return NextResponse.json({ files: uploaded }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Failed to upload file");
  }
}
