import { closeSync, openSync, rmSync, statSync, writeSync } from "node:fs";
import { NervoError } from "./errors.js";

const sleepCell = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  Atomics.wait(sleepCell, 0, 0, ms);
}

export interface LockOptions {
  /** Give up after this long. */
  timeoutMs?: number;
  /** A lock older than this is assumed left behind by a crashed process. */
  staleMs?: number;
}

/**
 * Runs `fn` while holding an exclusive lock file (`<path>.lock`, created with
 * O_EXCL). Needed because appends from several processes are not atomic on
 * every filesystem: on Windows drives mounted in WSL, concurrent O_APPEND
 * writes overwrite each other and lines are lost.
 */
export function withFileLock<T>(path: string, fn: () => T, opts: LockOptions = {}): T {
  const lockPath = `${path}.lock`;
  const timeoutMs = opts.timeoutMs ?? 5000;
  const staleMs = opts.staleMs ?? 10_000;
  const deadline = Date.now() + timeoutMs;
  let wait = 1;
  let fd: number | undefined;
  while (fd === undefined) {
    try {
      fd = openSync(lockPath, "wx", 0o600);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      try {
        if (Date.now() - statSync(lockPath).mtimeMs > staleMs) rmSync(lockPath, { force: true });
      } catch {
        // The holder released it between our open and stat: just retry.
      }
      if (Date.now() > deadline) {
        throw new NervoError("IO_ERROR", `Timed out waiting for lock ${lockPath}`, { lockPath });
      }
      sleepSync(wait);
      wait = Math.min(wait * 2, 20);
    }
  }
  try {
    writeSync(fd, String(process.pid));
    return fn();
  } finally {
    closeSync(fd);
    rmSync(lockPath, { force: true });
  }
}
