import { formatChartText } from "@repo/theory";
import { z } from "zod";

import { listGroups } from "../../application/groups/read";
import {
  getOriginalSong,
  getSong,
  listSongs,
  type SongDetail,
  type SongSection,
  type SongSummary,
} from "../../application/songs/read";
import {
  buildPageInfo,
  pageInfoSchema,
  paginationInputSchema,
  resolvePageRequest,
} from "../pagination";
import { mcpConfig } from "../config";
import { songFileUrl } from "../../files/http";
import { toolSuccess } from "../result";
import { defineTool, READ_ONLY_ANNOTATIONS } from "./define";
import {
  accessFlagsSchema,
  filterTextSchema,
  groupRefSchema,
  idSchema,
  timestamp,
  timestampSchema,
  visibilitySchema,
} from "./shared";

export const sectionSchema = z.object({
  id: z
    .string()
    .describe(
      "Section id within the song. The arrangement refers to sections by this id.",
    ),
  label: z
    .string()
    .describe(
      "Section type: Intro, Vers, Pre-chorus, Refreng, Bridge, Mellomspill or Outro, or a custom label.",
    ),
  description: z
    .string()
    .nullable()
    .describe("Extra label text shown next to the type, e.g. «del 1 (atmos)»."),
  bars: z
    .array(z.string())
    .describe(
      "The section's bars in Jazze's bar notation, one string per row as on the sheet, e.g. «|: F | C | Gm | B♭maj7 :|». See the server instructions for the notation.",
    ),
  barCount: z.number().int(),
  notes: z.string().nullable(),
});

export const arrangementEntrySchema = z.object({
  section: z.string().describe("Section id."),
  note: z
    .string()
    .optional()
    .describe(
      "Applies to this play of the section only, e.g. «2. runde kick og gitar».",
    ),
});

const songSummaryShape = {
  id: z.string(),
  title: z.string(),
  artist: z.string().nullable(),
  key: z
    .string()
    .nullable()
    .describe("Key as «<tonic> <mode>», e.g. «F aeolian» or «C ionian»."),
  visibility: visibilitySchema,
  group: groupRefSchema,
  sectionCount: z.number().int(),
  ...accessFlagsSchema,
  updatedAt: timestampSchema,
};

export const songSummarySchema = z.object(songSummaryShape);

export const capoDescription =
  "Capo fret the user plays the song with (0–12), or null. Chords are stored as written in the sheet music (sounding pitch); Jazze's capo page shows the shape to play for each. suggest-capo finds the fret with the most open shapes.";

export const songDetailShape = {
  ...songSummaryShape,
  capo: z.number().int().nullable().describe(capoDescription),
  tempo: z.number().int().nullable().describe("Beats per minute, or null."),
  timeSignature: z
    .string()
    .nullable()
    .describe(
      "The time signature every section starts in, e.g. «4/4»; null means 4/4.",
    ),
  notes: z.string().nullable(),
  arrangement: z
    .array(arrangementEntrySchema)
    .describe(
      "The order the sections are played in. A section can appear several times.",
    ),
  sections: z
    .array(sectionSchema)
    .describe("Sections in the order they are listed."),
  hasOriginal: z
    .boolean()
    .describe("An original version is stored; get-original-song returns it."),
  files: z
    .array(
      z.object({
        id: z.string(),
        fileName: z.string(),
        mimeType: z.string(),
        size: z.number().int().describe("Bytes."),
        createdAt: timestampSchema,
        url: z
          .string()
          .describe("Opens the file in Jazze for a signed-in user."),
      }),
    )
    .describe(
      "Original sheet-music files (PDF, images) stored with the song. Add one with create-song-file-upload-link.",
    ),
};

function fileUrl(fileId: string) {
  const path = songFileUrl(fileId);
  return mcpConfig.enabled ? `${mcpConfig.issuer}${path}` : path;
}

export function serializeSection(
  section: SongSection,
  timeSignature: string | null,
) {
  return {
    id: section.id,
    label: section.label,
    description: section.description,
    bars: formatChartText(section.chart, {
      timeSignature: timeSignature ?? undefined,
    }),
    barCount: section.chart.rows.reduce((sum, row) => sum + row.length, 0),
    notes: section.notes,
  };
}

export function serializeSongSummary(song: SongSummary) {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    key: song.key,
    visibility: song.visibility,
    group: song.group,
    sectionCount: song.sectionCount,
    isOwner: song.isOwner,
    canEdit: song.canEdit,
    canDelete: song.canDelete,
    updatedAt: timestamp(song.updatedAt),
  };
}

export function serializeSongDetail(song: SongDetail) {
  return {
    ...serializeSongSummary(song),
    capo: song.capo,
    tempo: song.tempo,
    timeSignature: song.timeSignature,
    notes: song.notes,
    arrangement: song.arrangement,
    sections: song.sections.map((section) =>
      serializeSection(section, song.timeSignature),
    ),
    hasOriginal: song.hasOriginal,
    files: song.files.map((file) => ({
      id: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      size: file.size,
      createdAt: timestamp(file.createdAt),
      url: fileUrl(file.id),
    })),
  };
}

export function songSummaryText(song: SongDetail) {
  const sections = song.sections.length === 1 ? "seksjon" : "seksjoner";
  const bars = song.sections.reduce(
    (sum, section) =>
      sum + section.chart.rows.reduce((count, row) => count + row.length, 0),
    0,
  );
  const files =
    song.files.length > 0
      ? ` ${song.files.length} originalfil${song.files.length === 1 ? "" : "er"}.`
      : " Ingen originalfil.";
  return `«${song.title}»${song.artist ? ` (${song.artist})` : ""}${song.key ? ` i ${song.key}` : ""}${song.tempo ? `, ♩=${song.tempo}` : ""}${song.capo ? `, capo ${song.capo}` : ""}: ${song.sections.length} ${sections} med ${bars} takter, arrangement med ${song.arrangement.length} deler.${files}`;
}

const listSongsTool = defineTool({
  name: "list-songs",
  scope: "songs:read",
  title: "List songs",
  description:
    "Lists the songs (chord charts) the user can see: their own, their groups' and songs shared with everyone. Search by title or artist. Use get-song for the sections and chords.",
  inputSchema: {
    query: filterTextSchema
      .optional()
      .describe("Case-insensitive text matched against title and artist."),
    visibility: visibilitySchema.optional(),
    ownedByMe: z.boolean().optional().describe("Only songs the user owns."),
    groupId: idSchema.optional().describe("Only songs shared with this group."),
    ...paginationInputSchema,
  },
  outputSchema: {
    songs: z.array(songSummarySchema),
    pageInfo: pageInfoSchema,
  },
  annotations: READ_ONLY_ANNOTATIONS,
  handler: async (args, session) => {
    const page = resolvePageRequest(args);
    const { songs, totalCount } = await listSongs(
      session.context,
      {
        query: args.query,
        visibility: args.visibility,
        ownedByMe: args.ownedByMe,
        groupId: args.groupId,
      },
      page,
    );

    return toolSuccess(
      {
        songs: songs.map(serializeSongSummary),
        pageInfo: buildPageInfo(page, songs.length, totalCount),
      },
      `Fant ${totalCount} låter; viser ${songs.length}.`,
    );
  },
});

const getSongTool = defineTool({
  name: "get-song",
  scope: "songs:read",
  title: "Get song",
  description:
    "Returns one song with all sections (bars in Jazze's bar notation), the arrangement and updatedAt for later updates. analyze-chords gives the degrees of a section's bars.",
  inputSchema: { songId: idSchema },
  outputSchema: songDetailShape,
  annotations: READ_ONLY_ANNOTATIONS,
  handler: async ({ songId }, session) => {
    const song = await getSong(session.context, songId);
    return toolSuccess(serializeSongDetail(song), songSummaryText(song));
  },
});

const getOriginalSongTool = defineTool({
  name: "get-original-song",
  scope: "songs:read",
  title: "Get original song",
  description:
    "Returns the stored original version of a song (only some songs have one, see hasOriginal), e.g. to compare with or restore from the current chart. Read-only.",
  inputSchema: { songId: idSchema },
  outputSchema: {
    id: z.string(),
    title: z.string(),
    artist: z.string().nullable(),
    key: z.string().nullable(),
    notes: z.string().nullable(),
    arrangement: z.array(arrangementEntrySchema),
    sections: z.array(sectionSchema),
  },
  annotations: READ_ONLY_ANNOTATIONS,
  handler: async ({ songId }, session) => {
    const original = await getOriginalSong(session.context, songId);
    return toolSuccess(
      {
        id: original.id,
        title: original.title,
        artist: original.artist,
        key: original.key,
        notes: original.notes,
        arrangement: original.arrangement,
        sections: original.sections.map((section) =>
          serializeSection(section, null),
        ),
      },
      `Originalversjonen av «${original.title}» har ${original.sections.length} seksjoner.`,
    );
  },
});

const listGroupsTool = defineTool({
  name: "list-groups",
  // Needed to share either a song or a lick with a group.
  scope: ["songs:read", "licks:read"],
  title: "List groups",
  description:
    "Lists the groups (e.g. bands) the user can share songs and licks with. Use the id as groupId with visibility group.",
  inputSchema: {},
  outputSchema: {
    groups: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        role: z
          .enum(["admin", "member"])
          .nullable()
          .describe(
            "The user's role in the group; null for an app admin who is not a member.",
          ),
      }),
    ),
  },
  annotations: READ_ONLY_ANNOTATIONS,
  handler: async (_args, session) => {
    const groups = await listGroups(session.context);
    return toolSuccess(
      { groups },
      groups.length === 0
        ? "Brukeren er ikke med i noen grupper."
        : `Grupper: ${groups.map((group) => group.name).join(", ")}.`,
    );
  },
});

export const songTools = [
  listSongsTool,
  getSongTool,
  getOriginalSongTool,
  listGroupsTool,
];
