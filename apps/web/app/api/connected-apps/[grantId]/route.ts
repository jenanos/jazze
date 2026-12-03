import { NextResponse } from "next/server";

import { auth } from "../../../lib/auth";
import { mcpConfig } from "../../../lib/mcp/config";
import { createOAuthTokenRepository } from "../../../lib/mcp/oauth/repository";

type Params = Promise<{ grantId: string }>;

/**
 * DELETE /api/connected-apps/[grantId] - revoke a connected client.
 *
 * The grant is looked up by the session user *and* id in one query, so a
 * guessed grant id belonging to someone else matches nothing. Refresh stops
 * immediately; an access token already out keeps working until it expires.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Params },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!mcpConfig.enabled) {
    return NextResponse.json(
      { error: "MCP er ikke konfigurert på denne serveren." },
      { status: 503 },
    );
  }

  const { grantId } = await params;
  const result = await createOAuthTokenRepository(mcpConfig).revokeUserGrant(
    session.user.id,
    grantId,
  );

  if (!result.grantRevoked) {
    return NextResponse.json(
      { error: "Tilkoblingen finnes ikke." },
      { status: 404 },
    );
  }

  return NextResponse.json({
    refreshTokensRevoked: result.refreshTokensRevoked,
  });
}
