import { prisma } from "@repo/db";

import { mcpConfig } from "../mcp/config";
import { createOAuthTokenRepository } from "../mcp/oauth/repository";

export type ConnectedApp = {
  grantId: string;
  clientName: string;
  scopes: string[];
  connectedAt: string;
  lastUsedAt: string | null;
  /** The latest changes this client made on the user's behalf, newest first. */
  recentChanges: Array<{
    id: string;
    toolName: string;
    outcome: string;
    createdAt: string;
  }>;
};

const RECENT_CHANGES_PER_APP = 5;

/**
 * Takes the user id from the caller's session, never from the request, so a
 * user can only ever list their own connections.
 */
export async function listConnectedApps(
  userId: string,
): Promise<ConnectedApp[]> {
  if (!mcpConfig.enabled) return [];

  const grants =
    await createOAuthTokenRepository(mcpConfig).listUserGrants(userId);

  const recentChanges = await Promise.all(
    grants.map((grant) =>
      prisma.mcpAuditEvent.findMany({
        where: { userId, clientId: grant.clientId },
        select: { id: true, toolName: true, outcome: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: RECENT_CHANGES_PER_APP,
      }),
    ),
  );

  return grants.map((grant, index) => ({
    grantId: grant.id,
    clientName: grant.client.name,
    scopes: grant.scopes,
    connectedAt: grant.createdAt.toISOString(),
    lastUsedAt: grant.lastUsedAt?.toISOString() ?? null,
    recentChanges: (recentChanges[index] ?? []).map((change) => ({
      id: change.id,
      toolName: change.toolName,
      outcome: change.outcome,
      createdAt: change.createdAt.toISOString(),
    })),
  }));
}
