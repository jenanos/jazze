import { z } from "zod";

import {
  createLick,
  deleteLick,
  getLick,
  listLicks,
  updateLick,
  type LickDetail,
  type LickSummary,
} from "../../application/licks/service";
import type { McpSession } from "../auth/session";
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
  UPDATE_ANNOTATIONS,
} from "./define";
import {
  accessFlagsSchema,
  expectedUpdatedAtSchema,
  filterTextSchema,
  groupIdInputSchema,
  groupRefSchema,
  idSchema,
  timestamp,
  timestampSchema,
  visibilitySchema,
} from "./shared";

/** Written out literally; `shared.test.ts` compares them with `@repo/db`. */
export const LICK_TECHNIQUES = [
  "slide",
  "hammer",
  "pull",
  "bend",
  "vibrato",
  "tie",
  "ghost",
  "string",
] as const;

export const LICK_FEELS = ["straight", "swing", "triplets"] as const;

const lickEventSchema = z
  .object({
    bar: z.number().int().min(1).describe("Bar number, from 1."),
    beat: z
      .number()
      .min(1)
      .describe(
        "Beat within the bar, from 1. Use fractions for offbeats: 1.5 is the 'and' of beat 1.",
      ),
    duration: z
      .string()
      .min(1)
      .max(4)
      .describe(
        "Note value: 1, 2, 4, 8, 16, 32 … ; append t for triplets, e.g. 8t.",
      ),
    string: z
      .number()
      .int()
      .min(1)
      .max(6)
      .optional()
      .describe("1 is the high E string, 6 the low E string."),
    fret: z.number().int().min(0).max(24).optional(),
    rest: z.boolean().optional().describe("A rest: omit string and fret."),
    technique: z.enum(LICK_TECHNIQUES).optional(),
    toFret: z
      .number()
      .int()
      .min(0)
      .max(24)
      .optional()
      .describe("Target fret for slide and bend."),
    ghost: z.boolean().optional(),
  })
  .passthrough();

const lickDataSchema = z
  .object({
    version: z.literal(1),
    meter: z
      .string()
      .max(10)
      .optional()
      .describe("Time signature, default 4/4."),
    feel: z.enum(LICK_FEELS).optional().describe("Default straight."),
    events: z
      .array(lickEventSchema)
      .max(2000)
      .describe("Notes and rests in time order."),
  })
  .describe(
    "The tablature. Each event is a note (string and fret) or a rest at a bar and beat.",
  );

const lickSummaryShape = {
  id: z.string(),
  title: z.string(),
  key: z.string().nullable(),
  description: z.string().nullable(),
  tags: z.array(z.string()),
  tuning: z.string().nullable(),
  visibility: visibilitySchema,
  group: groupRefSchema,
  meter: z.string(),
  feel: z.string(),
  eventCount: z.number().int(),
  ...accessFlagsSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
};

const lickDetailShape = {
  ...lickSummaryShape,
  data: z.object({
    version: z.literal(1),
    meter: z.string(),
    feel: z.string(),
    events: z.array(z.record(z.unknown())),
  }),
};

const lickWriteResultShape = {
  ...lickDetailShape,
  warnings: z
    .array(z.string())
    .describe(
      "Things the tab view cannot show exactly, e.g. a dotted note value.",
    ),
};

function serializeSummary(lick: LickSummary) {
  return {
    id: lick.id,
    title: lick.title,
    key: lick.key,
    description: lick.description,
    tags: lick.tags,
    tuning: lick.tuning,
    visibility: lick.visibility,
    group: lick.group,
    meter: lick.meter,
    feel: lick.feel,
    eventCount: lick.eventCount,
    isOwner: lick.isOwner,
    canEdit: lick.canEdit,
    canDelete: lick.canDelete,
    createdAt: timestamp(lick.createdAt),
    updatedAt: timestamp(lick.updatedAt),
  };
}

function serializeDetail(lick: LickDetail) {
  return { ...serializeSummary(lick), data: lick.data };
}

const listLicksTool = defineTool({
  name: "list-licks",
  scope: "licks:read",
  title: "List licks",
  description:
    "Lists the licks (short guitar phrases in tab) the user can see, newest first. Use get-lick for the notes.",
  inputSchema: {
    query: filterTextSchema
      .optional()
      .describe(
        "Case-insensitive text matched against title, description and key.",
      ),
    tag: filterTextSchema.optional().describe("Exact tag, e.g. blues."),
    ownedByMe: z.boolean().optional(),
    ...paginationInputSchema,
  },
  outputSchema: {
    licks: z.array(z.object(lickSummaryShape)),
    pageInfo: pageInfoSchema,
  },
  annotations: READ_ONLY_ANNOTATIONS,
  handler: async (args, session) => {
    const page = resolvePageRequest(args);
    const { licks, totalCount } = await listLicks(
      session.context,
      { query: args.query, tag: args.tag, ownedByMe: args.ownedByMe },
      page,
    );
    return toolSuccess(
      {
        licks: licks.map(serializeSummary),
        pageInfo: buildPageInfo(page, licks.length, totalCount),
      },
      `Fant ${totalCount} licks; viser ${licks.length}.`,
    );
  },
});

const getLickTool = defineTool({
  name: "get-lick",
  scope: "licks:read",
  title: "Get lick",
  description: "Returns one lick with its full tablature.",
  inputSchema: { lickId: idSchema },
  outputSchema: lickDetailShape,
  annotations: READ_ONLY_ANNOTATIONS,
  handler: async ({ lickId }, session) => {
    const lick = await getLick(session.context, lickId);
    return toolSuccess(
      serializeDetail(lick),
      `«${lick.title}»: ${lick.eventCount} noter og pauser i ${lick.meter}.`,
    );
  },
});

async function lickResult(
  session: McpSession,
  lickId: string,
  warnings: string[],
  summary: string,
) {
  const lick = await getLick(session.context, lickId);
  return {
    structuredContent: { ...serializeDetail(lick), warnings },
    summary:
      warnings.length > 0
        ? `${summary} Merknader: ${warnings.join("; ")}`
        : summary,
    resourceId: lick.id,
  };
}

const lickFieldsSchema = {
  key: z
    .string()
    .max(100)
    .nullable()
    .optional()
    .describe("Key as «<tonic> <mode>», e.g. «A aeolian»."),
  description: z.string().max(5000).nullable().optional(),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .optional()
    .describe("Short lowercase tags, e.g. blues, pentatonic, bebop."),
  tuning: z
    .string()
    .max(40)
    .nullable()
    .optional()
    .describe("Low to high, default EADGBE."),
};

const createLickTool = defineWriteTool({
  name: "create-lick",
  scope: "licks:write",
  resourceType: "lick",
  title: "Create lick",
  description:
    "Creates a lick from tablature, e.g. transcribed from a tab, notation or a description the user gives. Check list-licks first so it is not added twice.",
  inputSchema: {
    title: z.string().trim().min(1).max(200),
    ...lickFieldsSchema,
    data: lickDataSchema,
    visibility: visibilitySchema
      .optional()
      .describe("Defaults to private. Ask the user before sharing."),
    groupId: groupIdInputSchema,
  },
  outputSchema: lickWriteResultShape,
  annotations: CREATE_ANNOTATIONS,
  handler: async (args, session) => {
    const { id, warnings } = await createLick(session.context, args);
    return lickResult(session, id, warnings, "Opprettet licken.");
  },
});

const updateLickTool = defineWriteTool({
  name: "update-lick",
  scope: "licks:write",
  resourceType: "lick",
  title: "Update lick",
  description:
    "Changes a lick. Only the fields you send change; data replaces the whole tablature. Only the owner can change visibility.",
  inputSchema: {
    lickId: idSchema,
    title: z.string().trim().min(1).max(200).optional(),
    ...lickFieldsSchema,
    data: lickDataSchema.optional(),
    visibility: visibilitySchema.optional(),
    groupId: groupIdInputSchema,
    expectedUpdatedAt: expectedUpdatedAtSchema,
  },
  outputSchema: lickWriteResultShape,
  annotations: UPDATE_ANNOTATIONS,
  handler: async ({ lickId, ...input }, session) => {
    const { warnings } = await updateLick(session.context, lickId, input);
    return lickResult(session, lickId, warnings, "Oppdaterte licken.");
  },
});

const deleteLickTool = defineWriteTool({
  name: "delete-lick",
  scope: "licks:write",
  resourceType: "lick",
  title: "Delete lick",
  description:
    "Deletes a lick the user owns. Only for mistakes and duplicates, and only after the user has confirmed.",
  inputSchema: { lickId: idSchema },
  outputSchema: { deletedLickId: z.string() },
  annotations: DELETE_ANNOTATIONS,
  handler: async ({ lickId }, session) => {
    await deleteLick(session.context, lickId);
    return {
      structuredContent: { deletedLickId: lickId },
      summary: "Slettet licken.",
      resourceId: lickId,
    };
  },
});

export const lickTools = [listLicksTool, getLickTool];
export const lickWriteTools = [createLickTool, updateLickTool, deleteLickTool];
