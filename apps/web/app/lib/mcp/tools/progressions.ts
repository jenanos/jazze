import { z } from "zod";

import {
  deleteSavedProgression,
  listSavedProgressions,
  saveProgression,
  type SavedProgression,
} from "../../application/progressions/service";
import {
  buildPageInfo,
  pageInfoSchema,
  paginationInputSchema,
  resolvePageRequest,
} from "../pagination";
import { toolSuccess } from "../result";
import {
  CREATE_ANNOTATIONS,
  DELETE_ANNOTATIONS,
  defineTool,
  defineWriteTool,
  READ_ONLY_ANNOTATIONS,
} from "./define";
import { idSchema, timestamp, timestampSchema } from "./shared";
import { HARMONY_MODES, TONICS } from "./theory";

const savedProgressionSchema = z.object({
  id: z.string(),
  name: z.string(),
  tonic: z.string(),
  mode: z.string(),
  sequence: z
    .array(z.string())
    .describe("Roman numerals, e.g. ii7, V7, Imaj7."),
  createdAt: timestampSchema,
});

function serialize(progression: SavedProgression) {
  return {
    id: progression.id,
    name: progression.name,
    tonic: progression.tonic,
    mode: progression.mode,
    sequence: progression.sequence,
    createdAt: timestamp(progression.createdAt),
  };
}

const listSavedProgressionsTool = defineTool({
  name: "list-saved-progressions",
  scope: "progressions:read",
  title: "List saved progressions",
  description:
    "Lists the progressions saved in Jazze's shared library (the progressions page), newest first. For the built-in curated progressions use find-progressions.",
  inputSchema: { ...paginationInputSchema },
  outputSchema: {
    progressions: z.array(savedProgressionSchema),
    pageInfo: pageInfoSchema,
  },
  annotations: READ_ONLY_ANNOTATIONS,
  handler: async (args, session) => {
    const page = resolvePageRequest(args);
    const { progressions, totalCount } = await listSavedProgressions(
      session.context,
      page,
    );
    return toolSuccess(
      {
        progressions: progressions.map(serialize),
        pageInfo: buildPageInfo(page, progressions.length, totalCount),
      },
      `Fant ${totalCount} lagrede progresjoner; viser ${progressions.length}.`,
    );
  },
});

const saveProgressionTool = defineWriteTool({
  name: "save-progression",
  scope: "progressions:write",
  resourceType: "saved_progression",
  title: "Save progression",
  description:
    "Saves a chord progression as roman numerals in a key to the shared library everyone with the progressions page sees.",
  inputSchema: {
    name: z.string().trim().min(1).max(200),
    tonic: z.enum(TONICS),
    mode: z.enum(HARMONY_MODES),
    sequence: z
      .array(z.string().trim().min(1).max(20))
      .min(1)
      .max(64)
      .describe(
        'Roman numerals relative to tonic and mode, e.g. ["ii7", "V7", "Imaj7"].',
      ),
  },
  outputSchema: savedProgressionSchema.shape,
  annotations: CREATE_ANNOTATIONS,
  handler: async (args, session) => {
    const saved = await saveProgression(session.context, args);
    return {
      structuredContent: serialize(saved),
      summary: `Lagret «${saved.name}» (${saved.sequence.join(" – ")}) i ${saved.tonic} ${saved.mode}.`,
      resourceId: saved.id,
    };
  },
});

const deleteSavedProgressionTool = defineWriteTool({
  name: "delete-saved-progression",
  scope: "progressions:write",
  resourceType: "saved_progression",
  title: "Delete saved progression",
  description:
    "Deletes a progression from the shared library. Everyone loses it, so confirm with the user first.",
  inputSchema: { progressionId: idSchema },
  outputSchema: { deletedProgressionId: z.string() },
  annotations: DELETE_ANNOTATIONS,
  handler: async ({ progressionId }, session) => {
    await deleteSavedProgression(session.context, progressionId);
    return {
      structuredContent: { deletedProgressionId: progressionId },
      summary: "Slettet progresjonen.",
      resourceId: progressionId,
    };
  },
});

export const progressionTools = [listSavedProgressionsTool];
export const progressionWriteTools = [
  saveProgressionTool,
  deleteSavedProgressionTool,
];
