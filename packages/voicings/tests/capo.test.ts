import { describe, expect, it } from "vitest";

import {
  chordsFromLines,
  normalizeCapoChord,
  planCapo,
  prettyChord,
  shapeForChord,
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
