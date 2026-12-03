import { parseNoteName } from "@repo/theory";
import { describe, expect, it } from "vitest";

import { OPEN_SHAPES } from "../src/open-shapes";

/** Standard tuning, low E to high E, as pitch classes. */
const OPEN_STRINGS = [4, 9, 2, 7, 11, 4];

/** Chord tones per suffix, as semitones above the root. */
const INTERVALS: Record<string, number[]> = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  "7": [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  "7sus4": [0, 5, 7, 10],
  add9: [0, 2, 4, 7],
  madd9: [0, 2, 3, 7],
  "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  "9": [0, 2, 4, 7, 10],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  aug: [0, 4, 8],
};

function parseSymbol(symbol: string) {
  const match = symbol.match(/^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/);
  if (!match) throw new Error(symbol);
  return {
    rootPc: parseNoteName(match[1]!),
    suffix: match[2] ?? "",
    bassPc: match[3] ? parseNoteName(match[3]) : undefined,
  };
}

describe("OPEN_SHAPES", () => {
  it("has one entry per symbol", () => {
    const symbols = OPEN_SHAPES.map((shape) => shape.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
  });

  it.each(OPEN_SHAPES.map((shape) => [shape.symbol, shape] as const))(
    "%s plays the chord's notes",
    (_, shape) => {
      expect(shape.frets).toHaveLength(6);
      const { rootPc, suffix, bassPc } = parseSymbol(shape.symbol);
      const intervals = INTERVALS[suffix];
      expect(intervals, `ukjent suffiks ${suffix}`).toBeDefined();

      const sounding = shape.frets.flatMap((fret, string) =>
        fret === "x" ? [] : [(OPEN_STRINGS[string]! + fret) % 12],
      );
      const allowed = new Set(intervals!.map((i) => (rootPc + i) % 12));
      if (bassPc !== undefined) allowed.add(bassPc);

      for (const pc of sounding) expect(allowed.has(pc)).toBe(true);

      // Every tone but the perfect fifth must be there.
      for (const interval of intervals!) {
        if (interval === 7) continue;
        expect(sounding).toContain((rootPc + interval) % 12);
      }

      // The lowest string sounds the slash bass, or else the root (a dim7
      // shape is symmetric, so any of its tones may be lowest).
      if (suffix !== "dim7") {
        expect(sounding[0]).toBe(bassPc ?? rootPc);
      }
    },
  );
});
