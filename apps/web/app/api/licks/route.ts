import { NextResponse } from "next/server";
import {
  lickCreateSchema,
  prisma,
  toLickResponse,
  type Prisma,
} from "@repo/db";
import { errorResponse, requireRequestContext } from "../../lib/api-context";
import { createLick } from "../../lib/application/licks/service";
import { auth, type SessionUser } from "../../lib/auth";

// GET /api/licks - Fetch licks visible to the current user
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = session.user as SessionUser;
    const isAdmin = user.role === "admin";

    let where: Prisma.LickWhereInput = {};

    if (!isAdmin) {
      const memberships = await prisma.groupMember.findMany({
        where: { userId: user.id },
        select: { groupId: true },
      });
      const groupIds = memberships.map((m) => m.groupId);

      where = {
        OR: [
          { userId: user.id },
          { visibility: "shared" },
          ...(groupIds.length > 0
            ? [{ visibility: "group" as const, groupId: { in: groupIds } }]
            : []),
        ],
      };
    }

    const licks = await prisma.lick.findMany({
      where,
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json(licks.map(toLickResponse));
  } catch (error) {
    console.error("Error fetching licks:", error);
    return NextResponse.json(
      { error: "Failed to fetch licks" },
      { status: 500 },
    );
  }
}

// POST /api/licks - Create a new lick
export async function POST(request: Request) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const parsed = lickCreateSchema.parse(await request.json());
    const { id } = await createLick(resolved.context, parsed);
    const lick = await prisma.lick.findUniqueOrThrow({ where: { id } });

    return NextResponse.json(toLickResponse(lick), { status: 201 });
  } catch (error) {
    return errorResponse(error, "Failed to create lick");
  }
}
