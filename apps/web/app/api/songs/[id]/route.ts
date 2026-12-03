import { NextResponse } from "next/server";
import {
  prisma,
  songUpdateSchema,
  toSongResponse,
  type Prisma,
} from "@repo/db";
import { errorResponse, requireRequestContext } from "../../../lib/api-context";
import { deleteSong, updateSong } from "../../../lib/application/songs/write";
import { auth, type SessionUser } from "../../../lib/auth";

type Params = Promise<{ id: string }>;

/** Check if the current user can access/modify the given song */
async function canAccessSong(
  user: SessionUser,
  songId: string,
  requireWrite: boolean,
): Promise<{
  allowed: boolean;
  song: Prisma.SongGetPayload<{ include: { sections: true } }> | null;
}> {
  const song = await prisma.song.findUnique({
    where: { id: songId },
    include: { sections: { orderBy: { orderIndex: "asc" } } },
  });
  if (!song) return { allowed: false, song: null };

  // Admin can always access
  if (user.role === "admin") return { allowed: true, song };

  // Owner can always access
  if (song.userId === user.id) return { allowed: true, song };

  // Shared songs: readable by everyone
  if (song.visibility === "shared" && !requireWrite) {
    return { allowed: true, song };
  }

  // Group songs: readable by group members, writable by group members
  if (song.visibility === "group" && song.groupId) {
    const membership = await prisma.groupMember.findUnique({
      where: { userId_groupId: { userId: user.id, groupId: song.groupId } },
    });
    if (membership) return { allowed: true, song };
  }

  return { allowed: false, song };
}

// GET /api/songs/[id] - Fetch a single song
export async function GET(request: Request, { params }: { params: Params }) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const user = session.user as SessionUser;
    const { allowed, song } = await canAccessSong(user, id, false);

    if (!song) {
      return NextResponse.json({ error: "Song not found" }, { status: 404 });
    }
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json(toSongResponse(song));
  } catch (error) {
    console.error("Error fetching song:", error);
    return NextResponse.json(
      { error: "Failed to fetch song" },
      { status: 500 },
    );
  }
}

// PUT /api/songs/[id] - Update a song
export async function PUT(request: Request, { params }: { params: Params }) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const { id } = await params;
    const parsed = songUpdateSchema.parse(await request.json());
    await updateSong(resolved.context, id, parsed);

    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, "Failed to update song");
  }
}

// DELETE /api/songs/[id] - Delete a song (owner or admin)
export async function DELETE(request: Request, { params }: { params: Params }) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const { id } = await params;
    await deleteSong(resolved.context, id);

    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, "Failed to delete song");
  }
}
