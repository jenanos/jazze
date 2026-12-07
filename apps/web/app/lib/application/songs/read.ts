import {
  prisma,
  readArrangement,
  readSectionChart,
  type ArrangementEntry,
  type Prisma,
} from "@repo/db";
import type { Chart } from "@repo/theory";

import { canEdit, canManage, visibleWhere, type Visibility } from "../access";
import type { ApplicationContext } from "../context";
import { ApplicationError } from "../errors";

/**
 * Read services for songs (charts). They select only the columns a client is
 * allowed to see: the owner's user id is reduced to `isOwner`, and a group is
 * returned only as the id and name of a group the song is shared with.
 */

export type SongSection = {
  id: string;
  label: string;
  description: string | null;
  /** The section's bars (ADR 0003). */
  chart: Chart;
  notes: string | null;
};

export type SongSummary = {
  id: string;
  title: string;
  artist: string | null;
  key: string | null;
  visibility: Visibility;
  group: { id: string; name: string } | null;
  sectionCount: number;
  isOwner: boolean;
  canEdit: boolean;
  canDelete: boolean;
  updatedAt: Date;
};

export type SongDetail = SongSummary & {
  /** Capo fret chosen for the song, 0–12, or null. Chords stay as written. */
  capo: number | null;
  /** Beats per minute, or null. */
  tempo: number | null;
  /** The song's time signature, or null for 4/4. */
  timeSignature: string | null;
  notes: string | null;
  arrangement: ArrangementEntry[];
  sections: SongSection[];
  hasOriginal: boolean;
  /** Original sheet-music files (ADR 0004), oldest first. */
  files: SongFileInfo[];
};

export type SongFileInfo = {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: Date;
};

export type SongListFilter = {
  query?: string;
  visibility?: Visibility;
  ownedByMe?: boolean;
  groupId?: string;
};

export type PageWindow = { limit: number; offset: number };

const summarySelect = {
  id: true,
  title: true,
  artist: true,
  key: true,
  visibility: true,
  userId: true,
  groupId: true,
  updatedAt: true,
  group: { select: { id: true, name: true } },
  _count: { select: { sections: true } },
} satisfies Prisma.SongSelect;

type SummaryRow = Prisma.SongGetPayload<{ select: typeof summarySelect }>;

/** Section rows are stored as `<songId>-<sectionId>`; clients see the section id. */
export function toClientSectionId(songId: string, storedId: string) {
  const prefix = `${songId}-`;
  return storedId.startsWith(prefix) ? storedId.slice(prefix.length) : storedId;
}

export function toStoredSectionId(songId: string, sectionId: string) {
  return `${songId}-${sectionId}`;
}

const sectionSelect = {
  id: true,
  label: true,
  description: true,
  chart: true,
  chordLines: true,
  notes: true,
} satisfies Prisma.SectionSelect;

function toSection(
  songId: string,
  section: Prisma.SectionGetPayload<{ select: typeof sectionSelect }>,
): SongSection {
  return {
    id: toClientSectionId(songId, section.id),
    label: section.label,
    description: section.description,
    chart: readSectionChart(section),
    notes: section.notes,
  };
}

function toSummary(
  context: ApplicationContext,
  row: SummaryRow,
  sectionCount: number,
): SongSummary {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    key: row.key,
    visibility: (row.visibility as Visibility) ?? "private",
    group: row.group ? { id: row.group.id, name: row.group.name } : null,
    sectionCount,
    isOwner: row.userId === context.userId,
    canEdit: canEdit(context, row),
    canDelete: canManage(context, row),
    updatedAt: row.updatedAt,
  };
}

function listWhere(
  context: ApplicationContext,
  filter: SongListFilter,
): Prisma.SongWhereInput {
  const and: Prisma.SongWhereInput[] = [visibleWhere(context)];

  if (filter.query) {
    and.push({
      OR: [
        { title: { contains: filter.query, mode: "insensitive" } },
        { artist: { contains: filter.query, mode: "insensitive" } },
      ],
    });
  }
  if (filter.visibility) and.push({ visibility: filter.visibility });
  if (filter.ownedByMe) and.push({ userId: context.userId });
  if (filter.groupId) and.push({ groupId: filter.groupId });

  return { AND: and };
}

export async function listSongs(
  context: ApplicationContext,
  filter: SongListFilter,
  page: PageWindow,
): Promise<{ songs: SongSummary[]; totalCount: number }> {
  const where = listWhere(context, filter);

  const [rows, totalCount] = await Promise.all([
    prisma.song.findMany({
      where,
      select: summarySelect,
      orderBy: [{ title: "asc" }, { id: "asc" }],
      skip: page.offset,
      take: page.limit,
    }),
    prisma.song.count({ where }),
  ]);

  return {
    songs: rows.map((row) => toSummary(context, row, row._count.sections)),
    totalCount,
  };
}

export async function getSong(
  context: ApplicationContext,
  songId: string,
): Promise<SongDetail> {
  const row = await prisma.song.findFirst({
    where: { AND: [{ id: songId }, visibleWhere(context)] },
    select: {
      ...summarySelect,
      capo: true,
      tempo: true,
      timeSignature: true,
      notes: true,
      arrangement: true,
      sections: {
        orderBy: [{ orderIndex: "asc" }, { id: "asc" }],
        select: sectionSelect,
      },
      files: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          size: true,
          createdAt: true,
        },
      },
    },
  });

  if (!row) {
    throw new ApplicationError("NOT_FOUND", "Fant ingen låt med den ID-en.");
  }

  const hasOriginal =
    (await prisma.originalSong.count({ where: { id: songId } })) > 0;

  return {
    ...toSummary(context, row, row.sections.length),
    capo: row.capo,
    tempo: row.tempo,
    timeSignature: row.timeSignature,
    notes: row.notes,
    arrangement: readArrangement(row.arrangement),
    sections: row.sections.map((section) => toSection(row.id, section)),
    hasOriginal,
    files: row.files,
  };
}

export type OriginalSong = {
  id: string;
  title: string;
  artist: string | null;
  key: string | null;
  notes: string | null;
  arrangement: ArrangementEntry[];
  sections: SongSection[];
};

/**
 * The original version follows the read rule of the current song with the
 * same id, so it is never a way around a song's visibility.
 */
export async function getOriginalSong(
  context: ApplicationContext,
  songId: string,
): Promise<OriginalSong> {
  const visible = await prisma.song.count({
    where: { AND: [{ id: songId }, visibleWhere(context)] },
  });
  if (visible === 0) {
    throw new ApplicationError("NOT_FOUND", "Fant ingen låt med den ID-en.");
  }

  const original = await prisma.originalSong.findUnique({
    where: { id: songId },
    include: { sections: { orderBy: [{ orderIndex: "asc" }, { id: "asc" }] } },
  });
  if (!original) {
    throw new ApplicationError(
      "NOT_FOUND",
      "Denne låten har ingen originalversjon.",
    );
  }

  return {
    id: original.id,
    title: original.title,
    artist: original.artist,
    key: original.key,
    notes: original.notes,
    arrangement: readArrangement(original.arrangement),
    sections: original.sections.map((section) =>
      toSection(original.id, section),
    ),
  };
}
