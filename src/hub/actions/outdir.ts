import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { NervoError } from "../../core/errors.js";

/**
 * Where limbs may write (security plan S3): one output folder inside the
 * project, `.nervo/out` by default (gitignored by nervo init), or the
 * project-relative `outputDir` in `.nervo/config.json`. Paths are resolved,
 * `..` and absolute paths are refused, and no part of the path may be a
 * symlink, so a write can't land outside the folder.
 */

const inside = (base: string, p: string) => {
  const rel = relative(base, p);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
};

export function outputDir(root: string): string {
  const realRoot = realpathSync(root);
  let configured = ".nervo/out";
  const cfg = join(realRoot, ".nervo", "config.json");
  if (existsSync(cfg)) {
    try {
      const v = (JSON.parse(readFileSync(cfg, "utf8")) as { outputDir?: unknown }).outputDir;
      if (typeof v === "string" && v.trim()) configured = v.trim();
    } catch {
      throw new NervoError("INVALID_CONFIG", ".nervo/config.json is not valid JSON");
    }
  }
  if (isAbsolute(configured) || configured.split(/[\\/]/).includes(".."))
    throw new NervoError(
      "PATH_OUTSIDE_PROJECT",
      `outputDir must be a folder inside the project: ${configured}`,
    );
  const dir = resolve(realRoot, configured);
  if (!inside(realRoot, dir) || dir === realRoot)
    throw new NervoError(
      "PATH_OUTSIDE_PROJECT",
      `outputDir must be inside the project: ${configured}`,
    );
  // No symlinked folder between the project and the output folder (a linked .nervo or out).
  let at = realRoot;
  for (const part of relative(realRoot, dir).split(sep)) {
    at = join(at, part);
    if (existsSync(at) && lstatSync(at).isSymbolicLink())
      throw new NervoError(
        "PATH_OUTSIDE_PROJECT",
        `outputDir goes through a symlink: ${configured}`,
      );
  }
  return dir;
}

/**
 * `rel` inside `base`, checked: plain names only (letters, digits, . _ -),
 * no `..`, and no existing part of the path is a symlink.
 */
export function safeOutPath(base: string, rel: string): string {
  const parts = rel.split("/");
  if (parts.some((p) => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(p) || p === "..")) {
    throw new NervoError("PATH_OUTSIDE_PROJECT", `Not a plain output path: ${rel}`);
  }
  const target = resolve(base, ...parts);
  if (!inside(base, target))
    throw new NervoError("PATH_OUTSIDE_PROJECT", `Outside the output folder: ${rel}`);
  // Check the output folder's own parents up from the project too (a symlinked .nervo/out).
  let at = base;
  for (const p of ["", ...parts]) {
    at = p ? join(at, p) : at;
    if (existsSync(at) && lstatSync(at).isSymbolicLink())
      throw new NervoError("PATH_OUTSIDE_PROJECT", `Refusing to write through a symlink: ${rel}`);
  }
  return target;
}
