import { NextResponse } from "next/server";
import {
    prisma,
    songCreateSchema,
    toSongResponse,
    type Prisma,
} from "@repo/db";
import { errorResponse, requireRequestContext } from "../../lib/api-context";
import { createSong } from "../../lib/application/songs/write";
import { auth, type SessionUser } from "../../lib/auth";

// GET /api/songs - Fetch songs visible to the current user
export async function GET() {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 },
            );
        }

        const user = session.user as SessionUser;
        const isAdmin = user.role === "admin";

        let where: Prisma.SongWhereInput = {};

        if (!isAdmin) {
            // Get user's group IDs
            const memberships = await prisma.groupMember.findMany({
                where: { userId: user.id },
                select: { groupId: true },
            });
            const groupIds = memberships.map((m) => m.groupId);

            where = {
                OR: [
                    { userId: user.id }, // Own songs
                    { visibility: "shared" }, // Shared with everyone
                    ...(groupIds.length > 0
                        ? [
                              {
                                  visibility: "group" as const,
                                  groupId: { in: groupIds },
                              },
                          ]
                        : []),
                ],
            };
        }
        // Admin: no filter — sees all songs

        const songs = await prisma.song.findMany({
            where,
            include: {
                sections: {
                    orderBy: { orderIndex: "asc" },
                },
            },
        });

        return NextResponse.json(songs.map(toSongResponse));
    } catch (error) {
        console.error("Error fetching songs:", error);
        return NextResponse.json(
            { error: "Failed to fetch songs" },
            { status: 500 },
        );
    }
}

// POST /api/songs - Create a new song
export async function POST(request: Request) {
    const resolved = await requireRequestContext();
    if (!resolved.ok) return resolved.response;

    try {
        const parsed = songCreateSchema.parse(await request.json());
        const { id } = await createSong(resolved.context, {
            title: parsed.title,
            artist: parsed.artist,
            key: parsed.key,
            capo: parsed.capo,
            tempo: parsed.tempo,
            timeSignature: parsed.timeSignature,
            notes: parsed.notes,
            arrangement: parsed.arrangement,
            sections: parsed.sections,
            visibility: parsed.visibility,
            groupId: parsed.groupId,
        });

        return NextResponse.json({ id, success: true }, { status: 201 });
    } catch (error) {
        return errorResponse(error, "Failed to create song");
    }
}
