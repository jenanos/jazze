import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { McpSession } from "../auth/session";
import { theoryTools } from "./theory";

const session: McpSession = {
  clientId: "client-1",
  tokenId: "token-1",
  scopes: [],
  context: {
    userId: "user-1",
    role: "member",
    groupIds: [],
    enabledPages: [],
  },
};

const suggestCapo = theoryTools.find((tool) => tool.name === "suggest-capo")!;

type SuggestCapoResult = {
  recommendedCapo: number;
  capo: number;
  shapes: Array<{ original: string; shape: string; frets: unknown[]; kind: string }>;
  shapeLines: string[];
  options: Array<{ capo: number; barreChords: string[] }>;
  unrecognized: string[];
};

async function call(args: unknown) {
  const result = await suggestCapo.invoke(args, session);
  expect(result.isError ?? false).toBe(false);
  // The response must match the contract the tool publishes.
  return z
    .object(suggestCapo.outputSchema)
    .strict()
    .parse(result.structuredContent) as SuggestCapoResult;
}

describe("suggest-capo", () => {
  it("needs no scope and is read-only", () => {
    expect(suggestCapo.scope).toBeNull();
    expect(suggestCapo.annotations.readOnlyHint).toBe(true);
  });

  it("recommends capo 1 for F minor and rewrites the lines as shapes", async () => {
    const result = await call({
      chordLines: ["Fm - B♭m - E♭ - A♭", "4/4 Fm - % - C7"],
    });

    expect(result.recommendedCapo).toBe(1);
    expect(result.capo).toBe(1);
    expect(result.shapeLines).toEqual(["Em - Am - D - G", "4/4 Em - % - B7"]);
    expect(result.shapes[0]).toMatchObject({
      original: "Fm",
      shape: "Em",
      frets: [0, 2, 2, 0, 0, 0],
      kind: "open",
    });
    expect(result.options[0]!.capo).toBe(1);
    expect(result.options.find((option) => option.capo === 0)!.barreChords)
      .toContain("Fm");
  });

  it("shows the shapes for a capo the user asks for", async () => {
    const result = await call({ chordLines: ["Fm - B♭m"], capo: 3 });
    expect(result.capo).toBe(3);
    expect(result.shapes.map((shape) => shape.shape)).toEqual(["Dm", "Gm"]);
  });

  it("reads C-7 as a minor chord and keeps separators in shapeLines", async () => {
    const result = await call({ chordLines: ["C-7 - F-7 | Am-G"], capo: 0 });
    expect(result.shapes.map((shape) => shape.shape)).toEqual([
      "Cm7",
      "Fm7",
      "Am",
      "G",
    ]);
    expect(result.shapeLines).toEqual(["Cm7 - Fm7 | Am-G"]);
  });

  it("reports tokens that are not chords", async () => {
    const result = await call({ chordLines: ["C - N.C. - G"] });
    expect(result.unrecognized).toEqual(["N.C."]);
  });

  it("rejects a capo above the neck", async () => {
    const result = await suggestCapo.invoke(
      { chordLines: ["C"], capo: 13 },
      session,
    );
    expect(result.isError).toBe(true);
  });
});
