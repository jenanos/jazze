import { NextResponse } from "next/server";

import { auth } from "../../lib/auth";
import { mcpConfig } from "../../lib/mcp/config";
import { listConnectedApps } from "../../lib/queries/connected-apps";

// GET /api/connected-apps - MCP clients the signed-in user has approved
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    return NextResponse.json({
      enabled: mcpConfig.enabled,
      mcpUrl: mcpConfig.enabled ? mcpConfig.resource : null,
      apps: await listConnectedApps(session.user.id),
    });
  } catch (error) {
    console.error("Error listing connected apps:", error);
    return NextResponse.json(
      { error: "Kunne ikke hente tilkoblede apper." },
      { status: 500 },
    );
  }
}
