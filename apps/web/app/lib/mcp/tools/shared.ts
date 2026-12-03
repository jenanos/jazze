import { z } from "zod";

import { VISIBILITIES } from "../../application/access";
import { MCP_MAX_FILTER_LENGTH } from "../constants";

/**
 * Schemas shared by the tool contracts. Enum values are written out as
 * literals so that a change in the app cannot silently change a published
 * tool contract; `shared.test.ts` compares them with the app's own lists.
 */

export { VISIBILITIES };

export const idSchema = z.string().trim().min(1).max(200);

export const filterTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(MCP_MAX_FILTER_LENGTH);

export const timestampSchema = z
  .string()
  .describe("ISO 8601 timestamp in UTC.");

export function timestamp(value: Date) {
  return value.toISOString();
}

export const visibilitySchema = z
  .enum(VISIBILITIES)
  .describe(
    "Who can see it: private (only the owner), group (members of groupId) or shared (everyone who uses Jazze).",
  );

export const groupIdInputSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .nullable()
  .optional()
  .describe(
    "Group to share with, from list-groups. Required when visibility is group; ignored otherwise.",
  );

export const groupRefSchema = z
  .object({ id: z.string(), name: z.string() })
  .nullable()
  .describe("The group it is shared with, when visibility is group.");

export const expectedUpdatedAtSchema = z
  .string()
  .datetime({ offset: true })
  .optional()
  .describe(
    "updatedAt from your last read. When given and the data changed since, the call fails with CONFLICT instead of overwriting.",
  );

export const accessFlagsSchema = {
  isOwner: z.boolean().describe("The token's user owns it."),
  canEdit: z
    .boolean()
    .describe("The token's user may change it (owner, admin or group member)."),
  canDelete: z
    .boolean()
    .describe(
      "The token's user may delete it and change who can see it (owner or admin).",
    ),
};
