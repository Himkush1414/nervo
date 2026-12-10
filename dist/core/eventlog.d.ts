import { type Signal } from "./signal.js";
/** Rotate the active log when it grows past this size. */
export declare const DEFAULT_MAX_BYTES: number;
/** How many rotated files to keep next to the active one (events.1.jsonl …). */
export declare const DEFAULT_KEEP = 3;
export interface EventLogOptions {
    maxBytes?: number;
    keep?: number;
}
/** Path of the shared event log for a project: `.nervo/events.jsonl`. */
export declare function eventLogPath(projectRoot: string): string;
/**
 * Appends signals as JSON lines. Several processes (hooks, CLI, MCP server)
 * write to the same file, so each append and rotation runs under a lock file:
 * plain O_APPEND is not atomic on every filesystem (Windows drives under WSL
 * lose lines). Rotation renames files; readers detect it by inode.
 */
export declare class EventLogWriter {
    #private;
    readonly path: string;
    constructor(path: string, opts?: EventLogOptions);
    append(signal: Signal): void;
}
export interface ParsedLines {
    signals: Signal[];
    /** Lines that were not valid signals (corrupt or half-written). */
    skipped: number;
}
/** Parses JSON lines, skipping anything that isn't a valid signal envelope. */
export declare function parseLines(text: string): ParsedLines;
/** Reads the active log (not rotated files). Missing file means no signals. */
export declare function readEventLog(path: string): ParsedLines;
/** Reads the last `n` valid signals of the active log. */
export declare function readLastSignals(path: string, n: number): Signal[];
/**
 * Follows a log by byte offset. Call `poll()` to get signals appended since
 * the last call. Handles rotation (new inode or smaller file → start from 0) and
 * keeps a trailing half-written line for the next poll.
 */
export declare class EventLogTail {
    #private;
    readonly path: string;
    constructor(path: string, fromEnd?: boolean);
    poll(): Signal[];
}
/** Directory for large payloads referenced from signals. */
export declare function blobDir(projectRoot: string): string;
