import { prisma } from "@repo/db";

import type { ApplicationContext } from "../context";

export type GroupSummary = {
  id: string;
  name: string;
  /** The caller's role in the group, or null for an admin who is not a member. */
  role: "admin" | "member" | null;
};

/**
 * Groups the caller can share songs and licks with: their own groups, or every
 * group for an admin. Members are deliberately not listed.
 */
export async function listGroups(
  context: ApplicationContext,
): Promise<GroupSummary[]> {
  const groups = await prisma.group.findMany({
    where:
      context.role === "admin"
        ? {}
        : { members: { some: { userId: context.userId } } },
    select: {
      id: true,
      name: true,
      members: {
        where: { userId: context.userId },
        select: { role: true },
        take: 1,
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });

  return groups.map((group) => {
    const role = group.members[0]?.role;
    return {
      id: group.id,
      name: group.name,
      role: role === "admin" ? "admin" : role ? "member" : null,
    };
  });
}
