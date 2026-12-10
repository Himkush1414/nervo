/**
 * Creates ULIDs that sort by creation time, even several in the same
 * millisecond: within one millisecond the random part is incremented, so
 * signals from one process keep their order in the event log.
 */
export declare function createUlidFactory(now?: () => number): () => string;
/** Default process-wide ULID generator. */
export declare const ulid: () => string;
/** Reads the creation time (ms since epoch) back out of a ULID. */
export declare function ulidTime(id: string): number;
/** True when the string has the shape of a ULID. */
export declare function isUlid(id: string): boolean;
