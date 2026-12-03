import type { Voicing } from "./index";

/**
 * The open-position chord shapes a guitarist reaches for with a capo: no full
 * barre, open strings where possible. Frets are relative to the capo (0 is
 * the capo itself, or the nut without one), low E to high E, "x" muted.
 *
 * `difficulty` is how much harder than a plain open chord the shape is, on
 * the same scale the capo planner uses (0 = open, 3 = full barre). Shapes
 * with a small partial barre (F, Dm7, Dmaj7) sit in between.
 *
 * Every entry is checked against the chord's notes in `tests/open-shapes.test.ts`.
 */
export type OpenShape = Voicing & {
  /** The chord as the shape is named, e.g. "Em", "D/F#". ASCII accidentals. */
  symbol: string;
  difficulty?: number;
};

const PARTIAL_BARRE = 0.5;
const SMALL_STRETCH = 0.3;

export const OPEN_SHAPES: OpenShape[] = [
  // ── Major ──────────────────────────────────────────────
  { symbol: "C", name: "Åpen C", frets: ["x", 3, 2, 0, 1, 0] },
  { symbol: "D", name: "Åpen D", frets: ["x", "x", 0, 2, 3, 2] },
  { symbol: "E", name: "Åpen E", frets: [0, 2, 2, 1, 0, 0] },
  {
    symbol: "F",
    name: "Liten F",
    frets: ["x", "x", 3, 2, 1, 1],
    difficulty: PARTIAL_BARRE,
  },
  { symbol: "G", name: "Åpen G", frets: [3, 2, 0, 0, 0, 3] },
  { symbol: "A", name: "Åpen A", frets: ["x", 0, 2, 2, 2, 0] },

  // ── Minor ──────────────────────────────────────────────
  { symbol: "Am", name: "Åpen Am", frets: ["x", 0, 2, 2, 1, 0] },
  { symbol: "Dm", name: "Åpen Dm", frets: ["x", "x", 0, 2, 3, 1] },
  { symbol: "Em", name: "Åpen Em", frets: [0, 2, 2, 0, 0, 0] },

  // ── Dominant 7 ─────────────────────────────────────────
  { symbol: "C7", name: "Åpen C7", frets: ["x", 3, 2, 3, 1, 0] },
  { symbol: "D7", name: "Åpen D7", frets: ["x", "x", 0, 2, 1, 2] },
  { symbol: "E7", name: "Åpen E7", frets: [0, 2, 0, 1, 0, 0] },
  { symbol: "G7", name: "Åpen G7", frets: [3, 2, 0, 0, 0, 1] },
  { symbol: "A7", name: "Åpen A7", frets: ["x", 0, 2, 0, 2, 0] },
  {
    symbol: "B7",
    name: "Åpen B7",
    frets: ["x", 2, 1, 2, 0, 2],
    difficulty: SMALL_STRETCH,
  },

  // ── Minor 7 ────────────────────────────────────────────
  { symbol: "Am7", name: "Åpen Am7", frets: ["x", 0, 2, 0, 1, 0] },
  {
    symbol: "Dm7",
    name: "Åpen Dm7",
    frets: ["x", "x", 0, 2, 1, 1],
    difficulty: SMALL_STRETCH,
  },
  { symbol: "Em7", name: "Åpen Em7", frets: [0, 2, 2, 0, 3, 0] },
  {
    symbol: "Bm7",
    name: "Åpen Bm7",
    frets: ["x", 2, 0, 2, 0, 2],
    difficulty: SMALL_STRETCH,
  },

  // ── Major 7 ────────────────────────────────────────────
  { symbol: "Cmaj7", name: "Åpen Cmaj7", frets: ["x", 3, 2, 0, 0, 0] },
  {
    symbol: "Dmaj7",
    name: "Åpen Dmaj7",
    frets: ["x", "x", 0, 2, 2, 2],
    difficulty: SMALL_STRETCH,
  },
  { symbol: "Emaj7", name: "Åpen Emaj7", frets: [0, 2, 1, 1, 0, 0] },
  { symbol: "Fmaj7", name: "Åpen Fmaj7", frets: ["x", "x", 3, 2, 1, 0] },
  { symbol: "Gmaj7", name: "Åpen Gmaj7", frets: [3, 2, 0, 0, 0, 2] },
  { symbol: "Amaj7", name: "Åpen Amaj7", frets: ["x", 0, 2, 1, 2, 0] },

  // ── Suspended ──────────────────────────────────────────
  { symbol: "Csus4", name: "Åpen Csus4", frets: ["x", 3, 3, 0, 1, 1] },
  { symbol: "Dsus2", name: "Åpen Dsus2", frets: ["x", "x", 0, 2, 3, 0] },
  { symbol: "Dsus4", name: "Åpen Dsus4", frets: ["x", "x", 0, 2, 3, 3] },
  { symbol: "Esus4", name: "Åpen Esus4", frets: [0, 2, 2, 2, 0, 0] },
  { symbol: "Gsus4", name: "Åpen Gsus4", frets: [3, "x", 0, 0, 1, 3] },
  { symbol: "Asus2", name: "Åpen Asus2", frets: ["x", 0, 2, 2, 0, 0] },
  { symbol: "Asus4", name: "Åpen Asus4", frets: ["x", 0, 2, 2, 3, 0] },
  { symbol: "A7sus4", name: "Åpen A7sus4", frets: ["x", 0, 2, 0, 3, 0] },
  { symbol: "E7sus4", name: "Åpen E7sus4", frets: [0, 2, 0, 2, 0, 0] },
  { symbol: "D7sus4", name: "Åpen D7sus4", frets: ["x", "x", 0, 2, 1, 3] },

  // ── Add9, 6 and 9 ──────────────────────────────────────
  { symbol: "Cadd9", name: "Åpen Cadd9", frets: ["x", 3, 2, 0, 3, 0] },
  { symbol: "Eadd9", name: "Åpen Eadd9", frets: [0, 2, 2, 1, 0, 2] },
  { symbol: "Emadd9", name: "Åpen Em(add9)", frets: [0, 2, 4, 0, 0, 0] },
  { symbol: "C6", name: "Åpen C6", frets: ["x", 3, 2, 2, 1, 0] },
  { symbol: "D6", name: "Åpen D6", frets: ["x", "x", 0, 2, 0, 2] },
  { symbol: "E6", name: "Åpen E6", frets: [0, 2, 2, 1, 2, 0] },
  { symbol: "G6", name: "Åpen G6", frets: [3, 2, 0, 0, 0, 0] },
  {
    symbol: "A6",
    name: "Åpen A6",
    frets: ["x", 0, 2, 2, 2, 2],
    difficulty: SMALL_STRETCH,
  },
  { symbol: "Am6", name: "Åpen Am6", frets: ["x", 0, 2, 2, 1, 2] },
  { symbol: "Dm6", name: "Åpen Dm6", frets: ["x", "x", 0, 2, 0, 1] },
  { symbol: "Em6", name: "Åpen Em6", frets: [0, 2, 2, 0, 2, 0] },
  { symbol: "E9", name: "Åpen E9", frets: [0, 2, 0, 1, 0, 2] },

  // ── Diminished, half-diminished, augmented ─────────────
  // A dim7 chord repeats every minor third, so one shape serves four roots.
  { symbol: "Ddim7", name: "Åpen Ddim7", frets: ["x", "x", 0, 1, 0, 1] },
  { symbol: "Fdim7", name: "Åpen Fdim7", frets: ["x", "x", 0, 1, 0, 1] },
  { symbol: "Abdim7", name: "Åpen A♭dim7", frets: ["x", "x", 0, 1, 0, 1] },
  { symbol: "Bdim7", name: "Åpen Bdim7", frets: ["x", "x", 0, 1, 0, 1] },
  {
    symbol: "Dm7b5",
    name: "Åpen Dm7♭5",
    frets: ["x", "x", 0, 1, 1, 1],
    difficulty: SMALL_STRETCH,
  },
  { symbol: "Em7b5", name: "Åpen Em7♭5", frets: [0, 1, 2, 0, 3, 0] },
  { symbol: "Caug", name: "Åpen Caug", frets: ["x", 3, 2, 1, 1, 0] },
  { symbol: "Eaug", name: "Åpen Eaug", frets: [0, 3, 2, 1, 1, 0] },

  // ── Slash chords ───────────────────────────────────────
  { symbol: "C/E", name: "C med E i bass", frets: [0, 3, 2, 0, 1, 0] },
  { symbol: "C/G", name: "C med G i bass", frets: [3, 3, 2, 0, 1, 0] },
  { symbol: "C/B", name: "C med B i bass", frets: ["x", 2, 2, 0, 1, 0] },
  { symbol: "C/D", name: "C med D i bass", frets: ["x", "x", 0, 0, 1, 0] },
  { symbol: "D/F#", name: "D med F♯ i bass", frets: [2, "x", 0, 2, 3, 2] },
  { symbol: "D/A", name: "D med A i bass", frets: ["x", 0, 0, 2, 3, 2] },
  { symbol: "D/C", name: "D med C i bass", frets: ["x", 3, 0, 2, 3, 2] },
  { symbol: "E/B", name: "E med B i bass", frets: ["x", 2, 2, 1, 0, 0] },
  {
    symbol: "F/A",
    name: "F med A i bass",
    frets: ["x", 0, 3, 2, 1, 1],
    difficulty: PARTIAL_BARRE,
  },
  {
    symbol: "F/C",
    name: "F med C i bass",
    frets: ["x", 3, 3, 2, 1, 1],
    difficulty: PARTIAL_BARRE,
  },
  { symbol: "G/B", name: "G med B i bass", frets: ["x", 2, 0, 0, 0, 3] },
  { symbol: "G/D", name: "G med D i bass", frets: ["x", "x", 0, 0, 0, 3] },
  { symbol: "G/F#", name: "G med F♯ i bass", frets: [2, "x", 0, 0, 0, 3] },
  { symbol: "A/E", name: "A med E i bass", frets: [0, 0, 2, 2, 2, 0] },
  { symbol: "Am/G", name: "Am med G i bass", frets: [3, "x", 2, 2, 1, 0] },
  { symbol: "Am/E", name: "Am med E i bass", frets: [0, 0, 2, 2, 1, 0] },
  { symbol: "Am/C", name: "Am med C i bass", frets: ["x", 3, 2, 2, 1, 0] },
  { symbol: "Dm/A", name: "Dm med A i bass", frets: ["x", 0, 0, 2, 3, 1] },
  { symbol: "Em/B", name: "Em med B i bass", frets: ["x", 2, 2, 0, 0, 0] },
  { symbol: "Em/D", name: "Em med D i bass", frets: ["x", "x", 0, 0, 0, 0] },
];
