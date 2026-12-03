import { lickDataSchema, prisma, type Prisma } from "@repo/db";
import { validateLickData, type LickData } from "@repo/theory";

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
import { ApplicationError } from "../errors";
import {
  assertNotStale,
  boundedList,
  guardedWrite,
  MAX_LICK_EVENTS,
  MAX_SHORT_TEXT_LENGTH,
  MAX_TAGS,
  MAX_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  optionalText,
  parseExpectedUpdatedAt,
  requiredText,
  validationError,
} from "../mutations";

/**
 * Read and write services for licks (short tablature phrases). Same
 * visibility rules as songs; the tablature itself is the `data` document,
 * validated with the same schema as the web editor's API.
 */

export type LickDataDocument = {
  version: 1;
  meter: string;
  feel: "straight" | "swing" | "triplets";
  events: Array<Record<string, unknown>>;
};

export type LickSummary = {
  id: string;
  title: string;
  key: string | null;
  description: string | null;
  tags: string[];
  tuning: string | null;
  visibility: Visibility;
  group: { id: string; name: string } | null;
  meter: string;
  feel: string;
  eventCount: number;
  isOwner: boolean;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type LickDetail = LickSummary & { data: LickDataDocument };

const lickSelect = {
  id: true,
  title: true,
  key: true,
  description: true,
  tags: true,
  tuning: true,
  data: true,
  visibility: true,
  userId: true,
  groupId: true,
  createdAt: true,
  updatedAt: true,
  group: { select: { id: true, name: true } },
} satisfies Prisma.LickSelect;

type LickRow = Prisma.LickGetPayload<{ select: typeof lickSelect }>;

/** Stored documents predate the schema in places; read them leniently. */
function readData(value: Prisma.JsonValue): LickDataDocument {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const feel = record.feel === "triplet" ? "triplets" : record.feel;

  return {
    version: 1,
    meter: typeof record.meter === "string" ? record.meter : "4/4",
    feel:
      feel === "swing" || feel === "triplets" || feel === "straight"
        ? feel
        : "straight",
    events: Array.isArray(record.events)
      ? (record.events.filter(
          (event) => event && typeof event === "object",
        ) as Array<Record<string, unknown>>)
      : [],
  };
}

function toSummary(context: ApplicationContext, row: LickRow): LickSummary {
  const data = readData(row.data);
  return {
    id: row.id,
    title: row.title,
    key: row.key,
    description: row.description,
    tags: row.tags ?? [],
    tuning: row.tuning,
    visibility: (row.visibility as Visibility) ?? "private",
    group: row.group ? { id: row.group.id, name: row.group.name } : null,
    meter: data.meter,
    feel: data.feel,
    eventCount: data.events.length,
    isOwner: row.userId === context.userId,
    canEdit: canEdit(context, row),
    canDelete: canManage(context, row),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export type LickListFilter = {
  query?: string;
  tag?: string;
  ownedByMe?: boolean;
};

export async function listLicks(
  context: ApplicationContext,
  filter: LickListFilter,
  page: { limit: number; offset: number },
): Promise<{ licks: LickSummary[]; totalCount: number }> {
  const and: Prisma.LickWhereInput[] = [visibleWhere(context)];
  if (filter.query) {
    and.push({
      OR: [
        { title: { contains: filter.query, mode: "insensitive" } },
        { description: { contains: filter.query, mode: "insensitive" } },
        { key: { contains: filter.query, mode: "insensitive" } },
      ],
    });
  }
  if (filter.tag) and.push({ tags: { has: filter.tag } });
  if (filter.ownedByMe) and.push({ userId: context.userId });
  const where: Prisma.LickWhereInput = { AND: and };

  const [rows, totalCount] = await Promise.all([
    prisma.lick.findMany({
      where,
      select: lickSelect,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: page.offset,
      take: page.limit,
    }),
    prisma.lick.count({ where }),
  ]);

  return { licks: rows.map((row) => toSummary(context, row)), totalCount };
}

export async function getLick(
  context: ApplicationContext,
  lickId: string,
): Promise<LickDetail> {
  const row = await prisma.lick.findFirst({
    where: { AND: [{ id: lickId }, visibleWhere(context)] },
    select: lickSelect,
  });
  if (!row) {
    throw new ApplicationError("NOT_FOUND", "Fant ingen lick med den ID-en.");
  }
  return { ...toSummary(context, row), data: readData(row.data) };
}

/**
 * Validates the tablature with the API's schema, then with the renderer's own
 * checks. Renderer findings that would not break the lick (a dotted duration
 * drawn without the dot) come back as warnings instead of errors.
 */
function normalizeData(data: unknown): {
  data: Prisma.InputJsonValue;
  warnings: string[];
} {
  const parsed = lickDataSchema.safeParse(data);
  if (!parsed.success) {
    validationError(
      parsed.error.issues
        .map((issue) => `data.${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    );
  }
  boundedList(parsed.data.events, "data.events", MAX_LICK_EVENTS);

  const findings = validateLickData(parsed.data as LickData);
  const errors = findings.filter((finding) => !finding.includes("dotted"));
  if (errors.length > 0) validationError(errors.join("; "));

  return {
    data: parsed.data as Prisma.InputJsonValue,
    warnings: findings.filter((finding) => finding.includes("dotted")),
  };
}

function normalizeTags(tags: string[] | undefined) {
  if (tags === undefined) return undefined;
  const list = boundedList(tags, "tags", MAX_TAGS).map((tag) =>
    requiredText(tag, "tag", 40),
  );
  return [...new Set(list)];
}

export type CreateLickInput = {
  title: string;
  key?: string | null;
  description?: string | null;
  tags?: string[];
  tuning?: string | null;
  data: unknown;
  visibility?: Visibility;
  groupId?: string | null;
};

export async function createLick(
  context: ApplicationContext,
  input: CreateLickInput,
): Promise<{ id: string; warnings: string[] }> {
  const { data, warnings } = normalizeData(input.data);
  const { visibility, groupId } = await resolveVisibility(
    context,
    input.visibility ?? "private",
    input.groupId,
  );

  const lick = await prisma.lick.create({
    data: {
      title: requiredText(input.title, "Tittel", MAX_TITLE_LENGTH),
      key: optionalText(input.key, "Toneart", MAX_SHORT_TEXT_LENGTH) ?? null,
      description:
        optionalText(input.description, "Beskrivelse", MAX_TEXT_LENGTH) ?? null,
      tags: normalizeTags(input.tags) ?? [],
      tuning: optionalText(input.tuning, "Stemming", 40) ?? null,
      data,
      visibility,
      userId: context.userId,
      groupId,
    },
    select: { id: true },
  });

  return { id: lick.id, warnings };
}

export type UpdateLickInput = {
  title?: string;
  key?: string | null;
  description?: string | null;
  tags?: string[];
  tuning?: string | null;
  data?: unknown;
  visibility?: Visibility;
  groupId?: string | null;
  expectedUpdatedAt?: string;
};

export async function updateLick(
  context: ApplicationContext,
  lickId: string,
  input: UpdateLickInput,
): Promise<{ warnings: string[] }> {
  const expected = parseExpectedUpdatedAt(input.expectedUpdatedAt);
  const update: Prisma.LickUpdateInput = {};
  let warnings: string[] = [];

  if (input.title !== undefined) {
    update.title = requiredText(input.title, "Tittel", MAX_TITLE_LENGTH);
  }
  if (input.key !== undefined) {
    update.key = optionalText(input.key, "Toneart", MAX_SHORT_TEXT_LENGTH);
  }
  if (input.description !== undefined) {
    update.description = optionalText(
      input.description,
      "Beskrivelse",
      MAX_TEXT_LENGTH,
    );
  }
  if (input.tags !== undefined) update.tags = normalizeTags(input.tags);
  if (input.tuning !== undefined) {
    update.tuning = optionalText(input.tuning, "Stemming", 40);
  }
  if (input.data !== undefined) {
    const normalized = normalizeData(input.data);
    update.data = normalized.data;
    warnings = normalized.warnings;
  }

  await prisma.$transaction(async (tx) => {
    const lick = await tx.lick.findFirst({
      where: { AND: [{ id: lickId }, visibleWhere(context)] },
      select: {
        id: true,
        userId: true,
        visibility: true,
        groupId: true,
        updatedAt: true,
      },
    });
    if (!lick) {
      throw new ApplicationError("NOT_FOUND", "Fant ingen lick med den ID-en.");
    }
    if (!canEdit(context, lick)) {
      throw new ApplicationError(
        "FORBIDDEN",
        "Du kan se denne licken, men ikke endre den.",
      );
    }
    assertNotStale(lick.updatedAt, expected);

    const nextVisibility = input.visibility ?? lick.visibility;
    const nextGroupId =
      input.groupId !== undefined
        ? input.groupId
        : input.visibility !== undefined && input.visibility !== "group"
          ? null
          : lick.groupId;

    if (nextVisibility !== lick.visibility || nextGroupId !== lick.groupId) {
      if (!canManage(context, lick)) {
        throw new ApplicationError(
          "FORBIDDEN",
          "Bare eieren kan endre hvem som ser licken.",
        );
      }
      if (!isVisibility(nextVisibility)) validationError("Ugyldig synlighet.");
      const resolved = await resolveVisibility(
        context,
        nextVisibility,
        nextGroupId,
      );
      update.visibility = resolved.visibility;
      update.group = resolved.groupId
        ? { connect: { id: resolved.groupId } }
        : { disconnect: true };
    }

    await guardedWrite(() =>
      tx.lick.update({
        where: { id: lick.id, updatedAt: lick.updatedAt },
        data: update,
      }),
    );
  });

  return { warnings };
}

export async function deleteLick(
  context: ApplicationContext,
  lickId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const lick = await tx.lick.findFirst({
      where: { AND: [{ id: lickId }, visibleWhere(context)] },
      select: { id: true, userId: true, visibility: true, groupId: true },
    });
    if (!lick) {
      throw new ApplicationError("NOT_FOUND", "Fant ingen lick med den ID-en.");
    }
    if (!canManage(context, lick)) {
      throw new ApplicationError("FORBIDDEN", "Bare eieren kan slette licken.");
    }
    await guardedWrite(() =>
      tx.lick.delete({ where: { id: lick.id, ...ownerWhere(context) } }),
    );
  });
}
