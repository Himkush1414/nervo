/**
 * Walks up from `start` to the nearest folder holding a project marker.
 * Returns undefined when it reaches the filesystem root without one.
 */
export declare function findProjectRoot(start?: string): string | undefined;
/** Like findProjectRoot, but throws a clear error when there is no project. */
export declare function requireProjectRoot(start?: string): string;
/**
 * Resolves `p` against the project root and guarantees the result stays inside
 * it, following symlinks. Every file Nervo reads or writes for a project goes
 * through this, so `..`, absolute paths and symlinks can't escape the project.
 */
export declare function resolveInsideProject(root: string, p: string): string;
/** Project-relative path with forward slashes, for logs and signals (never absolute). */
export declare function toProjectRelative(root: string, p: string): string;
