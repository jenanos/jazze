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
  shapeBars: string[];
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

  it("recommends capo 1 for F minor and rewrites the bars as shapes", async () => {
    const result = await call({
      bars: ["| Fm | B♭m | E♭ | A♭ |", "|: Fm | % | C7 :|"],
    });

    expect(result.recommendedCapo).toBe(1);
    expect(result.capo).toBe(1);
    expect(result.shapeBars).toEqual([
      "| Em | Am | D | G |",
      "|: Em | % | B7 :|",
    ]);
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
    const result = await call({ bars: ["| Fm | B♭m |"], capo: 3 });
    expect(result.capo).toBe(3);
    expect(result.shapes.map((shape) => shape.shape)).toEqual(["Dm", "Gm"]);
  });

  it("reads C-7 as a minor chord and keeps the bars", async () => {
    const result = await call({ bars: ["| C-7 F-7 | Am . . G |"], capo: 0 });
    expect(result.shapes.map((shape) => shape.shape)).toEqual([
      "Cm7",
      "Fm7",
      "Am",
      "G",
    ]);
    expect(result.shapeBars).toEqual(["| Cm7 Fm7 | Am . . G |"]);
  });

  it("leaves N.C. out of the chords", async () => {
    const result = await call({ bars: ["| C | N.C. | G |"] });
    expect(result.unrecognized).toEqual([]);
    expect(result.shapes.map((shape) => shape.original)).toEqual(["C", "G"]);
  });

  it("rejects a capo above the neck and bad notation", async () => {
    expect(
      (await suggestCapo.invoke({ bars: ["| C |"], capo: 13 }, session))
        .isError,
    ).toBe(true);
    expect(
      (await suggestCapo.invoke({ bars: ["| C - G |"] }, session)).isError,
    ).toBe(true);
  });
});

describe("analyze-chords and transpose-chords", () => {
  const analyze = theoryTools.find((tool) => tool.name === "analyze-chords")!;
  const transpose = theoryTools.find(
    (tool) => tool.name === "transpose-chords",
  )!;

  it("writes degrees in the bars' shape", async () => {
    const result = await analyze.invoke(
      { key: "F ionian", bars: ['|: "intro" F | C . . Gm | Xyz :|'] },
      session,
    );
    expect(result.isError ?? false).toBe(false);
    expect(result.structuredContent).toEqual({
      degrees: ['|: "intro" I | V . . ii | ? :|'],
      unanalyzedChords: ["Xyz"],
    });
  });

  it("transposes bars and keeps repeats and text", async () => {
    const result = await transpose.invoke(
      {
        fromKey: "F ionian",
        toKey: "G ionian",
        bars: ['|: "riff" F | B♭maj7 C/E :| x3'],
      },
      session,
    );
    expect(result.structuredContent).toMatchObject({
      semitones: 2,
      bars: ['|: "riff" G | Cmaj7 D/F♯ :| x3'],
    });
  });
});
