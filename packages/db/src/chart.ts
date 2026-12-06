import {
  CHART_FORMAT_VERSION,
  chartFromLegacyLines,
  isTimeSignature,
  type Chart,
} from "@repo/theory";
import { z } from "zod";

/**
 * Stored song content that is JSON in the database: a section's bars
 * (`sections.chart`) and a song's arrangement (`songs.arrangement`).
 * See docs/decisions/0003-takter-i-seksjoner.md.
 */

export const MAX_BARS_PER_ROW = 32;
export const MAX_ROWS_PER_SECTION = 64;
export const MAX_CHORDS_PER_BAR = 16;
const MAX_SYMBOL_LENGTH = 40;
const MAX_BAR_TEXT_LENGTH = 200;

const chartChordSchema = z.object({
  symbol: z.string().trim().min(1).max(MAX_SYMBOL_LENGTH),
  beat: z.number().min(1).max(32),
});

const chartBarSchema = z.object({
  chords: z.array(chartChordSchema).max(MAX_CHORDS_PER_BAR),
  time: z
    .string()
    .refine(isTimeSignature, "Ugyldig taktart.")
    .optional(),
  repeatStart: z.boolean().optional(),
  repeatEnd: z.boolean().optional(),
  repeatTimes: z.number().int().min(2).max(16).optional(),
  ending: z.number().int().min(1).max(9).optional(),
  simile: z.boolean().optional(),
  text: z.string().trim().min(1).max(MAX_BAR_TEXT_LENGTH).optional(),
});

/** Validates a Chart sent by a client; unknown keys are dropped. */
export const chartSchema = z.object({
  version: z.literal(CHART_FORMAT_VERSION),
  rows: z
    .array(z.array(chartBarSchema).min(1).max(MAX_BARS_PER_ROW))
    .max(MAX_ROWS_PER_SECTION),
});

/** The section's bars: the stored chart, or the legacy chord lines converted. */
export function readSectionChart(row: {
  chart?: unknown;
  chordLines?: string[] | null;
}): Chart {
  if (row.chart !== null && row.chart !== undefined) {
    const parsed = chartSchema.safeParse(row.chart);
    if (parsed.success) return parsed.data as Chart;
  }
  return chartFromLegacyLines(row.chordLines ?? []);
}

// ─── Arrangement ─────────────────────────────────────────────────

export type ArrangementEntry = {
  /** Section id within the song. */
  section: string;
  /** Applies to this play of the section only, e.g. "2. runde kick og gitar". */
  note?: string;
};

export const MAX_ARRANGEMENT_NOTE_LENGTH = 200;

export const arrangementEntrySchema = z.object({
  section: z.string().trim().min(1).max(200),
  note: z
    .string()
    .trim()
    .max(MAX_ARRANGEMENT_NOTE_LENGTH)
    .optional()
    .nullable()
    .transform((note) => note || undefined),
});

/** Accepts entries, or bare section ids as clients sent before notes. */
export const arrangementInputSchema = z.array(
  z.union([
    z
      .string()
      .trim()
      .min(1)
      .transform((section) => ({ section }) as ArrangementEntry),
    arrangementEntrySchema,
  ]),
);

/** Reads `songs.arrangement` (JSON). Bad entries are skipped, never thrown on. */
export function readArrangement(value: unknown): ArrangementEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: ArrangementEntry[] = [];
  for (const item of value) {
    if (typeof item === "string" && item) {
      entries.push({ section: item });
    } else if (
      item &&
      typeof item === "object" &&
      typeof (item as { section?: unknown }).section === "string"
    ) {
      const { section, note } = item as { section: string; note?: unknown };
      entries.push(
        typeof note === "string" && note ? { section, note } : { section },
      );
    }
  }
  return entries;
}
