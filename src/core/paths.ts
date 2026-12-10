import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { NervoError } from "./errors.js";

/** Files whose presence marks a folder as a project root, checked in this order. */
const ROOT_MARKERS = ["nervo.config.json", "package.json", ".git"] as const;

/**
 * Walks up from `start` to the nearest folder holding a project marker.
 * Returns undefined when it reaches the filesystem root without one.
 */
export function findProjectRoot(start: string = process.cwd()): string | undefined {
  let dir = resolve(start);
  for (;;) {
    if (ROOT_MARKERS.some((m) => existsSync(join(dir, m)))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/** Like findProjectRoot, but throws a clear error when there is no project. */
export function requireProjectRoot(start: string = process.cwd()): string {
  const root = findProjectRoot(start);
  if (!root) {
    throw new NervoError(
      "PROJECT_NOT_FOUND",
      `No project found from ${start}. Run Nervo inside a folder with package.json, .git or nervo.config.json.`,
    );
  }
  return root;
}

function realOrSelf(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    // The path may not exist yet (a file about to be written): resolve its parent instead.
    const parent = dirname(p);
    if (parent === p) return p;
    return join(realOrSelf(parent), p.slice(parent.length + 1));
  }
}

function isWithin(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/**
 * Resolves `p` against the project root and guarantees the result stays inside
 * it, following symlinks. Every file Nervo reads or writes for a project goes
 * through this, so `..`, absolute paths and symlinks can't escape the project.
 */
export function resolveInsideProject(root: string, p: string): string {
  const realRoot = realOrSelf(resolve(root));
  const target = resolve(realRoot, p);
  const realTarget = realOrSelf(target);
  if (!isWithin(realRoot, target) || !isWithin(realRoot, realTarget)) {
    throw new NervoError("PATH_OUTSIDE_PROJECT", `Path is outside the project: ${p}`, { path: p });
  }
  return realTarget;
}

/** Project-relative path with forward slashes, for logs and signals (never absolute). */
export function toProjectRelative(root: string, p: string): string {
  const abs = resolveInsideProject(root, p);
  const rel = relative(realOrSelf(resolve(root)), abs);
  return rel === "" ? "." : rel.split(sep).join("/");
}
