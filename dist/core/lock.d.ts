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
export declare function withFileLock<T>(path: string, fn: () => T, opts?: LockOptions): T;
