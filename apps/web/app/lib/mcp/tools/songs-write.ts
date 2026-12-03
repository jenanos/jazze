import { z } from "zod";

import { getSong } from "../../application/songs/read";
import type { McpSession } from "../auth/session";
import {
  addSongSections,
  createSong,
  deleteSong,
  deleteSongSection,
  updateSong,
  updateSongSection,
} from "../../application/songs/write";
import {
  CREATE_ANNOTATIONS,
  DELETE_ANNOTATIONS,
  defineWriteTool,
  UPDATE_ANNOTATIONS,
} from "./define";
import {
  expectedUpdatedAtSchema,
  groupIdInputSchema,
  idSchema,
  visibilitySchema,
} from "./shared";
import {
  capoDescription,
  serializeSongDetail,
  songDetailShape,
  songSummaryText,
} from "./songs";

const lineSchema = z.string().max(1000);

const sectionInputSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/,
      "Use letters, digits, - and _ (max 64), e.g. vers-1.",
    )
    .optional()
    .describe(
      "Optional id used in the arrangement, e.g. «vers-1». Generated from the label when omitted.",
    ),
  label: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe(
      "Use one of Intro, Vers, Pre-chorus, Refreng, Bridge, Mellomspill, Outro, and put the rest in description.",
    ),
  description: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .describe("Extra label text, e.g. «del 1 (atmos)», «2» or «(groove)»."),
  chordLines: z
    .array(lineSchema)
    .max(64)
    .optional()
    .describe(
      "One string per row. Chords separated by « - ». Time signature changes as an inline token before the chords they apply to, e.g. «5/4 Cmaj7 - G/B - 6/4 B/D# - Em». No repeat marks like x2 and no bar counts.",
    ),
  degreeLines: z
    .array(lineSchema)
    .max(64)
    .optional()
    .describe(
      "Roman numerals for the same rows and chords, separated by « - », without time signatures. analyze-chords computes them from the song's key.",
    ),
  notes: z.string().max(5000).nullable().optional(),
});

const songResultShape = songDetailShape;

const capoInputSchema = z
  .number()
  .int()
  .min(0)
  .max(12)
  .nullable()
  .optional()
  .describe(capoDescription);

async function songResult(
  session: McpSession,
  songId: string,
  summary: string,
) {
  const song = await getSong(session.context, songId);
  return {
    structuredContent: serializeSongDetail(song),
    summary: `${summary} ${songSummaryText(song)}`,
    resourceId: song.id,
  };
}

const createSongTool = defineWriteTool({
  name: "create-song",
  scope: "songs:write",
  resourceType: "song",
  title: "Create song",
  description:
    "Creates a song (chord chart), optionally with all its sections at once, e.g. transcribed from sheet music, a chord sheet or a photo the user shared. Check list-songs first so the song is not added twice. The arrangement defaults to the sections in order.",
  inputSchema: {
    title: z.string().trim().min(1).max(200),
    artist: z.string().max(200).nullable().optional(),
    key: z
      .string()
      .max(100)
      .nullable()
      .optional()
      .describe(
        "Key as «<tonic> <mode>», e.g. «F aeolian», «C ionian», «D dorian». Modes: ionian, dorian, phrygian, lydian, mixolydian, aeolian, locrian, harmonic_minor.",
      ),
    capo: capoInputSchema,
    notes: z.string().max(5000).nullable().optional(),
    sections: z.array(sectionInputSchema).max(50).optional(),
    arrangement: z
      .array(z.string())
      .max(200)
      .optional()
      .describe(
        "Play order as section ids; repeat an id to play a section again. Defaults to every section once, in order.",
      ),
    visibility: visibilitySchema
      .optional()
      .describe("Defaults to private. Ask the user before sharing."),
    groupId: groupIdInputSchema,
  },
  outputSchema: songResultShape,
  annotations: CREATE_ANNOTATIONS,
  handler: async (args, session) => {
    const { id } = await createSong(
      session.context,
      {
        title: args.title,
        artist: args.artist,
        key: args.key,
        capo: args.capo,
        notes: args.notes,
        sections: args.sections,
        arrangement: args.arrangement,
        visibility: args.visibility,
        groupId: args.groupId,
      },
      { strictArrangement: true, defaultArrangement: true },
    );

    return songResult(session, id, "Opprettet låt.");
  },
});

const updateSongTool = defineWriteTool({
  name: "update-song",
  scope: "songs:write",
  resourceType: "song",
  title: "Update song",
  description:
    "Changes a song's title, artist, key, capo, notes, arrangement or visibility. Only the fields you send change. Change sections with add-song-sections, update-song-section and delete-song-section. Changing the key does not transpose the chords; use transpose-chords and update each section if the user wants that. Only the owner can change visibility.",
  inputSchema: {
    songId: idSchema,
    title: z.string().trim().min(1).max(200).optional(),
    artist: z.string().max(200).nullable().optional(),
    key: z.string().max(100).nullable().optional(),
    capo: capoInputSchema,
    notes: z.string().max(5000).nullable().optional(),
    arrangement: z
      .array(z.string())
      .max(200)
      .optional()
      .describe(
        "The whole play order as section ids. Every id must be a section of the song.",
      ),
    visibility: visibilitySchema.optional(),
    groupId: groupIdInputSchema,
    expectedUpdatedAt: expectedUpdatedAtSchema,
  },
  outputSchema: songResultShape,
  annotations: UPDATE_ANNOTATIONS,
  handler: async ({ songId, ...input }, session) => {
    await updateSong(session.context, songId, input, {
      strictArrangement: true,
    });
    return songResult(session, songId, "Oppdaterte låten.");
  },
});

const addSongSectionsTool = defineWriteTool({
  name: "add-song-sections",
  scope: "songs:write",
  resourceType: "song",
  title: "Add song sections",
  description:
    "Adds 1–50 sections to a song, at the end of the section list or at position. By default they are also appended to the arrangement; set addToArrangement false and use update-song to place them yourself.",
  inputSchema: {
    songId: idSchema,
    sections: z.array(sectionInputSchema).min(1).max(50),
    position: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe("0-based position in the section list. Defaults to the end."),
    addToArrangement: z.boolean().optional().describe("Default true."),
    expectedUpdatedAt: expectedUpdatedAtSchema,
  },
  outputSchema: songResultShape,
  annotations: CREATE_ANNOTATIONS,
  handler: async ({ songId, ...input }, session) => {
    const { sectionIds } = await addSongSections(
      session.context,
      songId,
      input,
    );
    return songResult(
      session,
      songId,
      `La til ${sectionIds.length} seksjoner (${sectionIds.join(", ")}).`,
    );
  },
});

const updateSongSectionTool = defineWriteTool({
  name: "update-song-section",
  scope: "songs:write",
  resourceType: "song",
  title: "Update song section",
  description:
    "Changes one section: label, description, chord lines, degree lines, notes, or its position in the section list. Lines are replaced as a whole list, so send every row of the section.",
  inputSchema: {
    songId: idSchema,
    sectionId: z.string().trim().min(1).max(200),
    label: sectionInputSchema.shape.label.optional(),
    description: sectionInputSchema.shape.description,
    chordLines: sectionInputSchema.shape.chordLines,
    degreeLines: sectionInputSchema.shape.degreeLines,
    notes: sectionInputSchema.shape.notes,
    position: z.number().int().min(0).optional(),
    expectedUpdatedAt: expectedUpdatedAtSchema,
  },
  outputSchema: songResultShape,
  annotations: UPDATE_ANNOTATIONS,
  handler: async ({ songId, sectionId, ...input }, session) => {
    await updateSongSection(session.context, songId, sectionId, input);
    return songResult(session, songId, `Oppdaterte seksjonen ${sectionId}.`);
  },
});

const deleteSongSectionTool = defineWriteTool({
  name: "delete-song-section",
  scope: "songs:write",
  resourceType: "song",
  title: "Delete song section",
  description:
    "Deletes one section and removes it from the arrangement. Confirm with the user first.",
  inputSchema: {
    songId: idSchema,
    sectionId: z.string().trim().min(1).max(200),
    expectedUpdatedAt: expectedUpdatedAtSchema,
  },
  outputSchema: songResultShape,
  annotations: DELETE_ANNOTATIONS,
  handler: async ({ songId, sectionId, expectedUpdatedAt }, session) => {
    await deleteSongSection(
      session.context,
      songId,
      sectionId,
      expectedUpdatedAt,
    );
    return songResult(session, songId, `Slettet seksjonen ${sectionId}.`);
  },
});

const deleteSongTool = defineWriteTool({
  name: "delete-song",
  scope: "songs:write",
  resourceType: "song",
  title: "Delete song",
  description:
    "Deletes a song the user owns, with all its sections. Only for mistakes and duplicates, and only after the user has confirmed.",
  inputSchema: { songId: idSchema },
  outputSchema: { deletedSongId: z.string() },
  annotations: DELETE_ANNOTATIONS,
  handler: async ({ songId }, session) => {
    await deleteSong(session.context, songId);
    return {
      structuredContent: { deletedSongId: songId },
      summary: "Slettet låten.",
      resourceId: songId,
    };
  },
});

export const songWriteTools = [
  createSongTool,
  updateSongTool,
  addSongSectionsTool,
  updateSongSectionTool,
  deleteSongSectionTool,
  deleteSongTool,
];
