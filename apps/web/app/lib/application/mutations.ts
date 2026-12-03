import { Prisma } from "@repo/db";

import { ApplicationError } from "./errors";

/**
 * Shared bounds for every write, for the web app and MCP alike. The API routes
 * and MCP tools are public entry points where TypeScript types prove nothing,
 * so the services check lengths and counts themselves.
 */
export const MAX_TITLE_LENGTH = 200;
export const MAX_SHORT_TEXT_LENGTH = 100;
export const MAX_TEXT_LENGTH = 5_000;
export const MAX_LINE_LENGTH = 1_000;
export const MAX_LINES_PER_SECTION = 64;
export const MAX_SECTIONS_PER_SONG = 50;
export const MAX_ARRANGEMENT_LENGTH = 200;
export const MAX_TAGS = 20;
export const MAX_LICK_EVENTS = 2_000;
export const MAX_SEQUENCE_LENGTH = 64;

export function validationError(message: string): never {
  throw new ApplicationError("VALIDATION_ERROR", message);
}

export function requiredText(value: string, field: string, max: number) {
  const trimmed = value.trim();
  if (!trimmed) validationError(`${field} kan ikke være tomt.`);
  if (trimmed.length > max) {
    validationError(`${field} kan være maks ${max} tegn.`);
  }
  return trimmed;
}

/** Empty and whitespace-only text is stored as null, as the web forms do. */
export function optionalText(
  value: string | null | undefined,
  field: string,
  max: number,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length > max) {
    validationError(`${field} kan være maks ${max} tegn.`);
  }
  return trimmed || null;
}

export function boundedList<T>(list: T[], field: string, max: number): T[] {
  if (list.length > max) {
    validationError(`${field} kan ha maks ${max} elementer.`);
  }
  return list;
}

export function parseExpectedUpdatedAt(value: string | undefined) {
  if (value === undefined) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    validationError("expectedUpdatedAt må være et ISO 8601-tidspunkt.");
  }
  return parsed;
}

/**
 * Optimistic concurrency. A client that read the row before passes the
 * `updatedAt` it saw; if someone changed the row since, the write is refused
 * instead of overwriting their change.
 */
export function assertNotStale(current: Date, expected: Date | undefined) {
  if (expected && current.getTime() !== expected.getTime()) {
    throw new ApplicationError(
      "CONFLICT",
      "Dataene er endret siden du leste dem. Les på nytt og prøv igjen.",
    );
  }
}

export function isRecordNotFound(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  );
}

/**
 * Runs a write whose `where` carries both the id and the authorization (and,
 * for updates, the `updatedAt` that was checked). Prisma reports a row that no
 * longer matches as P2025, which here means another write got there first.
 */
export async function guardedWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isRecordNotFound(error)) {
      throw new ApplicationError(
        "CONFLICT",
        "Dataene ble endret samtidig. Les på nytt og prøv igjen.",
      );
    }
    throw error;
  }
}
