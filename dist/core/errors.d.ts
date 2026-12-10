/**
 * Every error code Nervo can raise. A fixed list keeps messages, docs and
 * the nerve map's pain signals consistent.
 */
export declare const ERROR_CODES: readonly ["INVALID_SIGNAL", "UNKNOWN_NERVE", "INVALID_PAYLOAD", "PATH_OUTSIDE_PROJECT", "PROJECT_NOT_FOUND", "INVALID_CONFIG", "INVALID_CATALOG", "IO_ERROR", "CHECK_FAILED", "NOT_IMPLEMENTED"];
export type ErrorCode = (typeof ERROR_CODES)[number];
/** An error with a stable code and a message written for humans. */
export declare class NervoError extends Error {
    readonly code: ErrorCode;
    readonly details: Record<string, unknown> | undefined;
    constructor(code: ErrorCode, message: string, details?: Record<string, unknown>, cause?: unknown);
}
/** Narrows an unknown thrown value to a NervoError, optionally of one code. */
export declare function isNervoError(value: unknown, code?: ErrorCode): value is NervoError;
/** Turns any thrown value into a short message that is safe to show. */
export declare function errorMessage(value: unknown): string;
