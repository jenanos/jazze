import type { McpSession } from "../auth/session";
import { sessionHasToolScope, type McpToolDefinition } from "./define";
import { lickTools, lickWriteTools } from "./licks";
import { progressionTools, progressionWriteTools } from "./progressions";
import { createServerInfoTool } from "./server-info";
import { songFileWriteTools } from "./song-files";
import { songTools } from "./songs";
import { songWriteTools } from "./songs-write";
import { theoryTools } from "./theory";

export type { McpToolDefinition } from "./define";

/**
 * The whole tool surface. Read and write tools go through the application
 * services the web API routes also use; write tools are only visible with the
 * matching `*:write` scope. Theory tools read no user data and need only a
 * valid token.
 *
 * There is no full-replace operation: an assistant removes data with the
 * individual delete tools, which tell it to confirm with the user first.
 */
export function createToolRegistry(
  now: () => Date = () => new Date(),
): McpToolDefinition[] {
  return [
    createServerInfoTool(now),
    ...songTools,
    ...songWriteTools,
    ...songFileWriteTools,
    ...lickTools,
    ...lickWriteTools,
    ...progressionTools,
    ...progressionWriteTools,
    ...theoryTools,
  ];
}

export function toolsVisibleToSession(
  tools: readonly McpToolDefinition[],
  session: McpSession,
) {
  return tools.filter((tool) => sessionHasToolScope(session, tool.scope));
}
