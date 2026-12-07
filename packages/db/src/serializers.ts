import type {
  Lick,
  OriginalSection,
  OriginalSong,
  Prisma,
  Section,
  Song,
} from "@prisma/client";
import type { Chart } from "@repo/theory";

import {
  readArrangement,
  readSectionChart,
  type ArrangementEntry,
} from "./chart";

export type SongSectionResponse = {
  id: string;
  label: string;
  description: string | null;
  chart: Chart;
  notes: string | null;
};

export type SongResponse = {
  id: string;
  title: string;
  artist: string | null;
  key: string | null;
  capo: number | null;
  tempo: number | null;
  timeSignature: string | null;
  notes: string | null;
  arrangement: ArrangementEntry[];
  sections: SongSectionResponse[];
  visibility: string;
  userId: string | null;
  groupId: string | null;
};

export type LickResponse = {
  id: string;
  title: string;
  key: string | null;
  description: string | null;
  tags: string[];
  tuning: string | null;
  data: Prisma.JsonValue;
  visibility: string;
  userId: string | null;
  groupId: string | null;
  createdAt: string;
  updatedAt: string;
};

type SongWithSections = Song & { sections: Section[] };
type OriginalSongWithSections = OriginalSong & { sections: OriginalSection[] };

function toSectionResponse(
  songId: string,
  section: Section | OriginalSection,
): SongSectionResponse {
  return {
    id: section.id.replace(`${songId}-`, ""),
    label: section.label,
    description: section.description ?? null,
    chart: readSectionChart(section),
    notes: section.notes,
  };
}

export function toSongResponse(song: SongWithSections): SongResponse {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    key: song.key,
    capo: song.capo ?? null,
    tempo: song.tempo ?? null,
    timeSignature: song.timeSignature ?? null,
    notes: song.notes,
    arrangement: readArrangement(song.arrangement),
    sections: song.sections.map((section) =>
      toSectionResponse(song.id, section),
    ),
    visibility: song.visibility ?? "private",
    userId: song.userId ?? null,
    groupId: song.groupId ?? null,
  };
}

export function toOriginalSongResponse(
  song: OriginalSongWithSections,
): SongResponse {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    key: song.key,
    capo: null,
    tempo: null,
    timeSignature: null,
    notes: song.notes,
    arrangement: readArrangement(song.arrangement),
    sections: song.sections.map((section) =>
      toSectionResponse(song.id, section),
    ),
    visibility: "shared",
    userId: null,
    groupId: null,
  };
}

export function toLickResponse(lick: Lick): LickResponse {
  return {
    id: lick.id,
    title: lick.title,
    key: lick.key,
    description: lick.description,
    tags: lick.tags ?? [],
    tuning: lick.tuning,
    data: lick.data,
    visibility: lick.visibility ?? "private",
    userId: lick.userId ?? null,
    groupId: lick.groupId ?? null,
    createdAt: lick.createdAt.toISOString(),
    updatedAt: lick.updatedAt.toISOString(),
  };
}
