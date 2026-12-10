import { randomBytes } from "node:crypto";
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { NervoError } from "../core/errors.js";
import { PACKAGE_ROOT } from "../core/pkg.js";
import { projectBus } from "../core/project-bus.js";
import { MODES, type Mode, modeSchema } from "../memory/schema.js";
import { initProject } from "./init.js";

/**
 * `nervo new <template> <dir>`: copies a scaffold into a new folder. The copy
 * is built in a temporary sibling folder and renamed into place at the end,
 * so a failure never leaves a half-written project. Refuses a folder that
 * already has files in it.
 */

export const SCAFFOLD_DIR = join(PACKAGE_ROOT, "scaffolds");

const metaSchema = z.object({
  description: z.string().min(10),
  mode: modeSchema,
  /** Shown after creation, e.g. "npm install && npm run dev". */
  start: z.string().min(1),
});
export type ScaffoldMeta = z.infer<typeof metaSchema>;

export interface ScaffoldInfo extends ScaffoldMeta {
  name: string;
}

export function listScaffolds(dir = SCAFFOLD_DIR): ScaffoldInfo[] {
  return readdirSync(dir)
    .filter((n) => !n.startsWith("_") && existsSync(join(dir, n, "scaffold.json")))
    .sort()
    .map((name) => ({
      name,
      ...metaSchema.parse(JSON.parse(readFileSync(join(dir, name, "scaffold.json"), "utf8"))),
    }));
}

/** An npm-safe package name from a folder name. */
export function packageName(folder: string): string {
  const name = folder
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[-]+$/g, "")
    .slice(0, 214);
  return name || "my-site";
}

export interface NewOptions {
  template: string;
  /** Target folder, absolute or relative to cwd. */
  dir: string;
  cwd: string;
  mode?: Mode;
  /** Where scaffolds live (tests). */
  scaffoldDir?: string;
}

export interface NewResult {
  root: string;
  template: string;
  mode: Mode;
  files: string[];
  start: string;
  durationMs: number;
}

function walkFiles(dir: string, base = dir, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walkFiles(abs, base, out);
    else out.push(relative(base, abs).split(sep).join("/"));
  }
  return out;
}

/** Applies {{name}} and {{mode}} to *.tmpl files and renames _gitignore. */
function finishFiles(root: string, vars: Record<string, string>): void {
  for (const rel of walkFiles(root)) {
    const abs = join(root, rel);
    if (rel.endsWith(".tmpl")) {
      const text = readFileSync(abs, "utf8").replace(
        /\{\{(\w+)\}\}/g,
        (m, k: string) => vars[k] ?? m,
      );
      writeFileSync(abs.slice(0, -".tmpl".length), text);
      rmSync(abs);
    }
  }
  for (const rel of walkFiles(root)) {
    if (basename(rel) === "_gitignore")
      renameSync(join(root, rel), join(root, dirname(rel), ".gitignore"));
  }
}

export function newProject(opts: NewOptions): NewResult {
  const started = performance.now();
  const scaffolds = opts.scaffoldDir ?? SCAFFOLD_DIR;
  const available = listScaffolds(scaffolds);
  const meta = available.find((s) => s.name === opts.template);
  if (!meta) {
    throw new NervoError(
      "INVALID_PAYLOAD",
      `No scaffold "${opts.template}". Available: ${available.map((s) => s.name).join(", ")}`,
    );
  }
  if (opts.mode !== undefined && !(MODES as readonly string[]).includes(opts.mode)) {
    throw new NervoError("INVALID_PAYLOAD", `Unknown mode "${opts.mode}"`);
  }
  const root = resolve(opts.cwd, opts.dir);
  if (existsSync(root)) {
    if (!statSync(root).isDirectory())
      throw new NervoError("IO_ERROR", `${opts.dir} exists and is not a folder`);
    if (readdirSync(root).length > 0) {
      throw new NervoError(
        "IO_ERROR",
        `${opts.dir} is not empty. Nervo only creates projects in new or empty folders.`,
      );
    }
  }
  if (!existsSync(dirname(root)))
    throw new NervoError("IO_ERROR", `Parent folder of ${opts.dir} does not exist`);

  const mode = opts.mode ?? meta.mode;
  const tmp = `${root}.nervo-tmp-${randomBytes(4).toString("hex")}`;
  try {
    cpSync(join(scaffolds, opts.template), tmp, {
      recursive: true,
      filter: (src) => basename(src) !== "scaffold.json",
    });
    finishFiles(tmp, { name: packageName(basename(root)), mode });
    initProject({ root: tmp, mode });
    if (existsSync(root)) rmdirSync(root); // empty, checked above
    renameSync(tmp, root);
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  const files = walkFiles(root).filter((f) => !f.startsWith(".nervo/"));
  const durationMs = Math.round(performance.now() - started);
  projectBus(root, "motor.scaffold").emit("scaffold.done", "motor.scaffold", {
    template: opts.template,
    files: files.slice(0, 200),
    durationMs,
  });
  return { root, template: opts.template, mode, files, start: meta.start, durationMs };
}
