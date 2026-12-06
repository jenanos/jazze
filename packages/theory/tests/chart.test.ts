import { describe, expect, it } from "vitest";

import {
  chartChords,
  chartFromLegacyLines,
  formatChartText,
  parseChartText,
  replaceChartChord,
  transposeChart,
  unrecognizedChords,
  type Chart,
} from "../src/chart";

function parse(lines: string | string[], timeSignature?: string): Chart {
  const result = parseChartText(lines, { timeSignature });
  if (!result.ok) {
    throw new Error(result.errors.map((error) => error.message).join("; "));
  }
  return result.chart;
}

function errorsOf(lines: string | string[]) {
  const result = parseChartText(lines);
  return result.ok ? [] : result.errors.map((error) => error.message);
}

describe("parseChartText", () => {
  it("reads one chord per bar", () => {
    const chart = parse("| F | C | Gm | B♭maj7 |");
    expect(chart.rows).toHaveLength(1);
    expect(chart.rows[0]).toEqual([
      { chords: [{ symbol: "F", beat: 1 }] },
      { chords: [{ symbol: "C", beat: 1 }] },
      { chords: [{ symbol: "Gm", beat: 1 }] },
      { chords: [{ symbol: "B♭maj7", beat: 1 }] },
    ]);
  });

  it("allows rows without outer bar lines", () => {
    expect(parse("F | C")).toEqual(parse("| F | C |"));
  });

  it("shares a bar evenly between chords", () => {
    const [bar] = parse("| B♭ C D C/E |").rows[0]!;
    expect(bar!.chords.map((chord) => chord.beat)).toEqual([1, 2, 3, 4]);
    const [half] = parse("| C G |").rows[0]!;
    expect(half!.chords.map((chord) => chord.beat)).toEqual([1, 3]);
  });

  it("places chords on beats with dots", () => {
    const [bar] = parse("| C . . G |").rows[0]!;
    expect(bar!.chords).toEqual([
      { symbol: "C", beat: 1 },
      { symbol: "G", beat: 4 },
    ]);
  });

  it("refuses an uneven split without dots", () => {
    expect(errorsOf("| C D E |")[0]).toMatch(/kan ikke deles likt/);
    expect(errorsOf("| C . G |")[0]).toMatch(/ett tegn per slag/);
  });

  it("changes time signature from a bar on and keeps it", () => {
    const chart = parse("| B♭ C D C/E | 3/4 F C F | F . C | 4/4 F |");
    const [, waltz, next, back] = chart.rows[0]!;
    expect(waltz!.time).toBe("3/4");
    expect(waltz!.chords.map((chord) => chord.beat)).toEqual([1, 2, 3]);
    expect(next!.chords.map((chord) => chord.beat)).toEqual([1, 3]);
    expect(back!.time).toBe("4/4");
  });

  it("starts in the song's time signature", () => {
    const [bar] = parse("| C G A |", "3/4").rows[0]!;
    expect(bar!.chords.map((chord) => chord.beat)).toEqual([1, 2, 3]);
  });

  it("reads repeats, counts and voltas", () => {
    const chart = parse([
      "|: C | Gm | B♭maj7 | G :| x3",
      "|: F | 1. C :| 2. G |",
    ]);
    const [first, , , last] = chart.rows[0]!;
    expect(first!.repeatStart).toBe(true);
    expect(last!.repeatEnd).toBe(true);
    expect(last!.repeatTimes).toBe(3);

    const [start, one, two] = chart.rows[1]!;
    expect(start!.repeatStart).toBe(true);
    expect(one).toMatchObject({ ending: 1, repeatEnd: true });
    expect(two).toMatchObject({ ending: 2 });
    expect(two!.repeatEnd).toBeUndefined();
  });

  it("reads back-to-back repeats", () => {
    const [a, b] = parse("|: C :|: G :|").rows[0]!;
    expect(a).toMatchObject({ repeatStart: true, repeatEnd: true });
    expect(b).toMatchObject({ repeatStart: true, repeatEnd: true });
  });

  it("reads text, simile and no chord", () => {
    const chart = parse([
      '| "belgspel-melodi" F | % | N.C. |',
      '| "rit." |',
    ]);
    const [text, simile, nc] = chart.rows[0]!;
    expect(text).toMatchObject({ text: "belgspel-melodi" });
    expect(simile).toEqual({ chords: [{ symbol: "F", beat: 1 }], simile: true });
    expect(nc!.chords).toEqual([{ symbol: "N.C.", beat: 1 }]);
    expect(chart.rows[1]![0]).toEqual({ chords: [], text: "rit." });
  });

  it("explains common mistakes", () => {
    expect(errorsOf("| C - G |")[0]).toMatch(/Skill takter med \|/);
    expect(errorsOf("| % |")[0]).toMatch(/må komme etter/);
    expect(errorsOf("| | C |")).toEqual([]);
    expect(errorsOf('| "open |')[0]).toMatch(/anførselstegn/);
    expect(errorsOf("| C | x2")[0]).toMatch(/rett etter en reprise/);
  });

  it("reports the row of each error", () => {
    const result = parseChartText(["| C |", "| C D E |"]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]!.row).toBe(1);
  });

  it("skips empty rows", () => {
    expect(parse(["| C |", "", "  ", "| G |"]).rows).toHaveLength(2);
  });
});

describe("formatChartText", () => {
  const cases = [
    "| F | C | Gm | B♭maj7 |",
    "|: C | Gm | B♭maj7 | G :| x3",
    "| B♭ C D C/E | 3/4 F C F | 4/4 F |",
    "| C . . G | . Am . D7 |",
    '| "breakdown riff" F | % | "hits" Gm | N.C. |',
    "|: F | 1. C :| 2. G |",
    "|: C :|: G :|",
    '| "rit." |',
  ];

  it.each(cases)("round-trips %s", (line) => {
    const chart = parse(line);
    expect(formatChartText(chart)).toEqual([line]);
    expect(parse(formatChartText(chart))).toEqual(chart);
  });

  it("follows time signature changes across rows", () => {
    const lines = ["| 3/4 C G A |", "| C . G |"];
    expect(formatChartText(parse(lines))).toEqual(lines);
  });
});

describe("working with charts", () => {
  it("lists chords without N.C.", () => {
    expect(chartChords(parse("| C | % | N.C. | G7 |"))).toEqual(["C", "C", "G7"]);
  });

  it("transposes every chord and keeps structure", () => {
    const chart = parse("|: F | C/E | N.C. :|");
    const up = transposeChart(chart, 2, false);
    expect(formatChartText(up)).toEqual(["|: G | D/F♯ | N.C. :|"]);
  });

  it("replaces one chord and drops simile", () => {
    const chart = parse("| C | % |");
    const next = replaceChartChord(chart, { row: 0, bar: 1, chord: 0 }, "Am7");
    expect(formatChartText(next)).toEqual(["| C | Am7 |"]);
  });

  it("finds chords it cannot read", () => {
    expect(unrecognizedChords(parse("| C | H7 | Xyz |"))).toEqual(["H7", "Xyz"]);
  });
});

describe("chartFromLegacyLines", () => {
  it("makes every chord a bar", () => {
    const chart = chartFromLegacyLines(["Em - A", "5/4 Cmaj7 - G/B - %"]);
    expect(formatChartText(chart)).toEqual([
      "| Em | A |",
      "| 5/4 Cmaj7 | G/B | % |",
    ]);
  });
});
