import { randomUUID } from "node:crypto";

import { prisma } from "@repo/db";

import type { ApplicationContext } from "../context";
import { ApplicationError } from "../errors";
import {
  boundedList,
  isRecordNotFound,
  MAX_SEQUENCE_LENGTH,
  MAX_SHORT_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  requiredText,
  validationError,
} from "../mutations";

/**
 * Saved progressions are one shared library: the table has no owner, and the
 * progressions page shows every saved progression to everyone who may use the
 * page. Access is therefore the page itself, not a row rule.
 */

export type SavedProgression = {
  id: string;
  name: string;
  tonic: string;
  mode: string;
  sequence: string[];
  createdAt: Date;
};

export function assertProgressionsAccess(context: ApplicationContext) {
  if (!context.enabledPages.includes("progressions")) {
    throw new ApplicationError(
      "FORBIDDEN",
      "Du har ikke tilgang til progresjoner.",
    );
  }
}

export async function listSavedProgressions(
  context: ApplicationContext,
  page: { limit: number; offset: number },
): Promise<{ progressions: SavedProgression[]; totalCount: number }> {
  assertProgressionsAccess(context);

  const [progressions, totalCount] = await Promise.all([
    prisma.savedProgression.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: page.offset,
      take: page.limit,
    }),
    prisma.savedProgression.count(),
  ]);

  return { progressions, totalCount };
}

export async function listAllSavedProgressions(context: ApplicationContext) {
  assertProgressionsAccess(context);
  return prisma.savedProgression.findMany({ orderBy: { createdAt: "desc" } });
}

export type SaveProgressionInput = {
  name: string;
  tonic: string;
  mode: string;
  sequence: string[];
};

export async function saveProgression(
  context: ApplicationContext,
  input: SaveProgressionInput,
): Promise<SavedProgression> {
  assertProgressionsAccess(context);

  const sequence = boundedList(
    input.sequence.map((roman) => roman.trim()),
    "sequence",
    MAX_SEQUENCE_LENGTH,
  );
  if (sequence.length === 0 || sequence.some((roman) => !roman)) {
    validationError("sequence må ha minst ett trinn, og ingen tomme.");
  }

  return prisma.savedProgression.create({
    data: {
      id: randomUUID(),
      name: requiredText(input.name, "Navn", MAX_TITLE_LENGTH),
      tonic: requiredText(input.tonic, "Grunntone", 3),
      mode: requiredText(input.mode, "Modus", MAX_SHORT_TEXT_LENGTH),
      sequence,
    },
  });
}

export async function deleteSavedProgression(
  context: ApplicationContext,
  id: string,
): Promise<void> {
  assertProgressionsAccess(context);

  try {
    await prisma.savedProgression.delete({ where: { id } });
  } catch (error) {
    if (isRecordNotFound(error)) {
      throw new ApplicationError(
        "NOT_FOUND",
        "Fant ingen lagret progresjon med den ID-en.",
      );
    }
    throw error;
  }
}
