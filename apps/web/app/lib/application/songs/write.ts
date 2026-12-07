import { randomUUID } from "node:crypto";

import {
  arrangementEntrySchema,
  chartSchema,
  prisma,
  readArrangement,
  readSectionChart,
  type ArrangementEntry,
  type Prisma,
} from "@repo/db";
import {
  chartFromLegacyLines,
  chartMeterProblems,
  DEFAULT_TIME_SIGNATURE,
  isTimeSignature,
  parseChartText,
  type Chart,
} from "@repo/theory";

import {
  canEdit,
  canManage,
  isVisibility,
  ownerWhere,
  resolveVisibility,
  visibleWhere,
  type Visibility,
} from "../access";
import type { ApplicationContext } from "../context";
import { deleteUnreferencedBlobs } from "../files/service";
import { ApplicationError } from "../errors";
import {
  assertNotStale,
  boundedList,
  guardedWrite,
  MAX_ARRANGEMENT_LENGTH,
  MAX_LINE_LENGTH,
  MAX_LINES_PER_SECTION,
  MAX_SECTIONS_PER_SONG,
  MAX_SHORT_TEXT_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  optionalText,
  parseExpectedUpdatedAt,
  requiredText,
  validationError,
} from "../mutations";
import { toClientSectionId, toStoredSectionId } from "./read";

/**
 * Write services for songs, used by both the web API routes and MCP. Every
 * write re-reads the song inside the transaction with the caller's visibility
 * rule, checks the edit rule on that row, and then writes with the row's
 * `updatedAt` in the `where`, so nothing can change between the check and the
 * write.
 */

/** The section labels the chart editor offers. Other labels show as custom. */
export const PRESET_SECTION_LABELS = [
  "Intro",
  "Vers",
  "Pre-chorus",
  "Refreng",
  "Bridge",
  "Mellomspill",
  "Outro",
] as const;

const MAX_SECTION_ID_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 200;

/**
 * A section's bars come as one of: `chart` (the stored JSON, from the web
 * editor), `bars` (the text notation, one string per row, from MCP) or
 * `chordLines` (the format before bars, from older clients).
 */
export type SectionBarsInput = {
  chart?: Chart;
  bars?: string[];
  chordLines?: string[];
};

export type SectionInput = SectionBarsInput & {
  id?: string;
  label: string;
  description?: string | null;
  /** Ignored: degrees are computed from the chords. */
  degreeLines?: string[];
  notes?: string | null;
};

type NormalizedSection = {
  id: string;
  label: string;
  description: string | null;
  chart: Chart;
  notes: string | null;
};

type Tx = Prisma.TransactionClient;

/** The song's time signature as stored, or 4/4. */
function meterOf(timeSignature: string | null | undefined) {
  return timeSignature && isTimeSignature(timeSignature)
    ? timeSignature
    : DEFAULT_TIME_SIGNATURE;
}

/**
 * Turns whichever form the bars came in into a validated chart, or undefined
 * when none was sent. `where` names the section in error messages.
 */
function normalizeChart(
  input: SectionBarsInput,
  timeSignature: string,
  where: string,
): Chart | undefined {
  const given = [input.chart, input.bars, input.chordLines].filter(
    (value) => value !== undefined,
  );
  if (given.length > 1) {
    validationError(`${where}: send enten chart, bars eller chordLines.`);
  }

  if (input.bars !== undefined) {
    const lines = normalizeLines(input.bars, "bars");
    const result = parseChartText(lines, { timeSignature });
    if (!result.ok) {
      validationError(
        `${where}: ${result.errors
          .map((error) => `rad ${error.row + 1}: ${error.message}`)
          .join(" ")}`,
      );
    }
    return checkedChart(result.chart, timeSignature, where);
  }
  if (input.chordLines !== undefined) {
    return checkedChart(
      chartFromLegacyLines(normalizeLines(input.chordLines, "chordLines")),
      timeSignature,
      where,
    );
  }
  if (input.chart !== undefined) {
    return checkedChart(input.chart, timeSignature, where);
  }
  return undefined;
}

function checkedChart(
  chart: unknown,
  timeSignature: string,
  where: string,
): Chart {
  const parsed = chartSchema.safeParse(chart);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    validationError(
      `${where}: ugyldige takter${issue ? ` (${issue.path.join(".")}: ${issue.message})` : ""}.`,
    );
  }
  const checked = parsed.data as Chart;
  assertFitsMeter(checked, timeSignature, where);
  return checked;
}

/**
 * A chord on a beat the bar does not have cannot be written in the notation,
 * so it would be lost on the next read and save. Refuse it instead.
 */
function assertFitsMeter(chart: Chart, timeSignature: string, where: string) {
  const problems = chartMeterProblems(chart, { timeSignature });
  if (problems.length > 0) {
    validationError(
      `${where}: ${problems
        .slice(0, 3)
        .map((problem) => problem.message)
        .join("; ")}.`,
    );
  }
}

function normalizeLines(lines: string[] | undefined, field: string) {
  const list = boundedList(lines ?? [], field, MAX_LINES_PER_SECTION);
  return list.map((line) => {
    if (line.length > MAX_LINE_LENGTH) {
      validationError(
        `En linje i ${field} kan være maks ${MAX_LINE_LENGTH} tegn.`,
      );
    }
    return line;
  });
}

const TRANSLITERATIONS: Record<string, string> = { æ: "ae", ø: "o", å: "a" };

/** A readable id from the label, e.g. "Pre-chorus" → "pre-chorus", "Vers" → "vers-2". */
function slugFromLabel(label: string) {
  const slug = label
    .toLowerCase()
    .replace(/[æøå]/g, (letter) => TRANSLITERATIONS[letter] ?? letter)
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "seksjon";
}

function uniqueSectionId(base: string, taken: Set<string>) {
  let candidate = base;
  for (let suffix = 2; taken.has(candidate); suffix += 1) {
    candidate = `${base}-${suffix}`;
  }
  return candidate;
}

function normalizeSections(
  sections: SectionInput[],
  timeSignature: string,
  existingIds: Iterable<string> = [],
): NormalizedSection[] {
  const taken = new Set(existingIds);

  return sections.map((section, index) => {
    const label = requiredText(section.label, "label", MAX_SHORT_TEXT_LENGTH);

    let id: string;
    if (section.id !== undefined) {
      id = requiredText(section.id, "Seksjons-id", MAX_SECTION_ID_LENGTH);
      if (taken.has(id)) {
        validationError(`Seksjons-id-en «${id}» er brukt flere ganger.`);
      }
    } else {
      id = uniqueSectionId(slugFromLabel(label), taken);
    }
    taken.add(id);

    return {
      id,
      label,
      description:
        optionalText(
          section.description,
          "description",
          MAX_DESCRIPTION_LENGTH,
        ) ?? null,
      chart:
        normalizeChart(
          section,
          timeSignature,
          `Seksjon ${index + 1} («${label}»)`,
        ) ?? { version: 1, rows: [] },
      notes: optionalText(section.notes, "notes", MAX_TEXT_LENGTH) ?? null,
    };
  });
}

/** An arrangement entry, or a bare section id as clients sent before notes. */
export type ArrangementInput = string | { section: string; note?: string | null };

function normalizeArrangement(
  input: ArrangementInput[],
  sectionIds: Iterable<string>,
  strict: boolean,
): ArrangementEntry[] {
  boundedList(input, "arrangement", MAX_ARRANGEMENT_LENGTH);
  const arrangement = input.map((item) => {
    const parsed = arrangementEntrySchema.safeParse(
      typeof item === "string" ? { section: item } : item,
    );
    if (!parsed.success) {
      validationError(
        "Hvert element i arrangement må ha en seksjons-id og eventuelt et notat på maks 200 tegn.",
      );
    }
    return parsed.data.note
      ? { section: parsed.data.section, note: parsed.data.note }
      : { section: parsed.data.section };
  });
  if (!strict) return arrangement;

  const known = new Set(sectionIds);
  const unknown = arrangement
    .map((entry) => entry.section)
    .filter((id) => !known.has(id));
  if (unknown.length > 0) {
    validationError(
      `arrangement viser til seksjoner som ikke finnes: ${[...new Set(unknown)].join(", ")}.`,
    );
  }
  return arrangement;
}

function sectionRows(songId: string, sections: NormalizedSection[], start = 0) {
  return sections.map((section, index) => ({
    id: toStoredSectionId(songId, section.id),
    songId,
    label: section.label,
    description: section.description,
    chart: section.chart as unknown as Prisma.InputJsonValue,
    // Emptied: the chart is the section's content from now on.
    chordLines: [],
    degreeLines: [],
    notes: section.notes,
    orderIndex: start + index,
  }));
}

/** Highest capo fret a song can store; the database checks the same range. */
export const MAX_CAPO_FRET = 12;

function normalizeCapo(capo: number | null | undefined) {
  if (capo === undefined || capo === null) return capo;
  if (!Number.isInteger(capo) || capo < 0 || capo > MAX_CAPO_FRET) {
    validationError(`capo må være et heltall fra 0 til ${MAX_CAPO_FRET}.`);
  }
  return capo;
}

export const MIN_TEMPO = 20;
export const MAX_TEMPO = 400;

function normalizeTempo(tempo: number | null | undefined) {
  if (tempo === undefined || tempo === null) return tempo;
  if (!Number.isInteger(tempo) || tempo < MIN_TEMPO || tempo > MAX_TEMPO) {
    validationError(
      `tempo må være et heltall fra ${MIN_TEMPO} til ${MAX_TEMPO} (slag i minuttet).`,
    );
  }
  return tempo;
}

function normalizeTimeSignature(value: string | null | undefined) {
  if (value === undefined || value === null) return value;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!isTimeSignature(trimmed)) {
    validationError("timeSignature må være en taktart som 4/4, 3/4 eller 6/8.");
  }
  return trimmed;
}

export type CreateSongInput = {
  title: string;
  artist?: string | null;
  key?: string | null;
  capo?: number | null;
  tempo?: number | null;
  timeSignature?: string | null;
  notes?: string | null;
  sections?: SectionInput[];
  arrangement?: ArrangementInput[];
  visibility?: Visibility;
  groupId?: string | null;
};

export type WriteOptions = {
  /**
   * Refuse arrangement entries that name no section. MCP is strict; the web
   * editor saves the whole song on every change, and older songs can hold
   * stale entries that must not block those saves.
   */
  strictArrangement?: boolean;
  /** On create without an arrangement, play every section once, in order. */
  defaultArrangement?: boolean;
};

export async function createSong(
  context: ApplicationContext,
  input: CreateSongInput,
  options: WriteOptions = {},
): Promise<{ id: string }> {
  const title = requiredText(input.title, "Tittel", MAX_TITLE_LENGTH);
  const timeSignature = normalizeTimeSignature(input.timeSignature) ?? null;
  const sections = normalizeSections(
    boundedList(input.sections ?? [], "sections", MAX_SECTIONS_PER_SONG),
    meterOf(timeSignature),
  );
  const arrangement = normalizeArrangement(
    input.arrangement ??
      (options.defaultArrangement ? sections.map((section) => section.id) : []),
    sections.map((section) => section.id),
    options.strictArrangement ?? false,
  );
  const { visibility, groupId } = await resolveVisibility(
    context,
    input.visibility ?? "private",
    input.groupId,
  );

  const id = randomUUID();

  await prisma.$transaction(async (tx) => {
    await tx.song.create({
      data: {
        id,
        title,
        artist: optionalText(input.artist, "Artist", MAX_TITLE_LENGTH) ?? null,
        key: optionalText(input.key, "Toneart", MAX_SHORT_TEXT_LENGTH) ?? null,
        capo: normalizeCapo(input.capo) ?? null,
        tempo: normalizeTempo(input.tempo) ?? null,
        timeSignature,
        notes: optionalText(input.notes, "Notater", MAX_TEXT_LENGTH) ?? null,
        arrangement,
        visibility,
        userId: context.userId,
        groupId,
      },
    });

    if (sections.length > 0) {
      await tx.section.createMany({ data: sectionRows(id, sections) });
    }
  });

  return { id };
}

type EditableSong = {
  id: string;
  userId: string | null;
  visibility: string;
  groupId: string | null;
  updatedAt: Date;
  timeSignature: string | null;
  arrangement: ArrangementEntry[];
  sections: Array<{ id: string }>;
};

/**
 * Loads the song the caller wants to change and runs `change` in the same
 * transaction. Not visible → NOT_FOUND (indistinguishable from an unknown id);
 * visible but not editable → FORBIDDEN; changed since `expectedUpdatedAt` →
 * CONFLICT. The song's `updatedAt` is bumped at the end with the read value in
 * the `where`, so a concurrent write makes this one fail instead of winning.
 */
async function withEditableSong<T>(
  context: ApplicationContext,
  songId: string,
  expectedUpdatedAt: string | undefined,
  change: (tx: Tx, song: EditableSong) => Promise<T>,
  songData: (
    song: EditableSong,
    result: T,
  ) => Prisma.SongUpdateInput = () => ({}),
): Promise<T> {
  const expected = parseExpectedUpdatedAt(expectedUpdatedAt);

  return prisma.$transaction(async (tx) => {
    const row = await tx.song.findFirst({
      where: { AND: [{ id: songId }, visibleWhere(context)] },
      select: {
        id: true,
        userId: true,
        visibility: true,
        groupId: true,
        updatedAt: true,
        timeSignature: true,
        arrangement: true,
        sections: {
          orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
          select: { id: true },
        },
      },
    });

    const song: EditableSong | null = row
      ? { ...row, arrangement: readArrangement(row.arrangement) }
      : null;
    if (!song) {
      throw new ApplicationError("NOT_FOUND", "Fant ingen låt med den ID-en.");
    }
    if (!canEdit(context, song)) {
      throw new ApplicationError(
        "FORBIDDEN",
        "Du kan se denne låten, men ikke endre den.",
      );
    }
    assertNotStale(song.updatedAt, expected);

    const result = await change(tx, song);

    await guardedWrite(() =>
      tx.song.update({
        where: { id: song.id, updatedAt: song.updatedAt },
        data: { ...songData(song, result), updatedAt: new Date() },
      }),
    );

    return result;
  });
}

export type UpdateSongInput = {
  title?: string;
  artist?: string | null;
  key?: string | null;
  capo?: number | null;
  tempo?: number | null;
  timeSignature?: string | null;
  notes?: string | null;
  arrangement?: ArrangementInput[];
  visibility?: Visibility;
  groupId?: string | null;
  /** Full replacement of the sections. Used by the web editor only. */
  sections?: SectionInput[];
  expectedUpdatedAt?: string;
};

export async function updateSong(
  context: ApplicationContext,
  songId: string,
  input: UpdateSongInput,
  options: WriteOptions = {},
): Promise<void> {
  const data: Prisma.SongUpdateInput = {};

  if (input.title !== undefined) {
    data.title = requiredText(input.title, "Tittel", MAX_TITLE_LENGTH);
  }
  if (input.artist !== undefined) {
    data.artist = optionalText(input.artist, "Artist", MAX_TITLE_LENGTH);
  }
  if (input.key !== undefined) {
    data.key = optionalText(input.key, "Toneart", MAX_SHORT_TEXT_LENGTH);
  }
  if (input.capo !== undefined) {
    data.capo = normalizeCapo(input.capo);
  }
  if (input.tempo !== undefined) {
    data.tempo = normalizeTempo(input.tempo);
  }
  const timeSignature = normalizeTimeSignature(input.timeSignature);
  if (timeSignature !== undefined) data.timeSignature = timeSignature;
  if (input.notes !== undefined) {
    data.notes = optionalText(input.notes, "Notater", MAX_TEXT_LENGTH);
  }
  if (input.sections !== undefined) {
    boundedList(input.sections, "sections", MAX_SECTIONS_PER_SONG);
  }

  await withEditableSong(
    context,
    songId,
    input.expectedUpdatedAt,
    async (tx, song) => {
      const replacementSections =
        input.sections !== undefined
          ? normalizeSections(
              input.sections,
              meterOf(
                timeSignature !== undefined ? timeSignature : song.timeSignature,
              ),
            )
          : undefined;
      // A new time signature must fit the bars the song keeps, or chords
      // past the new bar length would be dropped (ADR 0003).
      if (
        !replacementSections &&
        timeSignature !== undefined &&
        meterOf(timeSignature) !== meterOf(song.timeSignature)
      ) {
        const stored = await tx.section.findMany({
          where: { songId: song.id },
          orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
          select: { label: true, chart: true, chordLines: true },
        });
        for (const section of stored) {
          const problems = chartMeterProblems(readSectionChart(section), {
            timeSignature: meterOf(timeSignature),
          });
          if (problems.length > 0) {
            validationError(
              `Kan ikke bytte til ${meterOf(timeSignature)}: seksjonen «${section.label}» har takter som ikke passer (${problems[0]!.message}). Rett taktene først, eller gi dem egen taktart.`,
            );
          }
        }
      }

      const sectionIds = replacementSections
        ? replacementSections.map((section) => section.id)
        : song.sections.map((section) =>
            toClientSectionId(song.id, section.id),
          );

      if (input.arrangement !== undefined) {
        data.arrangement = normalizeArrangement(
          input.arrangement,
          sectionIds,
          options.strictArrangement ?? false,
        );
      }

      const nextVisibility = input.visibility ?? song.visibility;
      const nextGroupId =
        input.groupId !== undefined
          ? input.groupId
          : input.visibility !== undefined && input.visibility !== "group"
            ? null
            : song.groupId;

      // Only a real change is checked, so the web editor can keep sending the
      // song's current visibility on every save, including for older rows.
      if (nextVisibility !== song.visibility || nextGroupId !== song.groupId) {
        if (!canManage(context, song)) {
          throw new ApplicationError(
            "FORBIDDEN",
            "Bare eieren kan endre hvem som ser låten.",
          );
        }
        if (!isVisibility(nextVisibility)) {
          validationError("Ugyldig synlighet.");
        }
        const resolved = await resolveVisibility(
          context,
          nextVisibility,
          nextGroupId,
        );
        data.visibility = resolved.visibility;
        data.group = resolved.groupId
          ? { connect: { id: resolved.groupId } }
          : { disconnect: true };
      }

      if (replacementSections) {
        await tx.section.deleteMany({ where: { songId: song.id } });
        if (replacementSections.length > 0) {
          await tx.section.createMany({
            data: sectionRows(song.id, replacementSections),
          });
        }
      }
    },
    () => data,
  );
}

export type AddSectionsInput = {
  sections: SectionInput[];
  /** 0-based position in the section list. Defaults to the end. */
  position?: number;
  /** Also append the new sections to the arrangement, in order. Default true. */
  addToArrangement?: boolean;
  expectedUpdatedAt?: string;
};

async function renumberSections(tx: Tx, songId: string, storedIds: string[]) {
  for (const [index, id] of storedIds.entries()) {
    await tx.section.update({
      where: { id, songId },
      data: { orderIndex: index },
    });
  }
}

function clampPosition(position: number | undefined, length: number) {
  if (position === undefined) return length;
  if (!Number.isInteger(position) || position < 0) {
    validationError("position må være et heltall fra 0.");
  }
  return Math.min(position, length);
}

export async function addSongSections(
  context: ApplicationContext,
  songId: string,
  input: AddSectionsInput,
): Promise<{ sectionIds: string[] }> {
  if (input.sections.length === 0) {
    validationError("Legg til minst én seksjon.");
  }

  return withEditableSong(
    context,
    songId,
    input.expectedUpdatedAt,
    async (tx, song) => {
      const existing = song.sections.map((section) =>
        toClientSectionId(song.id, section.id),
      );
      boundedList(
        [...existing, ...input.sections],
        "sections",
        MAX_SECTIONS_PER_SONG,
      );

      const sections = normalizeSections(
        input.sections,
        meterOf(song.timeSignature),
        existing,
      );
      const position = clampPosition(input.position, existing.length);

      await tx.section.createMany({
        data: sectionRows(song.id, sections, existing.length),
      });

      const order = song.sections.map((section) => section.id);
      order.splice(
        position,
        0,
        ...sections.map((section) => toStoredSectionId(song.id, section.id)),
      );
      await renumberSections(tx, song.id, order);

      return { sectionIds: sections.map((section) => section.id) };
    },
    (song, result) =>
      input.addToArrangement === false
        ? {}
        : {
            arrangement: boundedList(
              [
                ...song.arrangement,
                ...result.sectionIds.map((section) => ({ section })),
              ],
              "arrangement",
              MAX_ARRANGEMENT_LENGTH,
            ),
          },
  );
}

export type UpdateSectionInput = SectionBarsInput & {
  label?: string;
  description?: string | null;
  /** Ignored: degrees are computed from the chords. */
  degreeLines?: string[];
  notes?: string | null;
  /** New 0-based position in the section list. */
  position?: number;
  expectedUpdatedAt?: string;
};

function sectionNotFound(): never {
  throw new ApplicationError(
    "NOT_FOUND",
    "Fant ingen seksjon med den ID-en i låten.",
  );
}

export async function updateSongSection(
  context: ApplicationContext,
  songId: string,
  sectionId: string,
  input: UpdateSectionInput,
): Promise<void> {
  const data: Prisma.SectionUpdateInput = {};
  if (input.label !== undefined) {
    data.label = requiredText(input.label, "label", MAX_SHORT_TEXT_LENGTH);
  }
  if (input.description !== undefined) {
    data.description = optionalText(
      input.description,
      "description",
      MAX_DESCRIPTION_LENGTH,
    );
  }
  if (input.notes !== undefined) {
    data.notes = optionalText(input.notes, "notes", MAX_TEXT_LENGTH);
  }

  await withEditableSong(
    context,
    songId,
    input.expectedUpdatedAt,
    async (tx, song) => {
      const storedId = toStoredSectionId(song.id, sectionId);
      const order = song.sections.map((section) => section.id);
      const index = order.indexOf(storedId);
      if (index === -1) sectionNotFound();

      const chart = normalizeChart(
        input,
        meterOf(song.timeSignature),
        `Seksjonen «${sectionId}»`,
      );
      if (chart) {
        data.chart = chart as unknown as Prisma.InputJsonValue;
        data.chordLines = [];
        data.degreeLines = [];
      }

      if (Object.keys(data).length > 0) {
        await tx.section.update({
          where: { id: storedId, songId: song.id },
          data,
        });
      }

      if (input.position !== undefined) {
        order.splice(index, 1);
        order.splice(clampPosition(input.position, order.length), 0, storedId);
        await renumberSections(tx, song.id, order);
      }
    },
  );
}

export async function deleteSongSection(
  context: ApplicationContext,
  songId: string,
  sectionId: string,
  expectedUpdatedAt?: string,
): Promise<void> {
  await withEditableSong(
    context,
    songId,
    expectedUpdatedAt,
    async (tx, song) => {
      const storedId = toStoredSectionId(song.id, sectionId);
      const order = song.sections.map((section) => section.id);
      if (!order.includes(storedId)) sectionNotFound();

      await tx.section.delete({ where: { id: storedId, songId: song.id } });
      await renumberSections(
        tx,
        song.id,
        order.filter((id) => id !== storedId),
      );
    },
    // Every play of the section leaves the arrangement with it, as in the editor.
    (song) => ({
      arrangement: song.arrangement.filter(
        (entry) => entry.section !== sectionId,
      ),
    }),
  );
}

/** Only the owner (or an admin) may delete a song. */
export async function deleteSong(
  context: ApplicationContext,
  songId: string,
): Promise<void> {
  const fileHashes = await prisma.$transaction(async (tx) => {
    const song = await tx.song.findFirst({
      where: { AND: [{ id: songId }, visibleWhere(context)] },
      select: { id: true, userId: true, visibility: true, groupId: true },
    });

    if (!song) {
      throw new ApplicationError("NOT_FOUND", "Fant ingen låt med den ID-en.");
    }
    if (!canManage(context, song)) {
      throw new ApplicationError("FORBIDDEN", "Bare eieren kan slette låten.");
    }

    const files = await tx.songFile.findMany({
      where: { songId: song.id },
      select: { sha256: true },
    });
    await guardedWrite(() =>
      tx.song.delete({ where: { id: song.id, ...ownerWhere(context) } }),
    );
    return files.map((file) => file.sha256);
  });

  // The rows went with the song; the files go once nothing else uses them.
  await deleteUnreferencedBlobs(fileHashes);
}
