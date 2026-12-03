import { describe, expect, it } from "vitest";

import {
  chordsFromLines,
  chordTokens,
  mapChordTokens,
  normalizeCapoChord,
  planCapo,
  prettyChord,
  shapeForChord,
  songChords,
} from "../src/capo";

describe("shapeForChord", () => {
  it("plays Fm as an open Em shape with capo 1", () => {
    const shape = shapeForChord("Fm", 1);
    expect(shape).toMatchObject({
      original: "Fm",
      transposed: "Em",
      shape: "Em",
      frets: [0, 2, 2, 0, 0, 0],
      kind: "open",
      simplified: false,
      droppedBass: null,
    });
  });

  it("keeps the chord without capo", () => {
    expect(shapeForChord("G", 0)).toMatchObject({ shape: "G", kind: "open" });
  });

  it("reads Unicode accidentals and finds slash shapes", () => {
    expect(shapeForChord("B♭/D", 3)).toMatchObject({
      transposed: "G/B",
      shape: "G/B",
      droppedBass: null,
    });
  });

  it("simplifies extensions when there is no open shape for them", () => {
    expect(shapeForChord("Fm9", 1)).toMatchObject({
      transposed: "Em9",
      shape: "Em7",
      simplified: true,
      kind: "open",
    });
  });

  it("drops a slash bass it has no shape for and says so", () => {
    const shape = shapeForChord("Bb/C", 1);
    expect(shape).toMatchObject({ shape: "A", droppedBass: "B" });
  });

  it("falls back to the lowest barre shape", () => {
    expect(shapeForChord("Bm", 0)).toMatchObject({
      shape: "Bm",
      kind: "barre",
      frets: ["x", 2, 4, 4, 3, 2],
      name: "Barré 2. bånd",
    });
    expect(shapeForChord("F#m", 0)).toMatchObject({
      kind: "barre",
      frets: [2, 4, 4, 2, 2, 2],
    });
  });

  it("calls the small F partial, not barre", () => {
    expect(shapeForChord("F", 0)?.kind).toBe("partial");
  });

  it("returns null for non-chords", () => {
    expect(shapeForChord("N.C.", 0)).toBeNull();
    expect(shapeForChord("x2", 0)).toBeNull();
  });
});

describe("planCapo", () => {
  it("puts the capo on 1 for F minor chords", () => {
    const plan = planCapo(["Fm", "Bbm", "Eb", "Ab", "Fm"]);
    expect(plan.recommendedCapo).toBe(1);
    const option = plan.options[1]!;
    expect(option.shapes.map((shape) => shape.shape)).toEqual([
      "Em",
      "Am",
      "D",
      "G",
    ]);
    expect(option.barreCount).toBe(0);
    expect(option.openShare).toBe(1);
  });

  it("leaves C, F and G without capo", () => {
    expect(planCapo(["C", "F", "G", "C"]).recommendedCapo).toBe(0);
  });

  it("finds an all-open capo for B♭ major", () => {
    const plan = planCapo(["Bb", "Eb", "F", "Gm"]);
    const best = plan.options[plan.recommendedCapo]!;
    expect(best.barreCount).toBe(0);
    expect([1, 3]).toContain(plan.recommendedCapo);
  });

  it("weighs chords by how often they are played", () => {
    const plan = planCapo(["Bm", "Bm", "Bm", "G"]);
    expect(plan.options[0]!.openShare).toBe(0.25);
  });

  it("scores every capo up to maxCapo and reports non-chords", () => {
    const plan = planCapo(["C", "N.C.", "G"], { maxCapo: 5 });
    expect(plan.options.map((option) => option.capo)).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
    expect(plan.unrecognized).toEqual(["N.C."]);
  });

  it("handles an empty chart", () => {
    const plan = planCapo([]);
    expect(plan.recommendedCapo).toBe(0);
    expect(plan.options[0]!.shapes).toEqual([]);
  });
});

describe("chart helpers", () => {
  it("reads chords like the chart view", () => {
    expect(chordsFromLines(["4/4 C - % - G", "Am | F"])).toEqual([
      "C",
      "C",
      "G",
      "Am",
      "F",
    ]);
  });

  it("normalizes common spellings", () => {
    expect(normalizeCapoChord("CM7")).toBe("Cmaj7");
    expect(normalizeCapoChord("CΔ7")).toBe("Cmaj7");
    expect(normalizeCapoChord("C-7")).toBe("Cm7");
    expect(normalizeCapoChord("Cmin7")).toBe("Cm7");
    expect(normalizeCapoChord("Am7(b5)")).toBe("Am7b5");
    expect(normalizeCapoChord("E♭maj7")).toBe("Ebmaj7");
  });

  it("prints accidentals as symbols", () => {
    expect(prettyChord("Bb/F#")).toBe("B♭/F♯");
    expect(prettyChord("Em7")).toBe("Em7");
  });
});

describe("high capo", () => {
  it("still gives every chord a shape", () => {
    for (let capo = 0; capo <= 12; capo += 1) {
      for (const chord of ["C", "Eb", "F#m7", "Bbmaj7", "G#dim7", "Dbm7b5"]) {
        expect(shapeForChord(chord, capo), `${chord} capo ${capo}`).not.toBeNull();
      }
    }
  });
});

describe("simplification order", () => {
  it("prefers the closer simplification even when it is a little harder", () => {
    // Dm7 has a small partial barre, but Fm9 at capo 3 should still be Dm7, not Dm.
    expect(shapeForChord("Fm9", 3)?.shape).toBe("Dm7");
  });
});

describe("minus signs and separators", () => {
  it("keeps C-7 as one minor chord but splits Am-F", () => {
    expect(chordTokens("C-7 - F-7 | Bb7-Eb")).toEqual([
      "C-7",
      "F-7",
      "Bb7",
      "Eb",
    ]);
    expect(chordsFromLines(["Am-F - %"])).toEqual(["Am", "F", "F"]);
    expect(shapeForChord("C-7", 0)?.shape).toBe("Cm7");
  });

  it("maps tokens and keeps every separator", () => {
    expect(
      mapChordTokens("4/4 C-7 - F | Am-G", (token) => `[${token}]`),
    ).toBe("[4/4] [C-7] - [F] | [Am]-[G]");
  });
});

describe("songChords", () => {
  const sections = [
    { id: "vers", chordLines: ["Bbm - Bbm"] },
    { id: "bro", chordLines: ["Am - Am"] },
    { id: "ubrukt", chordLines: ["Dm"] },
  ];

  it("weighs sections by how often the arrangement plays them", () => {
    const { played, shown } = songChords(sections, ["vers", "vers", "vers", "bro"]);
    expect(played.filter((chord) => chord === "Bbm")).toHaveLength(6);
    expect(played).not.toContain("Dm");
    expect(shown).toContain("Dm");

    const plan = planCapo(played, { alsoShow: shown });
    expect(plan.recommendedCapo).toBe(1);
    // Dm gets a shape but does not count as a played chord.
    expect(plan.options[1]!.shapes.map((shape) => shape.original)).toContain("Dm");
    expect(plan.options[1]!.openCount + plan.options[1]!.barreCount).toBe(2);

    // Without the arrangement the two sections weigh the same, and capo 0 wins.
    expect(planCapo(songChords(sections.slice(0, 2)).played).recommendedCapo).toBe(0);
  });

  it("falls back to every section when the arrangement names none", () => {
    expect(songChords(sections, ["finnes-ikke"]).played).toEqual([
      "Bbm",
      "Bbm",
      "Am",
      "Am",
      "Dm",
    ]);
  });
});

describe("altered fifths", () => {
  it("marks shapes for flattened-fifth chords as simplified", () => {
    for (const chord of ["C7(b5)", "Cmaj7b5", "Cmaj7(b5)", "C7-5"]) {
      expect(shapeForChord(chord, 0)?.simplified, chord).toBe(true);
    }
  });

  it("does not flag half-diminished or diminished chords", () => {
    expect(shapeForChord("Em7b5", 0)).toMatchObject({ shape: "Em7b5", simplified: false });
    expect(shapeForChord("Bdim7", 0)?.simplified).toBe(false);
  });

  it("marks sharp-fifth sevenths as simplified augmented shapes", () => {
    expect(shapeForChord("C7#5", 0)).toMatchObject({ shape: "Caug", simplified: true });
  });
});

describe("simplified is decided by tones", () => {
  it.each([
    ["Cmaj7(add9)", true],
    ["C7(add9)", true],
    ["Cmaj9", true],
    ["C13", true],
    ["C6/9", true],
    ["Caug", false],
    ["Cdim", false],
    // An open C7 with a simplification penalty is still cheaper than a C9 barre.
    ["C9", true],
  ])("%s at capo 0 is simplified: %s", (chord, expected) => {
    expect(shapeForChord(chord, 0)!.simplified).toBe(expected);
  });

  it("reads 6/9 as a chord, not a slash bass", () => {
    const shape = shapeForChord("C6/9", 0)!;
    expect(shape).toMatchObject({ simplified: true, droppedBass: null });
    // Either open grip is a fair stand-in; neither plays both the 6 and the 9.
    expect(["C6", "Cadd9"]).toContain(shape.shape);
  });

  it("keeps exact open shapes exact", () => {
    for (const chord of ["E9", "Cadd9", "Emadd9", "Am6", "A7sus4", "Fmaj7", "Bdim7"]) {
      expect(shapeForChord(chord, 0)?.simplified, chord).toBe(false);
    }
  });
});
