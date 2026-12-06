import { describe, expect, it } from "vitest";

import type { McpSession } from "../auth/session";
import type { McpScope } from "../oauth/scopes";
import { toolScopes } from "./define";
import { createToolRegistry, toolsVisibleToSession } from ".";

function session(scopes: McpScope[]): McpSession {
  return {
    clientId: "client-1",
    tokenId: "token-1",
    scopes,
    context: {
      userId: "user-1",
      role: "member",
      groupIds: [],
      enabledPages: ["chords", "progressions", "charts", "practice", "licks"],
    },
  };
}

const tools = createToolRegistry();
const names = (list: typeof tools) => list.map((tool) => tool.name).sort();

describe("tool registry", () => {
  it("has unique tool names", () => {
    expect(new Set(names(tools)).size).toBe(tools.length);
  });

  it("locks the write surface: no bulk replace or admin tools", () => {
    const writeTools = tools.filter((tool) =>
      toolScopes(tool.scope).some((scope) => scope.endsWith(":write")),
    );
    expect(names(writeTools)).toEqual([
      "add-song-sections",
      "create-lick",
      "create-song",
      "create-song-file-upload-link",
      "delete-lick",
      "delete-saved-progression",
      "delete-song",
      "delete-song-file",
      "delete-song-section",
      "save-progression",
      "update-lick",
      "update-song",
      "update-song-section",
    ]);
  });

  it("shows only theory and server info to a token without data scopes", () => {
    expect(names(toolsVisibleToSession(tools, session([])))).toEqual([
      "analyze-chords",
      "find-progressions",
      "get-chord-voicings",
      "get-diatonic-chords",
      "get-scale",
      "get-server-info",
      "suggest-capo",
      "suggest-substitutions",
      "transpose-chords",
    ]);
  });

  it("hides write tools from a read-only token", () => {
    const visible = names(
      toolsVisibleToSession(tools, session(["songs:read", "licks:read"])),
    );
    expect(visible).toContain("list-songs");
    expect(visible).toContain("get-lick");
    expect(visible).toContain("list-groups");
    expect(visible).not.toContain("create-song");
    expect(visible).not.toContain("list-saved-progressions");
  });
});
