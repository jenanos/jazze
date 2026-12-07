import {
  getChordCoreIntervals,
  parseChordSymbol,
  type ParsedChordSymbol,
} from "@repo/theory";

import { OPEN_SHAPES, type OpenShape } from "./open-shapes";

/**
 * Capo planning: which capo fret lets a song be played with the most open
 * chord shapes, and which shape each chord becomes there.
 *
 * With a capo on fret `c`, a chord that sounds as X is played with the shape
 * of X moved down `c` semitones: Fm with capo 1 is played as an Em shape.
 * Every shape returned here has its frets relative to the capo, so it is the
 * grip the guitarist already knows without one.
 */

export type Fret = number | "x";

export type ShapeKind = "open" | "partial" | "barre";

export type CapoShape = {
  /** The chord as written in the chart, e.g. "Fm9" or "B♭/D". */
  original: string;
  /** The chord moved down by the capo, before any simplification, e.g. "Em9". */
  transposed: string;
  /** The shape to play, e.g. "Em7". ASCII accidentals. */
  shape: string;
  /** Short description of the grip, e.g. "Åpen Em7" or "Barré 3. bånd". */
  name: string;
  /** Low E to high E, relative to the capo. */
  frets: Fret[];
  kind: ShapeKind;
  /** The shape leaves out extensions or alterations of the original, e.g. Em9 played as Em7. */
  simplified: boolean;
  /** A slash bass the shape does not play, in shape terms (play it yourself or leave it out). */
  droppedBass: string | null;
  /** Planner cost: 0 for a plain open chord, 3 for a full barre. */
  cost: number;
};

export type CapoOption = {
  capo: number;
  /** Average cost per chord played, plus a little per capo fret. Lower is better. */
  score: number;
  /** Distinct chords played that need no full barre at this capo. */
  openCount: number;
  /** Distinct chords played that need a barre or movable shape at this capo. */
  barreCount: number;
  /** Share of all chords played (with repeats) that need no full barre, 0–1. */
  openShare: number;
  /** One entry per distinct chord (alsoShow included), in order of first appearance. */
  shapes: CapoShape[];
};

export type CapoPlan = {
  recommendedCapo: number;
  /** Every capo from 0 to maxCapo, in fret order. */
  options: CapoOption[];
  /** Tokens that are not chords the planner understands, e.g. "N.C.". */
  unrecognized: string[];
};

export const DEFAULT_MAX_CAPO = 9;
export const MAX_CAPO = 12;

/** Names guitarists use for shapes: sharps for F♯/C♯, flats for B♭/E♭/A♭. */
const SHAPE_NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

/** Each fret of capo costs this much, so equal options prefer a lower capo. */
const CAPO_FRET_COST = 0.05;
const SIMPLIFIED_COST = 0.4;
/** Each further fallback (Em9 → Em7 → Em) costs this much more. */
const FALLBACK_STEP_COST = 0.3;
const DROPPED_BASS_COST = 0.6;
const FULL_BARRE_COST = 3;
const MOVABLE_SHAPE_COST = 2.5;
const OPEN_TEMPLATE_COST = 0.2;
/** Anything below this needs no full barre. */
const PARTIAL_THRESHOLD = 0.5;
const BARRE_THRESHOLD = 2;

function mod12(value: number) {
  return ((value % 12) + 12) % 12;
}

function shapeNoteName(pc: number) {
  return SHAPE_NOTE_NAMES[mod12(pc)]!;
}

/**
 * Brings common spellings into the form `parseChordSymbol` understands:
 * Unicode accidentals, parentheses, CM7/CΔ7 for maj7, C-7 and Cmin7 for
 * minor, and C6/9 (which is not a slash chord).
 */
export function normalizeCapoChord(symbol: string): string {
  let value = symbol
    .trim()
    .replace(/♭/g, "b")
    .replace(/♯/g, "#")
    .replace(/[()]/g, "")
    .replace(/Δ/g, "maj")
    // 6/9 is a chord, not a slash bass.
    .replace(/6\/9/g, "6add9");
  const match = value.match(/^([A-Ga-g][b#]?)(.*)$/);
  if (!match) return value;
  let [, root, body] = match as unknown as [string, string, string];
  root = root.charAt(0).toUpperCase() + root.slice(1);
  if (/^M(?!aj)/.test(body)) body = `maj${body.slice(1)}`;
  else if (/^min/i.test(body)) body = `m${body.slice(3)}`;
  else if (/^mi(?!n)/.test(body)) body = `m${body.slice(2)}`;
  else if (body.startsWith("-")) body = `m${body.slice(1)}`;
  value = `${root}${body}`;
  return value;
}

type SuffixCandidate = { suffix: string; simplified: boolean };

/** The tones each shape suffix plays, as semitones above the root. */
const SUFFIX_INTERVALS: Record<string, readonly number[]> = {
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
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  aug: [0, 4, 8],
};

const EXTENSION_INTERVALS: Record<string, number> = {
  "6": 9,
  add9: 2,
  "9": 2,
  "11": 5,
  "13": 9,
  b9: 1,
  "#9": 3,
  "#11": 6,
  b13: 8,
};

/** Every tone the chord symbol asks for, as semitones above the root. */
export function chordIntervals(parsed: ParsedChordSymbol): Set<number> {
  const intervals = new Set(getChordCoreIntervals(parsed));
  for (const extension of parsed.extensions) {
    const interval = EXTENSION_INTERVALS[extension];
    if (interval !== undefined) intervals.add(interval);
  }
  const body = parsed.body.toLowerCase();
  const diminished =
    parsed.baseQuality === "diminished" ||
    parsed.baseQuality === "half-diminished";
  if (!diminished && intervals.has(7)) {
    if (/(b|-)5/.test(body)) {
      intervals.delete(7);
      intervals.add(6);
    } else if (/aug|\+|#5/.test(body)) {
      intervals.delete(7);
      intervals.add(8);
    }
  }
  return intervals;
}

/**
 * Whether a shape suffix plays exactly the chord: every tone the symbol asks
 * for (the perfect fifth may be left out) and nothing it does not.
 */
function isFaithful(suffix: string, wanted: ReadonlySet<number>) {
  const plays = SUFFIX_INTERVALS[suffix];
  if (!plays) return false;
  const played = new Set(plays);
  for (const interval of wanted) {
    if (interval !== 7 && !played.has(interval)) return false;
  }
  return plays.every((interval) => wanted.has(interval));
}

/**
 * The shape suffixes that can stand for a chord, best first. The first is the
 * chord itself when Jazze has shapes for it; later ones drop extensions, so a
 * Cm9 can still be played as Cm7 or Cm.
 *
 * `simplified` is decided by comparing tones, not by listing cases: a shape
 * that misses a tone of the chord (Cmaj7 for Cmaj7(add9), C7 for C7b5) or
 * adds one (Cdim7 for Cdim) is a simplification.
 */
export function suffixCandidates(parsed: ParsedChordSymbol): SuffixCandidate[] {
  const wanted = chordIntervals(parsed);
  return baseSuffixCandidates(parsed).map((candidate) => ({
    suffix: candidate.suffix,
    simplified: candidate.simplified || !isFaithful(candidate.suffix, wanted),
  }));
}

function baseSuffixCandidates(parsed: ParsedChordSymbol): SuffixCandidate[] {
  const body = parsed.body.toLowerCase();
  const ext = new Set<string>(parsed.extensions);
  const has = (token: string) => ext.has(token as never);
  const alterations = ["b9", "#9", "#11", "b13"].some(has);
  const upper = has("9") || has("11") || has("13") || alterations;

  if (/aug|\+|#5/.test(body) && parsed.baseQuality === "major") {
    return [
      { suffix: "aug", simplified: parsed.seventhType !== "none" },
      { suffix: "", simplified: true },
    ];
  }

  switch (parsed.baseQuality) {
    case "half-diminished":
      return [{ suffix: "m7b5", simplified: upper }];
    case "diminished":
      return parsed.seventhType === "°7"
        ? [{ suffix: "dim7", simplified: false }]
        : [
            { suffix: "dim", simplified: false },
            { suffix: "dim7", simplified: true },
          ];
    case "suspended": {
      if (has("sus2") && !has("sus4")) {
        return [
          { suffix: "sus2", simplified: parsed.seventhType !== "none" },
          { suffix: "", simplified: true },
        ];
      }
      if (parsed.seventhType === "7") {
        return [
          { suffix: "7sus4", simplified: upper },
          { suffix: "sus4", simplified: true },
          { suffix: "7", simplified: true },
        ];
      }
      return [
        { suffix: "sus4", simplified: upper },
        { suffix: "", simplified: true },
      ];
    }
    case "minor": {
      if (parsed.seventhType === "7") {
        return [
          { suffix: "m7", simplified: upper || has("6") },
          { suffix: "m", simplified: true },
        ];
      }
      if (parsed.seventhType === "maj7") {
        return [{ suffix: "m", simplified: true }];
      }
      if (has("add9")) {
        return [
          { suffix: "madd9", simplified: false },
          { suffix: "m", simplified: true },
        ];
      }
      if (has("6")) {
        return [
          { suffix: "m6", simplified: has("9") },
          { suffix: "m", simplified: true },
        ];
      }
      return [{ suffix: "m", simplified: upper }];
    }
    case "major":
    default: {
      if (parsed.seventhType === "7") {
        const plainNinth =
          has("9") && !has("11") && !has("13") && !alterations;
        return [
          ...(plainNinth ? [{ suffix: "9", simplified: false }] : []),
          { suffix: "7", simplified: upper },
          { suffix: "", simplified: true },
        ];
      }
      if (parsed.seventhType === "maj7") {
        return [
          { suffix: "maj7", simplified: upper || has("6") },
          { suffix: "", simplified: true },
        ];
      }
      if (has("add9")) {
        return [
          { suffix: "add9", simplified: false },
          { suffix: "", simplified: true },
        ];
      }
      if (has("6")) {
        return [
          { suffix: "6", simplified: has("9") },
          { suffix: "", simplified: true },
        ];
      }
      return [{ suffix: "", simplified: upper }];
    }
  }
}

// ── Shape lookup ──────────────────────────────────────────

function shapeKey(rootPc: number, suffix: string, bassPc?: number) {
  return `${mod12(rootPc)}|${suffix}|${bassPc === undefined ? "" : mod12(bassPc)}`;
}

const OPEN_SHAPE_INDEX: ReadonlyMap<string, OpenShape> = (() => {
  const index = new Map<string, OpenShape>();
  for (const shape of OPEN_SHAPES) {
    const match = shape.symbol.match(/^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/);
    const parsed = match ? parseChordSymbol(`${match[1]}`) : null;
    const bass = match?.[3] ? parseChordSymbol(match[3]) : null;
    if (!match || !parsed) {
      throw new Error(`Ugyldig grep i OPEN_SHAPES: ${shape.symbol}`);
    }
    index.set(shapeKey(parsed.rootPc, match[2] ?? "", bass?.rootPc), shape);
  }
  return index;
})();

/** For tests: the library entry a root, suffix and bass would use. */
export function findOpenShape(
  rootPc: number,
  suffix: string,
  bassPc?: number,
): OpenShape | undefined {
  return OPEN_SHAPE_INDEX.get(shapeKey(rootPc, suffix, bassPc));
}

/**
 * Movable shapes for chords without an open grip. `offsets` are relative to
 * the fret the root sits on, on string `rootString` (6 = low E). Negative
 * offsets reach below the root fret, so those need it to be at least 1.
 */
type MovableTemplate = {
  suffix: string;
  rootString: 6 | 5 | 4;
  offsets: Fret[];
  fullBarre: boolean;
};

const STRING_OPEN_PC: Record<6 | 5 | 4, number> = { 6: 4, 5: 9, 4: 2 };

const MOVABLE_TEMPLATES: MovableTemplate[] = [
  { suffix: "", rootString: 6, offsets: [0, 2, 2, 1, 0, 0], fullBarre: true },
  { suffix: "", rootString: 5, offsets: ["x", 0, 2, 2, 2, 0], fullBarre: true },
  { suffix: "m", rootString: 6, offsets: [0, 2, 2, 0, 0, 0], fullBarre: true },
  { suffix: "m", rootString: 5, offsets: ["x", 0, 2, 2, 1, 0], fullBarre: true },
  { suffix: "7", rootString: 6, offsets: [0, 2, 0, 1, 0, 0], fullBarre: true },
  { suffix: "7", rootString: 5, offsets: ["x", 0, 2, 0, 2, 0], fullBarre: true },
  { suffix: "m7", rootString: 6, offsets: [0, 2, 0, 0, 0, 0], fullBarre: true },
  { suffix: "m7", rootString: 5, offsets: ["x", 0, 2, 0, 1, 0], fullBarre: true },
  { suffix: "maj7", rootString: 6, offsets: [0, "x", 1, 1, 0, "x"], fullBarre: false },
  { suffix: "maj7", rootString: 5, offsets: ["x", 0, 2, 1, 2, 0], fullBarre: true },
  { suffix: "sus4", rootString: 6, offsets: [0, 2, 2, 2, 0, 0], fullBarre: true },
  { suffix: "sus4", rootString: 5, offsets: ["x", 0, 2, 2, 3, 0], fullBarre: true },
  { suffix: "sus2", rootString: 5, offsets: ["x", 0, 2, 2, 0, 0], fullBarre: true },
  { suffix: "7sus4", rootString: 5, offsets: ["x", 0, 2, 0, 3, 0], fullBarre: true },
  { suffix: "6", rootString: 5, offsets: ["x", 0, 2, 2, 2, 2], fullBarre: true },
  { suffix: "m6", rootString: 5, offsets: ["x", 0, 2, 2, 1, 2], fullBarre: true },
  { suffix: "9", rootString: 5, offsets: ["x", 0, -1, 0, 0, 0], fullBarre: true },
  { suffix: "m7b5", rootString: 5, offsets: ["x", 0, 1, 0, 1, "x"], fullBarre: false },
  { suffix: "dim7", rootString: 4, offsets: ["x", "x", 0, 1, 0, 1], fullBarre: false },
  { suffix: "dim", rootString: 4, offsets: ["x", "x", 0, 1, 3, 1], fullBarre: false },
  { suffix: "aug", rootString: 5, offsets: ["x", 0, -1, -2, -2, "x"], fullBarre: false },
];

/**
 * Above this fret (capo included) a shape is cramped or off a normal neck, so
 * it costs extra. It is still offered: every chord must get some shape.
 */
const MAX_NECK_FRET = 15;
const HIGH_ON_NECK_COST = 2;

type ShapeChoice = Omit<CapoShape, "original" | "transposed">;

function movableShape(rootPc: number, suffix: string, capo: number) {
  let best: ShapeChoice | undefined;
  let bestRootFret = Infinity;

  for (const template of MOVABLE_TEMPLATES) {
    if (template.suffix !== suffix) continue;
    const rootFret = mod12(rootPc - STRING_OPEN_PC[template.rootString]);
    const numeric = template.offsets.filter(
      (offset): offset is number => offset !== "x",
    );
    if (rootFret + Math.min(...numeric) < 0) continue;
    const tooHigh = capo + rootFret + Math.max(...numeric) > MAX_NECK_FRET;

    const frets = template.offsets.map((offset) =>
      offset === "x" ? "x" : offset + rootFret,
    );
    const isOpen = rootFret === 0;
    const cost =
      (isOpen
        ? OPEN_TEMPLATE_COST
        : template.fullBarre
          ? FULL_BARRE_COST
          : MOVABLE_SHAPE_COST) + (tooHigh ? HIGH_ON_NECK_COST : 0);
    const choice: ShapeChoice = {
      shape: `${shapeNoteName(rootPc)}${suffix}`,
      name: isOpen
        ? `Åpen ${shapeNoteName(rootPc)}${suffix}`
        : template.fullBarre
          ? `Barré ${rootFret}. bånd`
          : `Flyttbart grep, ${rootFret}. bånd`,
      frets,
      kind: isOpen ? "open" : "barre",
      simplified: false,
      droppedBass: null,
      cost,
    };
    // Cheapest first; between equals, the one nearer the capo.
    if (
      !best ||
      choice.cost < best.cost ||
      (choice.cost === best.cost && rootFret < bestRootFret)
    ) {
      best = choice;
      bestRootFret = rootFret;
    }
  }

  return best;
}

function kindForCost(cost: number): ShapeKind {
  if (cost >= BARRE_THRESHOLD) return "barre";
  if (cost >= PARTIAL_THRESHOLD) return "partial";
  return "open";
}

function fromOpenShape(shape: OpenShape): ShapeChoice {
  const cost = shape.difficulty ?? 0;
  return {
    shape: shape.symbol,
    name: shape.name,
    frets: shape.frets,
    kind: kindForCost(cost),
    simplified: false,
    droppedBass: null,
    cost,
  };
}

/**
 * The shape to play a chord with at a given capo, or null when the symbol is
 * not a chord. Picks the cheapest of: the exact open shape, a simplified open
 * shape, the open shape without the slash bass, and a movable barre shape.
 */
export function shapeForChord(chord: string, capo: number): CapoShape | null {
  const parsed = parseChordSymbol(normalizeCapoChord(chord));
  if (!parsed) return null;

  const rootPc = mod12(parsed.rootPc - capo);
  const bassPc =
    parsed.slashBassPc !== undefined && parsed.slashBassPc !== parsed.rootPc
      ? mod12(parsed.slashBassPc - capo)
      : undefined;
  const transposed = `${shapeNoteName(rootPc)}${parsed.body}${
    bassPc === undefined ? "" : `/${shapeNoteName(bassPc)}`
  }`;

  let best: ShapeChoice | undefined;
  const consider = (choice: ShapeChoice | undefined) => {
    if (choice && (!best || choice.cost < best.cost)) best = choice;
  };

  suffixCandidates(parsed).forEach(({ suffix, simplified }, index) => {
    const penalty =
      (simplified ? SIMPLIFIED_COST : 0) + index * FALLBACK_STEP_COST;
    const mark = (choice: ShapeChoice | undefined, droppedBass: boolean) =>
      choice && {
        ...choice,
        simplified,
        droppedBass:
          droppedBass && bassPc !== undefined ? shapeNoteName(bassPc) : null,
        cost:
          choice.cost + penalty + (droppedBass ? DROPPED_BASS_COST : 0),
      };

    if (bassPc !== undefined) {
      const slashShape = findOpenShape(rootPc, suffix, bassPc);
      consider(mark(slashShape && fromOpenShape(slashShape), false));
    }
    const plain = findOpenShape(rootPc, suffix);
    consider(mark(plain && fromOpenShape(plain), bassPc !== undefined));
    consider(mark(movableShape(rootPc, suffix, capo), bassPc !== undefined));
  });

  if (!best) return null;
  return { original: chord, transposed, ...best };
}

// ── Chart parsing ─────────────────────────────────────────

function isTimeSignature(token: string) {
  return /^\d+\/\d+$/.test(token);
}

/**
 * A hyphen separates chords when another chord (or %) follows it, as in
 * «Am-F» or «C - G». Anywhere else it is a minus sign, as in «C-7» (Cm7).
 */
const SEPARATOR_HYPHEN = /-(?=[A-G%])/;
const SEPARATOR_HYPHEN_KEPT = /(-(?=[A-G%]))/;

function isSeparator(part: string) {
  return /^-*$/.test(part);
}

/**
 * The tokens of a chart line: chords, «%» and time signatures. Splits on
 * spaces, «|» and separating hyphens, but keeps minus signs inside chords.
 */
export function chordTokens(line: string): string[] {
  return line
    .split(/[\s|]+/)
    .flatMap((word) => word.split(SEPARATOR_HYPHEN))
    .filter((token) => !isSeparator(token));
}

/**
 * Replaces every token of a chart line through `replace`, keeping spaces,
 * «|» and separating hyphens exactly as they were.
 */
export function mapChordTokens(
  line: string,
  replace: (token: string) => string,
): string {
  return line.replace(/[^\s|]+/g, (word) =>
    word
      .split(SEPARATOR_HYPHEN_KEPT)
      .map((part) => (isSeparator(part) ? part : replace(part)))
      .join(""),
  );
}

/**
 * Every chord played in chart lines, with repeats: tokens as `chordTokens`
 * reads them, time signatures skipped, and «%» repeating the previous chord.
 */
export function chordsFromLines(lines: readonly string[]): string[] {
  const chords: string[] = [];
  let previous: string | undefined;
  for (const line of lines) {
    for (const token of chordTokens(line)) {
      if (isTimeSignature(token)) continue;
      const chord = token === "%" ? previous : token;
      if (!chord) continue;
      chords.push(chord);
      previous = chord;
    }
  }
  return chords;
}

/**
 * The chords of a song for capo planning. `played` follows the arrangement,
 * so a section played three times counts three times; it falls back to every
 * section once when there is no (usable) arrangement. `shown` is every chord
 * in the sections, which all need shapes because the chart shows them.
 * A section's `chords` are in reading order, % already resolved.
 */
export function songChords(
  sections: ReadonlyArray<{ id: string; chords: readonly string[] }>,
  arrangement: readonly string[] = [],
): { played: string[]; shown: string[] } {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const shown = sections.flatMap((s) => s.chords);
  const played = arrangement.flatMap((id) => [...(byId.get(id)?.chords ?? [])]);
  return { played: played.length > 0 ? played : shown, shown };
}

// ── Planning ──────────────────────────────────────────────

export type CapoPlanOptions = {
  /** Highest capo fret to consider. Default 9, at most 12. */
  maxCapo?: number;
  /**
   * Chords that are shown but not played, e.g. in a section the arrangement
   * leaves out. They get shapes but do not count in the scores.
   */
  alsoShow?: readonly string[];
};

/**
 * Scores every capo from 0 to maxCapo for the chords of a song (with
 * repeats, so a chord played often weighs more) and recommends the one with
 * the most open shapes. A small cost per fret breaks ties towards the nut.
 */
export function planCapo(
  chords: readonly string[],
  options: CapoPlanOptions = {},
): CapoPlan {
  const maxCapo = Math.max(
    0,
    Math.min(MAX_CAPO, Math.floor(options.maxCapo ?? DEFAULT_MAX_CAPO)),
  );

  const counts = new Map<string, number>();
  const unrecognized = new Set<string>();
  const add = (chord: string, weight: number) => {
    const symbol = chord.trim();
    if (!symbol) return;
    if (!parseChordSymbol(normalizeCapoChord(symbol))) {
      unrecognized.add(symbol);
      return;
    }
    counts.set(symbol, (counts.get(symbol) ?? 0) + weight);
  };
  for (const chord of chords) add(chord, 1);
  for (const chord of options.alsoShow ?? []) add(chord, 0);

  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const result: CapoOption[] = [];

  for (let capo = 0; capo <= maxCapo; capo += 1) {
    const shapes: CapoShape[] = [];
    const played: CapoShape[] = [];
    let cost = 0;
    let openWeight = 0;

    for (const [symbol, count] of counts) {
      const shape = shapeForChord(symbol, capo);
      if (!shape) {
        unrecognized.add(symbol);
        continue;
      }
      shapes.push(shape);
      if (count > 0) played.push(shape);
      cost += shape.cost * count;
      if (shape.kind !== "barre") openWeight += count;
    }

    const average = total > 0 ? cost / total : 0;
    result.push({
      capo,
      score: Math.round((average + capo * CAPO_FRET_COST) * 1000) / 1000,
      openCount: played.filter((shape) => shape.kind !== "barre").length,
      barreCount: played.filter((shape) => shape.kind === "barre").length,
      openShare: total > 0 ? Math.round((openWeight / total) * 1000) / 1000 : 1,
      shapes,
    });
  }

  const recommended = result.reduce((best, option) =>
    option.score < best.score ? option : best,
  );

  return {
    recommendedCapo: recommended.capo,
    options: result,
    unrecognized: [...unrecognized],
  };
}

/** Display form of a shape or chord name: ♭ and ♯ instead of b and #. */
export function prettyChord(symbol: string): string {
  return symbol.replace(/^([A-G])b/, "$1♭").replace(/^([A-G])#/, "$1♯").replace(
    /\/([A-G])([b#])/,
    (_, letter: string, accidental: string) =>
      `/${letter}${accidental === "b" ? "♭" : "♯"}`,
  );
}
