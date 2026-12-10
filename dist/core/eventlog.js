import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, } from "node:fs";
import { dirname, join } from "node:path";
import { errorMessage, NervoError } from "./errors.js";
import { withFileLock } from "./lock.js";
import { resolveInsideProject } from "./paths.js";
import { signalSchema } from "./signal.js";
/** Rotate the active log when it grows past this size. */
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
/** How many rotated files to keep next to the active one (events.1.jsonl …). */
export const DEFAULT_KEEP = 3;
/** Path of the shared event log for a project: `.nervo/events.jsonl`. */
export function eventLogPath(projectRoot) {
    return resolveInsideProject(projectRoot, ".nervo/events.jsonl");
}
/**
 * Appends signals as JSON lines. Several processes (hooks, CLI, MCP server)
 * write to the same file, so each append and rotation runs under a lock file:
 * plain O_APPEND is not atomic on every filesystem (Windows drives under WSL
 * lose lines). Rotation renames files; readers detect it by inode.
 */
export class EventLogWriter {
    path;
    #maxBytes;
    #keep;
    constructor(path, opts = {}) {
        this.path = path;
        this.#maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
        this.#keep = opts.keep ?? DEFAULT_KEEP;
    }
    append(signal) {
        const line = `${JSON.stringify(signal)}\n`;
        try {
            mkdirSync(dirname(this.path), { recursive: true });
            withFileLock(this.path, () => {
                this.#rotateIfNeeded(Buffer.byteLength(line));
                appendFileSync(this.path, line, { encoding: "utf8", mode: 0o600 });
            });
        }
        catch (e) {
            throw new NervoError("IO_ERROR", `Could not write the event log: ${errorMessage(e)}`, {}, e);
        }
    }
    #rotateIfNeeded(incoming) {
        if (!existsSync(this.path))
            return;
        if (statSync(this.path).size + incoming <= this.#maxBytes)
            return;
        const rotated = (n) => this.path.replace(/\.jsonl$/, `.${n}.jsonl`);
        rmSync(rotated(this.#keep), { force: true });
        for (let n = this.#keep - 1; n >= 1; n--) {
            if (existsSync(rotated(n)))
                renameSync(rotated(n), rotated(n + 1));
        }
        if (this.#keep >= 1)
            renameSync(this.path, rotated(1));
        else
            rmSync(this.path, { force: true });
    }
}
/** Parses JSON lines, skipping anything that isn't a valid signal envelope. */
export function parseLines(text) {
    const signals = [];
    let skipped = 0;
    for (const line of text.split("\n")) {
        if (line.trim() === "")
            continue;
        try {
            const parsed = signalSchema.safeParse(JSON.parse(line));
            if (parsed.success)
                signals.push(parsed.data);
            else
                skipped++;
        }
        catch {
            skipped++;
        }
    }
    return { signals, skipped };
}
/** Reads the active log (not rotated files). Missing file means no signals. */
export function readEventLog(path) {
    if (!existsSync(path))
        return { signals: [], skipped: 0 };
    return parseLines(readFileSync(path, "utf8"));
}
/** Reads the last `n` valid signals of the active log. */
export function readLastSignals(path, n) {
    const { signals } = readEventLog(path);
    return signals.slice(Math.max(0, signals.length - n));
}
/**
 * Follows a log by byte offset. Call `poll()` to get signals appended since
 * the last call. Handles rotation (new inode or smaller file → start from 0) and
 * keeps a trailing half-written line for the next poll.
 */
export class EventLogTail {
    path;
    #offset = 0;
    #partial = "";
    #ino;
    constructor(path, fromEnd = false) {
        this.path = path;
        if (fromEnd && existsSync(path)) {
            const st = statSync(path);
            this.#offset = st.size;
            this.#ino = st.ino;
        }
    }
    poll() {
        if (!existsSync(this.path)) {
            this.#offset = 0;
            this.#partial = "";
            return [];
        }
        const st = statSync(this.path);
        const size = st.size;
        // Rotation replaces the file: a new inode or a smaller size means start over.
        if (st.ino !== this.#ino || size < this.#offset) {
            if (this.#ino !== undefined || size < this.#offset) {
                this.#offset = 0;
                this.#partial = "";
            }
            this.#ino = st.ino;
        }
        if (size === this.#offset)
            return [];
        const length = size - this.#offset;
        const buf = Buffer.alloc(length);
        const fd = openSync(this.path, "r");
        try {
            readSync(fd, buf, 0, length, this.#offset);
        }
        finally {
            closeSync(fd);
        }
        this.#offset = size;
        const text = this.#partial + buf.toString("utf8");
        const lastNewline = text.lastIndexOf("\n");
        this.#partial = text.slice(lastNewline + 1);
        return parseLines(text.slice(0, lastNewline + 1)).signals;
    }
}
/** Directory for large payloads referenced from signals. */
export function blobDir(projectRoot) {
    return join(resolveInsideProject(projectRoot, ".nervo"), "blobs");
}
//# sourceMappingURL=eventlog.js.map