import { parseChordSymbol } from "./chord_richness";
import { transposeChord } from "./transpose";
import type { ModeId } from "./types";
import { parseKey, parseNoteName, prefersFlatsForKey } from "./utils";

/**
 * Bars in a section of a chord chart (ADR 0003).
 *
 * `Chart` is what is stored (`sections.chart`, JSON). The text notation
 * (`parseChartText` / `formatChartText`) is how people and assistants write
 * it; it round-trips. Chord symbols are kept as written on the sheet: what a
 * chord means (root, quality, degree) is worked out when it is used, so a
 * better chord parser later needs no data migration.
 */

export const CHART_FORMAT_VERSION = 1;

/** "No chord" (N.C. on the sheet). */
export const NO_CHORD = "N.C.";

export interface ChartChord {
  /** The chord as written, e.g. "B♭maj7", "C/E", or "N.C.". */
  symbol: string;
  /** 1-based beat of the bar the chord starts on. It lasts until the next chord or the end of the bar. */
  beat: number;
}

export interface ChartBar {
  /** In beat order. Empty only when the bar has nothing but text (e.g. a fermata or a cue). */
  chords: ChartChord[];
  /** Time signature from this bar on, e.g. "3/4", written only where it changes. */
  time?: string;
  /** A repeat starts at this bar (|:). */
  repeatStart?: boolean;
  /** A repeat ends after this bar (:|). */
  repeatEnd?: boolean;
  /** How many times the repeated bars are played in all, when it is not 2. */
  repeatTimes?: number;
  /** A 1st/2nd/... ending (volta) starts at this bar. */
  ending?: number;
  /** Written as % on the sheet: the chords are those of the bar before. */
  simile?: boolean;
  /** Text over the bar, e.g. "belgspel-melodi", "hits på 1& 2&", "rit.". */
  text?: string;
}

export interface Chart {
  version: typeof CHART_FORMAT_VERSION;
  /** Rows of bars, laid out as on the sheet. */
  rows: ChartBar[][];
}

export const DEFAULT_TIME_SIGNATURE = "4/4";

export function emptyChart(): Chart {
  return { version: CHART_FORMAT_VERSION, rows: [] };
}

const TIME_SIGNATURE = /^(\d{1,2})\/(1|2|4|8|16)$/;

export function isTimeSignature(token: string): boolean {
  const match = TIME_SIGNATURE.exec(token);
  return Boolean(match && Number(match[1]) > 0);
}

/** Beats in a bar of the given time signature (the numerator: 6/8 has 6). */
export function beatsInBar(time: string): number {
  const match = TIME_SIGNATURE.exec(time);
  const beats = match ? Number(match[1]) : NaN;
  return Number.isFinite(beats) && beats > 0 ? beats : 4;
}

export function isNoChord(symbol: string): boolean {
  return /^(n\.?c\.?)$/i.test(symbol.trim());
}

// ─── Text notation ───────────────────────────────────────────────

export interface ChartParseError {
  /** 0-based row (line) the error is on. */
  row: number;
  message: string;
}

export type ChartParseResult =
  | { ok: true; chart: Chart }
  | { ok: false; errors: ChartParseError[] };

export interface ChartParseOptions {
  /** The song's time signature; a section starts in it. Default 4/4. */
  timeSignature?: string;
}

type Token =
  | { kind: "bar"; repeatStart: boolean; repeatEnd: boolean }
  | { kind: "text"; value: string }
  | { kind: "word"; value: string };

function tokenizeRow(line: string): Token[] | string {
  const tokens: Token[] = [];
  let index = 0;

  while (index < line.length) {
    const char = line[index]!;

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (char === '"') {
      const end = line.indexOf('"', index + 1);
      if (end === -1) return "Tekst mangler avsluttende anførselstegn (\").";
      const value = line.slice(index + 1, end).trim();
      if (value) tokens.push({ kind: "text", value });
      index = end + 1;
      continue;
    }

    if (char === ":" && line[index + 1] === "|") {
      const repeatStart = line[index + 2] === ":";
      tokens.push({ kind: "bar", repeatStart, repeatEnd: true });
      index += repeatStart ? 3 : 2;
      continue;
    }

    if (char === "|") {
      let next = index + 1;
      // "||" is a double bar line: one bar line here.
      while (line[next] === "|") next += 1;
      const repeatStart = line[next] === ":";
      tokens.push({ kind: "bar", repeatStart, repeatEnd: false });
      index = repeatStart ? next + 1 : next;
      continue;
    }

    let end = index;
    while (
      end < line.length &&
      !/\s/.test(line[end]!) &&
      line[end] !== "|" &&
      line[end] !== '"' &&
      !(line[end] === ":" && line[end + 1] === "|")
    ) {
      end += 1;
    }
    tokens.push({ kind: "word", value: line.slice(index, end) });
    index = end;
  }

  return tokens;
}

type BarDraft = {
  words: string[];
  texts: string[];
  repeatStart: boolean;
  repeatEnd: boolean;
  repeatTimes?: number;
};

function emptyDraft(repeatStart = false): BarDraft {
  return { words: [], texts: [], repeatStart, repeatEnd: false };
}

function isDraftEmpty(draft: BarDraft) {
  return draft.words.length === 0 && draft.texts.length === 0;
}

/** Splits one row into bar drafts, attaching repeat signs and counts. */
function splitBars(tokens: Token[]): BarDraft[] | string {
  const bars: BarDraft[] = [];
  let current = emptyDraft();
  let lastClosed: BarDraft | undefined;

  for (const token of tokens) {
    if (token.kind === "bar") {
      if (!isDraftEmpty(current)) {
        current.repeatEnd = token.repeatEnd;
        bars.push(current);
        lastClosed = current;
        current = emptyDraft(token.repeatStart);
      } else {
        if (token.repeatEnd) {
          // ":|" right after a "|": the repeat ends after the bar before.
          if (!lastClosed) return "En reprise (:|) må stå etter en takt.";
          lastClosed.repeatEnd = true;
        }
        // "|: |" keeps the repeat start for the next bar.
        current = emptyDraft(current.repeatStart || token.repeatStart);
      }
      continue;
    }

    if (token.kind === "word" && /^x\d+$/i.test(token.value)) {
      const times = Number(token.value.slice(1));
      if (!lastClosed?.repeatEnd || !isDraftEmpty(current)) {
        return `«${token.value}» må stå rett etter en reprise (:|).`;
      }
      if (times < 2 || times > 16) {
        return `Antall ganger i «${token.value}» må være fra 2 til 16.`;
      }
      lastClosed.repeatTimes = times;
      continue;
    }

    if (token.kind === "text") current.texts.push(token.value);
    else current.words.push(token.value);
  }

  if (!isDraftEmpty(current)) bars.push(current);
  else if (current.repeatStart) return "En reprise (|:) må følges av en takt.";

  return bars;
}

function buildBar(
  draft: BarDraft,
  previous: ChartBar | undefined,
  currentTime: string,
): { bar: ChartBar; time: string } | string {
  const bar: ChartBar = { chords: [] };
  let time = currentTime;
  const slots: string[] = [];

  for (const word of draft.words) {
    if (/^\d+\.$/.test(word)) {
      if (bar.ending !== undefined || slots.length > 0) {
        return `Volta «${word}» må stå først i takten.`;
      }
      const ending = Number(word.slice(0, -1));
      if (ending < 1 || ending > 9) return `Ugyldig volta «${word}».`;
      bar.ending = ending;
    } else if (/^\d+\/\d+$/.test(word)) {
      if (!isTimeSignature(word)) return `Ugyldig taktart «${word}».`;
      if (slots.length > 0) {
        return `Taktarten «${word}» må stå før akkordene i takten.`;
      }
      bar.time = word;
      time = word;
    } else if (word === "-" || word === "–") {
      return "Skill takter med | (bindestrek brukes ikke i takter).";
    } else {
      slots.push(word);
    }
  }

  if (draft.texts.length > 0) bar.text = draft.texts.join(" ");
  if (draft.repeatStart) bar.repeatStart = true;
  if (draft.repeatEnd) bar.repeatEnd = true;
  if (draft.repeatTimes !== undefined) bar.repeatTimes = draft.repeatTimes;

  if (slots.length === 1 && slots[0] === "%") {
    if (!previous || previous.chords.length === 0) {
      return "% (gjenta forrige takt) må komme etter en takt med akkorder.";
    }
    bar.chords = previous.chords.map((chord) => ({ ...chord }));
    bar.simile = true;
    return { bar, time };
  }
  if (slots.includes("%")) {
    return "% (gjenta forrige takt) må stå alene i takten.";
  }

  const beats = beatsInBar(time);
  const chordCount = slots.filter((slot) => slot !== ".").length;

  if (slots.includes(".")) {
    if (slots.length !== beats) {
      return `Med . må takten ha ett tegn per slag: ${beats} i ${time}, fant ${slots.length}.`;
    }
    slots.forEach((slot, index) => {
      if (slot !== ".") bar.chords.push(chordAt(slot, index + 1));
    });
  } else if (chordCount > 0) {
    if (beats % chordCount !== 0) {
      return `${chordCount} akkorder kan ikke deles likt på ${beats} slag. Bruk . for slagene, f.eks. «C . . G».`;
    }
    const step = beats / chordCount;
    slots.forEach((slot, index) => bar.chords.push(chordAt(slot, 1 + index * step)));
  } else if (!bar.text) {
    return "Tom takt. Skriv en akkord, % for å gjenta forrige takt, eller tekst i anførselstegn.";
  }

  return { bar, time };
}

function chordAt(symbol: string, beat: number): ChartChord {
  return { symbol: isNoChord(symbol) ? NO_CHORD : symbol, beat };
}

/**
 * Parses the text notation, one string per row:
 *
 * ```
 * |: F | C | Gm | B♭maj7 :| x3
 * | "breakdown riff" F | C . . G | 1. B♭ C D C/E :| 2. 3/4 F C F | 4/4 F |
 * ```
 *
 * `|` separates bars, `|:` and `:|` are repeats (`x3` after `:|` for three
 * times), `1.` starts a volta, `3/4` changes the time signature, `%` repeats
 * the bar before, `N.C.` is no chord, `"…"` is text over the bar. Chords in a
 * bar share it evenly; with `.` every token is one beat.
 */
export function parseChartText(
  lines: string | string[],
  options: ChartParseOptions = {},
): ChartParseResult {
  const rowsText = (Array.isArray(lines) ? lines : lines.split("\n")).flatMap(
    (line) => line.split("\n"),
  );
  const errors: ChartParseError[] = [];
  const rows: ChartBar[][] = [];
  let time = options.timeSignature && isTimeSignature(options.timeSignature)
    ? options.timeSignature
    : DEFAULT_TIME_SIGNATURE;
  let previous: ChartBar | undefined;

  rowsText.forEach((line, rowIndex) => {
    if (!line.trim()) return;

    const tokens = tokenizeRow(line);
    if (typeof tokens === "string") {
      errors.push({ row: rowIndex, message: tokens });
      return;
    }
    const drafts = splitBars(tokens);
    if (typeof drafts === "string") {
      errors.push({ row: rowIndex, message: drafts });
      return;
    }

    const row: ChartBar[] = [];
    for (const draft of drafts) {
      const built = buildBar(draft, previous, time);
      if (typeof built === "string") {
        errors.push({ row: rowIndex, message: built });
        return;
      }
      row.push(built.bar);
      previous = built.bar;
      time = built.time;
    }
    if (row.length > 0) rows.push(row);
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, chart: { version: CHART_FORMAT_VERSION, rows } };
}

function formatSlots(bar: ChartBar, time: string): string[] {
  if (bar.chords.length === 0) return [];
  const beats = beatsInBar(time);
  const count = bar.chords.length;
  const even =
    beats % count === 0 &&
    bar.chords.every((chord, index) => chord.beat === 1 + index * (beats / count));
  if (even) return bar.chords.map((chord) => chord.symbol);

  const slots: string[] = Array.from({ length: beats }, () => ".");
  for (const chord of bar.chords) {
    const index = Math.round(chord.beat) - 1;
    if (index >= 0 && index < beats) slots[index] = chord.symbol;
  }
  return slots;
}

function quoteText(text: string) {
  return `"${text.replace(/"/g, "'")}"`;
}

/** Writes a chart in the text notation, one string per row. Inverse of `parseChartText`. */
export function formatChartText(
  chart: Chart,
  options: ChartParseOptions = {},
): string[] {
  let time = options.timeSignature && isTimeSignature(options.timeSignature)
    ? options.timeSignature
    : DEFAULT_TIME_SIGNATURE;

  return chart.rows.map((row) => {
    let line = "";
    row.forEach((bar, index) => {
      const before = row[index - 1];
      if (index === 0) line += bar.repeatStart ? "|:" : "|";
      else if (bar.repeatStart && before?.repeatEnd) line += ":|:";
      else if (bar.repeatStart) line += "|:";
      else if (before?.repeatEnd) line += ":|";
      else line += "|";

      if (index > 0 && before?.repeatTimes) line += ` x${before.repeatTimes}`;

      if (bar.time) time = bar.time;
      const parts: string[] = [];
      if (bar.ending !== undefined) parts.push(`${bar.ending}.`);
      if (bar.time) parts.push(bar.time);
      if (bar.text) parts.push(quoteText(bar.text));
      if (bar.simile) parts.push("%");
      else parts.push(...formatSlots(bar, time));
      line += ` ${parts.join(" ")} `;
    });
    const last = row[row.length - 1];
    line += last?.repeatEnd ? ":|" : "|";
    if (last?.repeatTimes) line += ` x${last.repeatTimes}`;
    return line;
  });
}

// ─── Working with charts ─────────────────────────────────────────

export interface ChartChordPosition {
  row: number;
  bar: number;
  chord: number;
  symbol: string;
  beat: number;
}

/** Every chord in reading order, with where it is; simile bars included, N.C. left out. */
export function chartChordPositions(chart: Chart): ChartChordPosition[] {
  const positions: ChartChordPosition[] = [];
  chart.rows.forEach((row, rowIndex) =>
    row.forEach((bar, barIndex) =>
      bar.chords.forEach((chord, chordIndex) => {
        if (chord.symbol === NO_CHORD) return;
        positions.push({
          row: rowIndex,
          bar: barIndex,
          chord: chordIndex,
          symbol: chord.symbol,
          beat: chord.beat,
        });
      }),
    ),
  );
  return positions;
}

/** The chord symbols in reading order (N.C. left out). */
export function chartChords(chart: Chart): string[] {
  return chartChordPositions(chart).map((position) => position.symbol);
}

export function chartBarCount(chart: Chart): number {
  return chart.rows.reduce((sum, row) => sum + row.length, 0);
}

/** Chord symbols Jazze cannot read, so cannot transpose or analyse. */
export function unrecognizedChords(chart: Chart): string[] {
  const unknown = new Set<string>();
  for (const symbol of chartChords(chart)) {
    if (!parseChordSymbol(symbol)) unknown.add(symbol);
  }
  return [...unknown];
}

/** Applies `map` to every chord symbol (not to N.C.), keeping the structure. */
export function mapChartChords(
  chart: Chart,
  map: (symbol: string) => string,
): Chart {
  return {
    ...chart,
    rows: chart.rows.map((row) =>
      row.map((bar) => ({
        ...bar,
        chords: bar.chords.map((chord) => ({
          ...chord,
          symbol: chord.symbol === NO_CHORD ? chord.symbol : map(chord.symbol),
        })),
      })),
    ),
  };
}

export function transposeChart(
  chart: Chart,
  semitones: number,
  useFlats: boolean,
): Chart {
  return mapChartChords(chart, (symbol) =>
    transposeChord(symbol, semitones, useFlats),
  );
}

/**
 * Transposes every section's chart when a song moves from `oldKey` to the new
 * tonic and mode. Returns the sections unchanged (same array) when the old key
 * cannot be read or the tonic stays.
 */
export function transposeSongSections<T extends { chart: Chart }>(
  sections: T[],
  oldKey: string,
  newTonic: string,
  newMode: ModeId,
): T[] {
  const parsedOld = parseKey(oldKey);
  if (!parsedOld) return sections;

  const semitones =
    (((parseNoteName(newTonic) - parseNoteName(parsedOld.tonic)) % 12) + 12) %
    12;
  if (semitones === 0) return sections;

  const useFlats = prefersFlatsForKey(newTonic, newMode);
  return sections.map((section) => ({
    ...section,
    chart: transposeChart(section.chart, semitones, useFlats),
  }));
}

/**
 * Replaces one chord. In a simile (%) bar the bar stops being a simile, since
 * its chords now differ from the bar before. Simile bars right after the
 * changed bar repeat it, so they get the new chords too: otherwise the stored
 * chords and the % in the notation would disagree.
 */
export function replaceChartChord(
  chart: Chart,
  at: { row: number; bar: number; chord: number },
  symbol: string,
): Chart {
  const target = chart.rows[at.row]?.[at.bar];
  if (!target?.chords[at.chord]) return chart;

  const changed: ChartBar = {
    ...target,
    chords: target.chords.map((chord, chordIndex) =>
      chordIndex === at.chord ? { ...chord, symbol } : chord,
    ),
  };
  delete changed.simile;

  let following = true;
  return {
    ...chart,
    rows: chart.rows.map((row, rowIndex) =>
      row.map((bar, barIndex) => {
        if (rowIndex < at.row || (rowIndex === at.row && barIndex < at.bar)) {
          return bar;
        }
        if (rowIndex === at.row && barIndex === at.bar) return changed;
        if (!following || !bar.simile) {
          following = false;
          return bar;
        }
        return { ...bar, chords: changed.chords.map((chord) => ({ ...chord })) };
      }),
    ),
  };
}

export type ChartMeterProblem = {
  /** 0-based row and bar. */
  row: number;
  bar: number;
  message: string;
};

/**
 * Chords that do not fit their bar's meter: on a beat the bar does not have,
 * or not after the chord before. The notation cannot write such a bar, so it
 * would silently drop the chord; changing a song's time signature must be
 * refused instead.
 */
export function chartMeterProblems(
  chart: Chart,
  options: ChartParseOptions = {},
): ChartMeterProblem[] {
  const problems: ChartMeterProblem[] = [];
  let time = options.timeSignature ?? DEFAULT_TIME_SIGNATURE;
  chart.rows.forEach((row, rowIndex) =>
    row.forEach((bar, barIndex) => {
      if (bar.time) time = bar.time;
      const beats = beatsInBar(time);
      let previous = 0;
      for (const chord of bar.chords) {
        const where = `rad ${rowIndex + 1}, takt ${barIndex + 1}`;
        if (!Number.isInteger(chord.beat) || chord.beat < 1 || chord.beat > beats) {
          problems.push({
            row: rowIndex,
            bar: barIndex,
            message: `${where}: ${chord.symbol} står på slag ${chord.beat}, men ${time} har ${beats} slag`,
          });
        } else if (chord.beat <= previous) {
          problems.push({
            row: rowIndex,
            bar: barIndex,
            message: `${where}: ${chord.symbol} står ikke etter akkorden før`,
          });
        }
        previous = Math.max(previous, chord.beat);
      }
    }),
  );
  return problems;
}

/**
 * Converts the chord lines Jazze stored before bars (ADR 0003): every chord
 * was one bar, separated by " - ", with inline time signatures and % for a
 * repeated bar.
 */
export function chartFromLegacyLines(lines: string[]): Chart {
  const rows: ChartBar[][] = [];
  let previous: ChartBar | undefined;

  for (const line of lines) {
    // The old editor split chords on whitespace, | and -.
    const tokens = line.split(/[\s|-]+/).filter(Boolean);
    const row: ChartBar[] = [];
    let pendingTime: string | undefined;

    for (const token of tokens) {
      if (isTimeSignature(token)) {
        pendingTime = token;
        continue;
      }
      let bar: ChartBar;
      if (token === "%" && previous) {
        bar = { chords: previous.chords.map((chord) => ({ ...chord })), simile: true };
      } else if (token === "%") {
        continue;
      } else {
        bar = { chords: [{ symbol: isNoChord(token) ? NO_CHORD : token, beat: 1 }] };
      }
      if (pendingTime) {
        bar.time = pendingTime;
        pendingTime = undefined;
      }
      row.push(bar);
      previous = bar;
    }
    if (row.length > 0) rows.push(row);
  }

  return { version: CHART_FORMAT_VERSION, rows };
}
