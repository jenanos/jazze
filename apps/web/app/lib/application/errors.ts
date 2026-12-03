export const APPLICATION_ERROR_CODES = [
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "CONFLICT",
  "FORBIDDEN",
  "SCOPE_REQUIRED",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
] as const;

export type ApplicationErrorCode = (typeof APPLICATION_ERROR_CODES)[number];

export class ApplicationError extends Error {
  readonly code: ApplicationErrorCode;

  constructor(
    code: ApplicationErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ApplicationError";
    this.code = code;
  }
}

export class ApplicationUserNotFoundError extends ApplicationError {
  constructor() {
    super("FORBIDDEN", "Brukeren har ikke tilgang til applikasjonen.");
    this.name = "ApplicationUserNotFoundError";
  }
}

export function isApplicationError(error: unknown): error is ApplicationError {
  return error instanceof ApplicationError;
}
