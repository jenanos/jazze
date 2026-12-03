import { prisma } from "@repo/db";

import { ApplicationUserNotFoundError } from "./errors";

export const PAGE_IDS = [
  "chords",
  "progressions",
  "charts",
  "practice",
  "licks",
] as const;

export type PageId = (typeof PAGE_IDS)[number];

export type UserRole = "admin" | "member";

/**
 * The server-trusted authorization boundary for an application call. It is
 * always built from the user id the session or access token proves, never
 * from request input, and it is re-read on every call so that removing a user
 * from a group takes effect at once.
 */
export type ApplicationContext = {
  userId: string;
  role: UserRole;
  /** Groups the user is a member of. Group-visible songs and licks follow these. */
  groupIds: string[];
  /** Pages the user may use: every page for admins, otherwise the union over groups. */
  enabledPages: PageId[];
};

type ContextUser = {
  id: string;
  role: string;
  groupMemberships: Array<{
    groupId: string;
    group: { enabledPages: string[] };
  }>;
};

export type ApplicationContextReader = (
  userId: string,
) => Promise<ContextUser | null>;

const readContextUser: ApplicationContextReader = (userId) =>
  prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      groupMemberships: {
        select: {
          groupId: true,
          group: { select: { enabledPages: true } },
        },
      },
    },
  });

export function isPageId(value: string): value is PageId {
  return (PAGE_IDS as readonly string[]).includes(value);
}

/** Admins always see every page; members see the union of their groups' pages. */
export function effectiveEnabledPages(
  role: UserRole,
  groupPages: ReadonlyArray<readonly string[]>,
): PageId[] {
  if (role === "admin") return [...PAGE_IDS];

  const union = new Set<string>();
  for (const pages of groupPages) {
    for (const page of pages) union.add(page);
  }

  return PAGE_IDS.filter((page) => union.has(page));
}

export async function getApplicationContext(
  userId: string,
  readUser: ApplicationContextReader = readContextUser,
): Promise<ApplicationContext> {
  const user = await readUser(userId);

  if (!user) {
    throw new ApplicationUserNotFoundError();
  }

  const role: UserRole = user.role === "admin" ? "admin" : "member";

  return {
    userId: user.id,
    role,
    groupIds: user.groupMemberships.map((membership) => membership.groupId),
    enabledPages: effectiveEnabledPages(
      role,
      user.groupMemberships.map((membership) => membership.group.enabledPages),
    ),
  };
}
