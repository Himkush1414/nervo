/**
 * Every error code Nervo can raise. A fixed list keeps messages, docs and
 * the nerve map's pain signals consistent.
 */
export const ERROR_CODES = [
  "INVALID_SIGNAL",
  "UNKNOWN_NERVE",
  "INVALID_PAYLOAD",
  "PATH_OUTSIDE_PROJECT",
  "PROJECT_NOT_FOUND",
  "INVALID_CONFIG",
  "INVALID_CATALOG",
  "IO_ERROR",
  "CHECK_FAILED",
  "NOT_IMPLEMENTED",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** An error with a stable code and a message written for humans. */
export class NervoError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "NervoError";
    this.code = code;
    this.details = details;
  }
}

/** Narrows an unknown thrown value to a NervoError, optionally of one code. */
export function isNervoError(value: unknown, code?: ErrorCode): value is NervoError {
  return value instanceof NervoError && (code === undefined || value.code === code);
}

/** Turns any thrown value into a short message that is safe to show. */
export function errorMessage(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === "string") return value;
  return "Unknown error";
}
