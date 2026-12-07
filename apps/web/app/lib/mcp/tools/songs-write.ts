import { unrecognizedChords } from "@repo/theory";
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

export const BARS_DESCRIPTION =
  "The section's bars in Jazze's bar notation, one string per row as laid out on the sheet. «|» separates bars; chords in a bar share it evenly («| C G |» is two beats each in 4/4); with «.» every token is one beat («| C . . G |»). «|:» and «:|» are repeats (« :| x3» for three times in all), «1.» and «2.» start a volta, «3/4» changes the time signature from that bar on, «%» repeats the bar before, «N.C.» is no chord and «\"…\"» is text over the bar (cues, hits, rit.). Write chords exactly as on the sheet, e.g. «| \"belgspel-melodi\" F | C | Gm | B♭maj7 |».";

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
  bars: z.array(lineSchema).max(64).optional().describe(BARS_DESCRIPTION),
  notes: z.string().max(5000).nullable().optional(),
});

const arrangementInputSchema = z
  .array(
    z.union([
      z.string().trim().min(1).max(200),
      z.object({
        section: z.string().trim().min(1).max(200),
        note: z.string().max(200).nullable().optional(),
      }),
    ]),
  )
  .max(200);

const tempoInputSchema = z
  .number()
  .int()
  .min(20)
  .max(400)
  .nullable()
  .optional()
  .describe("Beats per minute from the sheet (♩ = 102 → 102).");

const timeSignatureInputSchema = z
  .string()
  .max(10)
  .nullable()
  .optional()
  .describe(
    "Time signature the sections start in, e.g. «4/4» (default) or «6/8». A bar can change it.",
  );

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
  const unknown = new Set(
    song.sections.flatMap((section) => unrecognizedChords(section.chart)),
  );
  const warning =
    unknown.size > 0
      ? ` Jazze kan ikke lese disse akkordene, så de blir ikke transponert eller analysert: ${[...unknown].join(", ")}. Sjekk skrivemåten.`
      : "";
  return {
    structuredContent: serializeSongDetail(song),
    summary: `${summary} ${songSummaryText(song)}${warning}`,
    resourceId: song.id,
  };
}

const createSongTool = defineWriteTool({
  name: "create-song",
  scope: "songs:write",
  resourceType: "song",
  title: "Create song",
  description:
    "Creates a song (chord chart), optionally with all its sections at once, e.g. transcribed from sheet music, a chord sheet or a photo the user shared. Check list-songs first so the song is not added twice. Define each distinct section once with its bars and give the play order in arrangement; it defaults to the sections in order.",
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
    tempo: tempoInputSchema,
    timeSignature: timeSignatureInputSchema,
    notes: z.string().max(5000).nullable().optional(),
    sections: z.array(sectionInputSchema).max(50).optional(),
    arrangement: arrangementInputSchema
      .optional()
      .describe(
        "Play order: section ids, or { section, note } where the note applies to that play only (e.g. «2. runde kick og gitar»). Repeat an id to play a section again; unroll D.S./D.C./coda jumps into this order. Defaults to every section once, in order.",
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
        tempo: args.tempo,
        timeSignature: args.timeSignature,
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
    "Changes a song's title, artist, key, capo, tempo, time signature, notes, arrangement or visibility. Only the fields you send change. Change sections with add-song-sections, update-song-section and delete-song-section. Changing the key does not transpose the chords; use transpose-chords and update each section if the user wants that. Only the owner can change visibility.",
  inputSchema: {
    songId: idSchema,
    title: z.string().trim().min(1).max(200).optional(),
    artist: z.string().max(200).nullable().optional(),
    key: z.string().max(100).nullable().optional(),
    capo: capoInputSchema,
    tempo: tempoInputSchema,
    timeSignature: timeSignatureInputSchema,
    notes: z.string().max(5000).nullable().optional(),
    arrangement: arrangementInputSchema
      .optional()
      .describe(
        "The whole play order: section ids or { section, note }. Every id must be a section of the song.",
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
    "Changes one section: label, description, bars, notes, or its position in the section list. bars replaces all the section's bars, so send every row.",
  inputSchema: {
    songId: idSchema,
    sectionId: z.string().trim().min(1).max(200),
    label: sectionInputSchema.shape.label.optional(),
    description: sectionInputSchema.shape.description,
    bars: sectionInputSchema.shape.bars,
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
