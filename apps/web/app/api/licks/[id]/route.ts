import { NextResponse } from "next/server";
import { lickUpdateSchema, prisma, toLickResponse, type Lick } from "@repo/db";
import { errorResponse, requireRequestContext } from "../../../lib/api-context";
import { deleteLick, updateLick } from "../../../lib/application/licks/service";
import { auth, type SessionUser } from "../../../lib/auth";

type Params = Promise<{ id: string }>;

async function canAccessLick(
  user: SessionUser,
  lickId: string,
  requireWrite: boolean,
): Promise<{ allowed: boolean; lick: Lick | null }> {
  const lick = await prisma.lick.findUnique({
    where: { id: lickId },
  });
  if (!lick) return { allowed: false, lick: null };

  if (user.role === "admin") return { allowed: true, lick };
  if (lick.userId === user.id) return { allowed: true, lick };

  if (lick.visibility === "shared" && !requireWrite) {
    return { allowed: true, lick };
  }

  if (lick.visibility === "group" && lick.groupId) {
    const membership = await prisma.groupMember.findUnique({
      where: { userId_groupId: { userId: user.id, groupId: lick.groupId } },
    });
    if (membership) return { allowed: true, lick };
  }

  return { allowed: false, lick };
}

// GET /api/licks/[id] - Fetch a single lick
export async function GET(request: Request, { params }: { params: Params }) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const user = session.user as SessionUser;
    const { allowed, lick } = await canAccessLick(user, id, false);

    if (!lick) {
      return NextResponse.json({ error: "Lick not found" }, { status: 404 });
    }
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json(toLickResponse(lick));
  } catch (error) {
    console.error("Error fetching lick:", error);
    return NextResponse.json(
      { error: "Failed to fetch lick" },
      { status: 500 },
    );
  }
}

// PUT /api/licks/[id] - Update a lick
export async function PUT(request: Request, { params }: { params: Params }) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const { id } = await params;
    const parsed = lickUpdateSchema.parse(await request.json());
    await updateLick(resolved.context, id, parsed);
    const lick = await prisma.lick.findUniqueOrThrow({ where: { id } });

    return NextResponse.json(toLickResponse(lick));
  } catch (error) {
    return errorResponse(error, "Failed to update lick");
  }
}

// DELETE /api/licks/[id] - Delete a lick (owner or admin)
export async function DELETE(request: Request, { params }: { params: Params }) {
  const resolved = await requireRequestContext();
  if (!resolved.ok) return resolved.response;

  try {
    const { id } = await params;
    await deleteLick(resolved.context, id);

    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, "Failed to delete lick");
  }
}
