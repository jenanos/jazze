import {
  buildDiatonicChords,
  chartChords,
  CHORD_PROGRESSIONS,
  formatChartText,
  mapChartChords,
  parseChartText,
  transposeChart,
  type Chart,
  getAllTags,
  getChordDegree,
  getScale,
  parseKey,
  parseNoteName,
  prefersFlatsForKey,
  SCALES,
  suggestSubstitutions,
  transposeProgression,
  type ChordRichnessProfile,
  type ModeId,
} from "@repo/theory";
import {
  DEFAULT_MAX_CAPO,
  getVoicingsForChord,
  MAX_CAPO,
  planCapo,
  type CapoShape,
} from "@repo/voicings";
import { z } from "zod";

import { ApplicationError } from "../../application/errors";
import {
  buildPageInfo,
  pageInfoSchema,
  paginationInputSchema,
  resolvePageRequest,
} from "../pagination";
import { toolSuccess } from "../result";
import { defineTool, READ_ONLY_ANNOTATIONS } from "./define";
import { filterTextSchema } from "./shared";

/**
 * Music theory from the same engine the app's pages use. These tools read no
 * user data, so like get-server-info they need only a valid token.
 */

/** Written out literally; `shared.test.ts` compares them with `@repo/theory`. */
export const TONICS = [
  "C",
  "C#",
  "Db",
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

export const HARMONY_MODES = [
  "ionian",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "aeolian",
  "locrian",
  "harmonic_minor",
] as const;

export const SCALE_IDS = [
  "ionian",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "aeolian",
  "locrian",
  "harmonic_minor",
  "melodic_minor",
  "major_pentatonic",
  "minor_pentatonic",
  "blues",
  "whole_tone",
  "diminished_hw",
  "diminished_wh",
  "altered",
  "lydian_dominant",
] as const;

const tonicSchema = z.enum(TONICS);
const modeSchema = z
  .enum(HARMONY_MODES)
  .describe(
    "Church mode or harmonic minor. Major is ionian, natural minor aeolian.",
  );
const keySchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe(
    "Key as «<tonic> <mode>», e.g. «F aeolian», «Bb ionian», «Am» or «D dorian».",
  );

const READ = READ_ONLY_ANNOTATIONS;

function parseKeyOrThrow(key: string) {
  const parsed = parseKey(key);
  if (!parsed) {
    throw new ApplicationError(
      "VALIDATION_ERROR",
      "Ugyldig toneart. Bruk f.eks. «C ionian» eller «F# aeolian».",
    );
  }
  return parsed;
}

const diatonicChordSchema = z.object({
  degree: z.number().int(),
  roman: z.string(),
  symbol: z.string(),
  quality: z.string(),
  function: z.string().describe("tonic, predominant, dominant or variable."),
  toneNames: z.array(z.string()),
  intervalNames: z.array(z.string()),
});

const getDiatonicChordsTool = defineTool({
  name: "get-diatonic-chords",
  scope: null,
  title: "Get diatonic chords",
  description:
    "Returns the seven diatonic chords of a key with roman numeral, symbol, quality, harmonic function and chord tones, as on the app's chord page.",
  inputSchema: {
    tonic: tonicSchema,
    mode: modeSchema,
    sevenths: z
      .boolean()
      .optional()
      .describe("Seventh chords instead of triads."),
  },
  outputSchema: { chords: z.array(diatonicChordSchema) },
  annotations: READ,
  handler: async ({ tonic, mode, sevenths }) => {
    const chords = buildDiatonicChords(tonic, mode, sevenths ?? false).map(
      (chord) => ({
        degree: chord.degree,
        roman: chord.roman,
        symbol: chord.symbol,
        quality: chord.quality,
        function: chord.function,
        toneNames: chord.toneNames,
        intervalNames: chord.intervalNames,
      }),
    );
    return toolSuccess(
      { chords },
      chords.map((chord) => `${chord.roman} ${chord.symbol}`).join(", "),
    );
  },
});

const getScaleTool = defineTool({
  name: "get-scale",
  scope: null,
  title: "Get scale",
  description:
    "Returns the notes of a scale or mode on a tonic, with degree labels, what it is used over and which degrees to avoid.",
  inputSchema: { tonic: tonicSchema, scale: z.enum(SCALE_IDS) },
  outputSchema: {
    name: z.string(),
    family: z.string(),
    notes: z.array(z.string()),
    intervals: z.array(z.number().int()).describe("Semitones above the tonic."),
    degreeLabels: z.array(z.string()),
    useOver: z.array(z.string()),
    avoidDegrees: z.array(z.number().int()),
    notesAboutUse: z.string(),
  },
  annotations: READ,
  handler: async ({ tonic, scale }) => {
    const definition = SCALES.find((entry) => entry.id === scale);
    if (!definition) {
      throw new ApplicationError("NOT_FOUND", "Ukjent skala.");
    }
    const { noteNames } = getScale(tonic, scale as ModeId);
    return toolSuccess(
      {
        name: definition.name,
        family: definition.family,
        notes: noteNames,
        intervals: definition.intervals,
        degreeLabels: definition.degree_labels,
        useOver: definition.use_over,
        avoidDegrees: definition.avoid_degrees,
        notesAboutUse: definition.notes_about_use,
      },
      `${tonic} ${definition.name}: ${noteNames.join(" ")}`,
    );
  },
});

const barsInputSchema = z
  .array(z.string().max(1000))
  .min(1)
  .max(64)
  .describe(
    "Bars in Jazze's bar notation, one string per row, as get-song returns them, e.g. «|: F | C | Gm | B♭maj7 :|».",
  );

const timeSignatureInputSchema = z
  .string()
  .max(10)
  .optional()
  .describe("The song's time signature, when it is not 4/4.");

/** Parses bar notation; a mistake is a validation error naming the row. */
function parseBarsOrThrow(bars: string[], timeSignature?: string): Chart {
  const result = parseChartText(bars, { timeSignature });
  if (!result.ok) {
    throw new ApplicationError(
      "VALIDATION_ERROR",
      result.errors
        .map((error) => `Rad ${error.row + 1}: ${error.message}`)
        .join(" "),
    );
  }
  return result.chart;
}

const analyzeChordsTool = defineTool({
  name: "analyze-chords",
  scope: null,
  title: "Analyze chords",
  description:
    "Writes a section's bars as roman numeral degrees in a key, the same analysis the chart shows, e.g. «| ii7 | V7 | Imaj7 |». Use it to check a transcription or to talk about the harmony; degrees are not stored. A chord that cannot be analysed gives «?».",
  inputSchema: {
    key: keySchema,
    bars: barsInputSchema,
    timeSignature: timeSignatureInputSchema,
  },
  outputSchema: {
    degrees: z
      .array(z.string())
      .describe("The bars with every chord replaced by its degree."),
    unanalyzedChords: z
      .array(z.string())
      .describe(
        "Chords that gave «?». Fill those degrees in yourself, or leave the «?».",
      ),
  },
  annotations: READ,
  handler: async ({ key, bars, timeSignature }) => {
    const parsed = parseKeyOrThrow(key);
    const keyString = `${parsed.tonic} ${parsed.mode}`;
    const chart = parseBarsOrThrow(bars, timeSignature);
    const unanalyzed = new Set<string>();

    const degreeChart = mapChartChords(chart, (symbol) => {
      const degree = getChordDegree(symbol, keyString);
      if (!degree) unanalyzed.add(symbol);
      return degree ?? "?";
    });
    const degrees = formatChartText(degreeChart, { timeSignature });

    return toolSuccess(
      { degrees, unanalyzedChords: [...unanalyzed] },
      degrees.join("\n"),
    );
  },
});

const transposeChordsTool = defineTool({
  name: "transpose-chords",
  scope: null,
  title: "Transpose chords",
  description:
    "Transposes a section's bars from one key to another, keeping bars, repeats, time signatures and text. Send each section's bars and store the result with update-song-section, then set the new key with update-song.",
  inputSchema: {
    fromKey: keySchema,
    toKey: keySchema,
    bars: barsInputSchema,
    timeSignature: timeSignatureInputSchema,
  },
  outputSchema: {
    toKey: z.string(),
    semitones: z.number().int(),
    bars: z.array(z.string()),
  },
  annotations: READ,
  handler: async ({ fromKey, toKey, bars, timeSignature }) => {
    const from = parseKeyOrThrow(fromKey);
    const to = parseKeyOrThrow(toKey);
    const semitones =
      (parseNoteName(to.tonic) - parseNoteName(from.tonic) + 12) % 12;
    const useFlats = prefersFlatsForKey(to.tonic, to.mode);
    const transposed = formatChartText(
      transposeChart(parseBarsOrThrow(bars, timeSignature), semitones, useFlats),
      { timeSignature },
    );
    return toolSuccess(
      { toKey: `${to.tonic} ${to.mode}`, semitones, bars: transposed },
      transposed.join("\n"),
    );
  },
});

const findProgressionsTool = defineTool({
  name: "find-progressions",
  scope: null,
  title: "Find progressions",
  description:
    "Searches Jazze's curated chord progressions (modal, blues, jazz, pop), most common first. With tonic, each progression is also spelled out as chords in that key.",
  inputSchema: {
    mode: modeSchema.optional(),
    tag: filterTextSchema
      .optional()
      .describe("One of availableTags, e.g. jazz or blues."),
    query: filterTextSchema
      .optional()
      .describe("Case-insensitive text matched against name and description."),
    type: z.enum(["triad", "seventh"]).optional(),
    tonic: tonicSchema.optional(),
    ...paginationInputSchema,
  },
  outputSchema: {
    progressions: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        mode: z.string(),
        type: z.string(),
        roman: z.array(z.string()),
        chords: z.array(z.string()).nullable(),
        tags: z.array(z.string()),
        description: z.string().nullable(),
        usageExamples: z.string().nullable(),
      }),
    ),
    availableTags: z.array(z.string()),
    pageInfo: pageInfoSchema,
  },
  annotations: READ,
  handler: async (args) => {
    const query = args.query?.toLowerCase();
    const matches = CHORD_PROGRESSIONS.filter(
      (progression) =>
        (!args.mode || progression.mode === args.mode) &&
        (!args.type || progression.type === args.type) &&
        (!args.tag || progression.tags.includes(args.tag)) &&
        (!query ||
          progression.name.toLowerCase().includes(query) ||
          (progression.description ?? "").toLowerCase().includes(query)),
    ).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));

    const page = resolvePageRequest(args);
    const slice = matches.slice(page.offset, page.offset + page.limit);

    return toolSuccess(
      {
        progressions: slice.map((progression) => ({
          id: progression.id,
          name: progression.name,
          mode: progression.mode,
          type: progression.type,
          roman: progression.roman,
          chords: args.tonic
            ? transposeProgression(progression, args.tonic).chords
            : null,
          tags: progression.tags,
          description: progression.description ?? null,
          usageExamples: progression.usageExamples ?? null,
        })),
        availableTags: getAllTags(),
        pageInfo: buildPageInfo(page, slice.length, matches.length),
      },
      `Fant ${matches.length} progresjoner; viser ${slice.length}.`,
    );
  },
});

const suggestSubstitutionsTool = defineTool({
  name: "suggest-substitutions",
  scope: null,
  title: "Suggest substitutions",
  description:
    "Suggests chord substitutions for one diatonic chord in a key (basic, spice and approach chords), ranked as on the app's substitution panel.",
  inputSchema: {
    tonic: tonicSchema,
    mode: modeSchema,
    degree: z
      .number()
      .int()
      .min(1)
      .max(7)
      .describe("Scale degree of the chord to replace."),
    nextDegree: z
      .number()
      .int()
      .min(1)
      .max(7)
      .optional()
      .describe("Degree of the chord that follows, for approach chords."),
    profile: z
      .enum(["triad", "seventh", "jazz"])
      .optional()
      .describe("How rich the suggested chords are. Default seventh."),
    limit: z.number().int().min(1).max(30).optional().describe("Default 12."),
  },
  outputSchema: {
    chord: z.object({ roman: z.string(), symbol: z.string() }),
    suggestions: z.array(
      z.object({
        symbol: z.string(),
        roman: z.string().nullable(),
        category: z.enum(["basic", "spice", "approach"]),
        reason: z.string(),
        tags: z.array(z.string()),
        sharedTones: z.number().int(),
        score: z.number(),
      }),
    ),
  },
  annotations: READ,
  handler: async ({ tonic, mode, degree, nextDegree, profile, limit }) => {
    const richness: ChordRichnessProfile = profile ?? "seventh";
    const allChords = buildDiatonicChords(tonic, mode, richness !== "triad");
    const chord = allChords[degree - 1];
    if (!chord) {
      throw new ApplicationError("VALIDATION_ERROR", "Ugyldig trinn.");
    }

    const suggestions = suggestSubstitutions({
      tonic,
      mode,
      chord,
      allChords,
      nextChord: nextDegree ? allChords[nextDegree - 1] : undefined,
      includeSpice: true,
      includeApproach: nextDegree !== undefined,
      profile: richness,
    })
      .slice(0, limit ?? 12)
      .map((suggestion) => ({
        symbol: suggestion.symbol,
        roman: suggestion.roman ?? null,
        category: suggestion.category,
        reason: suggestion.reason,
        tags: suggestion.tags,
        sharedTones: suggestion.sharedTones,
        score: Math.round(suggestion.score * 100) / 100,
      }));

    return toolSuccess(
      { chord: { roman: chord.roman, symbol: chord.symbol }, suggestions },
      `${chord.symbol}: ${suggestions.map((entry) => entry.symbol).join(", ")}`,
    );
  },
});

const getChordVoicingsTool = defineTool({
  name: "get-chord-voicings",
  scope: null,
  title: "Get chord voicings",
  description:
    "Returns guitar voicings for a chord symbol from Jazze's small curated set. frets lists low E to high E; x is a muted string. An empty list means the chord is not in the set.",
  inputSchema: { chord: z.string().trim().min(1).max(20) },
  outputSchema: {
    voicings: z.array(
      z.object({
        name: z.string(),
        frets: z.array(z.union([z.number().int(), z.literal("x")])),
      }),
    ),
  },
  annotations: READ,
  handler: async ({ chord }) => {
    const voicings = getVoicingsForChord(chord);
    return toolSuccess(
      { voicings },
      voicings.length === 0
        ? `Ingen lagrede grep for ${chord}.`
        : voicings
            .map((voicing) => `${voicing.name}: ${voicing.frets.join(" ")}`)
            .join("; "),
    );
  },
});

const fretSchema = z.union([z.number().int(), z.literal("x")]);

const capoShapeSchema = z.object({
  original: z.string().describe("The chord as written in the chart."),
  transposed: z
    .string()
    .describe("The chord moved down by the capo, e.g. Fm9 → Em9 at capo 1."),
  shape: z
    .string()
    .describe("The grip to play, e.g. Em7. Can be simpler than transposed."),
  name: z.string().describe("Short description, e.g. «Åpen Em» or «Barré 2. bånd»."),
  frets: z
    .array(fretSchema)
    .describe("Low E to high E, relative to the capo; x is a muted string."),
  kind: z
    .enum(["open", "partial", "barre"])
    .describe("open: no barre; partial: small partial barre (e.g. small F); barre: barre or movable shape."),
  simplified: z
    .boolean()
    .describe("The shape leaves out extensions of the chord (e.g. Em9 played as Em7)."),
  droppedBass: z
    .string()
    .nullable()
    .describe("Slash bass the shape does not play, in shape terms."),
});

function serializeCapoShape(shape: CapoShape) {
  return {
    original: shape.original,
    transposed: shape.transposed,
    shape: shape.shape,
    name: shape.name,
    frets: shape.frets,
    kind: shape.kind,
    simplified: shape.simplified,
    droppedBass: shape.droppedBass,
  };
}

const suggestCapoTool = defineTool({
  name: "suggest-capo",
  scope: null,
  title: "Suggest capo",
  description:
    "For a guitarist who prefers open chords: finds the capo fret where a song's chords can be played with the most open shapes (no barre), and which shape each chord becomes there, e.g. Fm with capo 1 is played as Em. Give the chords exactly as written in the sheet music. Every capo from 0 to maxCapo is scored; options lists the best first. Frets are relative to the capo, so they are the grips the user knows without one. Use the same bars you store in a song, then save the chosen fret as the song's capo.",
  inputSchema: {
    bars: z
      .array(z.string().max(1000))
      .min(1)
      .max(300)
      .describe(
        "Bars in Jazze's bar notation, e.g. «| Fm | B♭m | E♭ | A♭ |». C-7 for Cm7 is understood. Send the rows in play order, repeating sections as the arrangement does, so chords played often weigh more.",
      ),
    timeSignature: timeSignatureInputSchema,
    maxCapo: z
      .number()
      .int()
      .min(0)
      .max(MAX_CAPO)
      .optional()
      .describe(`Highest capo fret to consider. Default ${DEFAULT_MAX_CAPO}.`),
    capo: z
      .number()
      .int()
      .min(0)
      .max(MAX_CAPO)
      .optional()
      .describe(
        "Show the shapes for this capo fret instead of the recommended one, e.g. the one the user already has.",
      ),
  },
  outputSchema: {
    recommendedCapo: z.number().int(),
    capo: z.number().int().describe("The fret shapes and shapeLines are for."),
    shapes: z
      .array(capoShapeSchema)
      .describe("One per distinct chord, in order of first appearance."),
    shapeBars: z
      .array(z.string())
      .describe("The bars with every chord replaced by its shape at capo."),
    options: z
      .array(
        z.object({
          capo: z.number().int(),
          score: z
            .number()
            .describe("Average difficulty per chord played; lower is better."),
          openCount: z.number().int(),
          barreCount: z.number().int(),
          openShare: z
            .number()
            .describe("Share of chords played (with repeats) without a full barre, 0–1."),
          barreChords: z
            .array(z.string())
            .describe("Chords (as written) that need a barre at this capo."),
        }),
      )
      .describe("Every capo considered, best first."),
    unrecognized: z
      .array(z.string())
      .describe("Chords Jazze cannot read. Check them."),
  },
  annotations: READ,
  handler: async ({ bars, timeSignature, maxCapo, capo }) => {
    const chart = parseBarsOrThrow(bars, timeSignature);
    const plan = planCapo(chartChords(chart), {
      maxCapo: Math.max(maxCapo ?? DEFAULT_MAX_CAPO, capo ?? 0),
    });
    const chosenCapo = capo ?? plan.recommendedCapo;
    const chosen = plan.options[chosenCapo];
    if (!chosen) {
      throw new ApplicationError("VALIDATION_ERROR", "Ugyldig capo.");
    }
    const byOriginal = new Map(
      chosen.shapes.map((shape) => [shape.original, shape.shape]),
    );
    const shapeBars = formatChartText(
      mapChartChords(chart, (symbol) => byOriginal.get(symbol) ?? symbol),
      { timeSignature },
    );

    const options = [...plan.options]
      .sort((a, b) => a.score - b.score || a.capo - b.capo)
      .map((option) => ({
        capo: option.capo,
        score: option.score,
        openCount: option.openCount,
        barreCount: option.barreCount,
        openShare: option.openShare,
        barreChords: option.shapes
          .filter((shape) => shape.kind === "barre")
          .map((shape) => shape.original),
      }));

    const pairs = chosen.shapes
      .map((shape) => `${shape.original}→${shape.shape}`)
      .join(", ");
    return toolSuccess(
      {
        recommendedCapo: plan.recommendedCapo,
        capo: chosenCapo,
        shapes: chosen.shapes.map(serializeCapoShape),
        shapeBars,
        options,
        unrecognized: plan.unrecognized,
      },
      `Capo ${chosenCapo}${chosenCapo === plan.recommendedCapo ? " (anbefalt)" : `; anbefalt er capo ${plan.recommendedCapo}`}: ${pairs}. ${chosen.openCount} av ${chosen.shapes.length} akkorder uten barré.`,
    );
  },
});

export const theoryTools = [
  getDiatonicChordsTool,
  getScaleTool,
  analyzeChordsTool,
  transposeChordsTool,
  findProgressionsTool,
  suggestSubstitutionsTool,
  getChordVoicingsTool,
  suggestCapoTool,
];
