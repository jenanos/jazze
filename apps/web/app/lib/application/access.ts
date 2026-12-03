import { prisma } from "@repo/db";

import type { ApplicationContext } from "./context";
import { ApplicationError } from "./errors";

/**
 * Visibility rules shared by songs and licks. Both have the same three
 * columns (`userId`, `visibility`, `groupId`) and the same rules:
 *
 * - read: admins, the owner, everyone for `shared`, group members for `group`
 * - change: admins, the owner, group members for `group` (not `shared`)
 * - delete, and change who can see it: admins and the owner
 *
 * The rules are expressed as Prisma `where` fragments so they can be part of
 * the query that reads or writes, instead of a check before it.
 */

export const VISIBILITIES = ["private", "group", "shared"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export function isVisibility(value: string): value is Visibility {
  return (VISIBILITIES as readonly string[]).includes(value);
}

type OwnedRow = {
  userId: string | null;
  visibility: string;
  groupId: string | null;
};

type VisibilityWhere =
  | Record<string, never>
  | {
      OR: Array<
        | { userId: string }
        | { visibility: "shared" }
        | { visibility: "group"; groupId: { in: string[] } }
      >;
    };

type OwnerWhere = Record<string, never> | { userId: string };

function groupClause(context: ApplicationContext) {
  return context.groupIds.length > 0
    ? [{ visibility: "group" as const, groupId: { in: context.groupIds } }]
    : [];
}

export function visibleWhere(context: ApplicationContext): VisibilityWhere {
  if (context.role === "admin") return {};

  return {
    OR: [
      { userId: context.userId },
      { visibility: "shared" as const },
      ...groupClause(context),
    ],
  };
}

export function editableWhere(context: ApplicationContext): VisibilityWhere {
  if (context.role === "admin") return {};

  return {
    OR: [{ userId: context.userId }, ...groupClause(context)],
  };
}

export function ownerWhere(context: ApplicationContext): OwnerWhere {
  if (context.role === "admin") return {};
  return { userId: context.userId };
}

export function canEdit(context: ApplicationContext, row: OwnedRow) {
  if (context.role === "admin" || row.userId === context.userId) return true;
  return (
    row.visibility === "group" &&
    row.groupId !== null &&
    context.groupIds.includes(row.groupId)
  );
}

export function canManage(context: ApplicationContext, row: OwnedRow) {
  return context.role === "admin" || row.userId === context.userId;
}

/**
 * Resolves the stored `(visibility, groupId)` pair. A group needs a group the
 * caller belongs to (admins may use any existing group); the other visibilities
 * never keep a group, so a song cannot stay attached to a group it is no longer
 * shared with.
 */
export async function resolveVisibility(
  context: ApplicationContext,
  visibility: Visibility,
  groupId: string | null | undefined,
): Promise<{ visibility: Visibility; groupId: string | null }> {
  if (visibility !== "group") {
    return { visibility, groupId: null };
  }

  if (!groupId) {
    throw new ApplicationError(
      "VALIDATION_ERROR",
      "Gruppesynlighet krever en gruppe (groupId).",
    );
  }

  const allowed =
    context.role === "admin"
      ? (await prisma.group.count({ where: { id: groupId } })) > 0
      : context.groupIds.includes(groupId);

  if (!allowed) {
    throw new ApplicationError(
      "FORBIDDEN",
      "Du er ikke medlem av den gruppen.",
    );
  }

  return { visibility, groupId };
}
