import { NextResponse } from "next/server";
import { progressionCreateSchema } from "@repo/db";
import { errorResponse, requireRequestContext } from "../../lib/api-context";
import {
  deleteSavedProgression,
  listAllSavedProgressions,
  saveProgression,
} from "../../lib/application/progressions/service";

// GET /api/progressions - Fetch all saved progressions
export async function GET() {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    return NextResponse.json(await listAllSavedProgressions(resolved.context));
  } catch (error) {
    return errorResponse(error, "Failed to fetch progressions");
  }
}

// POST /api/progressions - Save a new progression
export async function POST(request: Request) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const parsed = progressionCreateSchema.parse(await request.json());
    const saved = await saveProgression(resolved.context, parsed);

    return NextResponse.json({ id: saved.id, success: true }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Failed to save progression");
  }
}

// DELETE /api/progressions - Delete a progression (by id in query param)
export async function DELETE(request: Request) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json(
      { error: "Missing id parameter" },
      { status: 400 },
    );
  }

  try {
    await deleteSavedProgression(resolved.context, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, "Failed to delete progression");
  }
}
