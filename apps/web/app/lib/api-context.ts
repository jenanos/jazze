import { NextResponse } from "next/server";
import { ZodError } from "zod";

import {
  getApplicationContext,
  type ApplicationContext,
} from "./application/context";
import { isApplicationError } from "./application/errors";
import { auth } from "./auth";

/**
 * Adapter between the web API routes and the application services: the
 * routes resolve the signed-in user's context here, call a service, and map
 * its errors to HTTP. MCP tools call the same services with a context built
 * from the access token instead.
 */

export async function requireRequestContext(): Promise<
  | { ok: true; context: ApplicationContext }
  | { ok: false; response: NextResponse }
> {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  try {
    return { ok: true, context: await getApplicationContext(session.user.id) };
  } catch (error) {
    return { ok: false, response: errorResponse(error, "Unauthorized") };
  }
}

const STATUS_BY_CODE = {
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  CONFLICT: 409,
  FORBIDDEN: 403,
  SCOPE_REQUIRED: 403,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
} as const;

export function errorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Invalid request body", issues: error.issues },
      { status: 400 },
    );
  }

  if (isApplicationError(error)) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: STATUS_BY_CODE[error.code] },
    );
  }

  console.error(fallbackMessage, error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
