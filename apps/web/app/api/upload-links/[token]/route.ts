import { NextResponse } from "next/server";

import { isApplicationError } from "../../../lib/application/errors";
import { uploadWithLink } from "../../../lib/application/files/upload-links";
import { readUploadedFiles, serializeSongFile } from "../../../lib/files/http";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * POST /api/upload-links/:token
 *
 * The token in the path is the credential (ADR 0004), so there is no cookie
 * and no Origin check: Claude Code or another assistant's sandbox can upload
 * with `curl -F file=@note.pdf <url>`. Multipart with one or more `file`
 * fields, or the raw file as the body.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const files = await readUploadedFiles(request);
  if (typeof files === "string") {
    return NextResponse.json({ error: files }, { status: 400, headers: NO_STORE });
  }

  const uploaded = [];
  try {
    for (const file of files) {
      const result = await uploadWithLink(token, file);
      uploaded.push({ ...serializeSongFile(result.file), duplicate: result.duplicate });
    }
    return NextResponse.json({ files: uploaded }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (isApplicationError(error)) {
      const status =
        error.code === "NOT_FOUND" ? 404 : error.code === "VALIDATION_ERROR" ? 400 : 403;
      // Files before the failing one were stored; say which.
      return NextResponse.json(
        { error: error.message, code: error.code, files: uploaded },
        { status, headers: NO_STORE },
      );
    }
    console.error("Upload through link failed", error);
    return NextResponse.json(
      { error: "Noe gikk galt.", files: uploaded },
      { status: 500, headers: NO_STORE },
    );
  }
}
