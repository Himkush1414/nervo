import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { errorMessage, NervoError } from "../core/errors.js";
import { findProjectRoot, resolveInsideProject } from "../core/paths.js";
import type { CompiledCatalog } from "../memory/catalog.js";
import { configProblems, configSchema, type NervoConfig } from "../memory/schema.js";
import { matchesAny } from "./glob.js";
import { detectLang } from "./parse.js";
import { tokenInfo } from "./tokens.js";
import type { ProjectInfo } from "./types.js";

/** Folders never linted. */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".astro",
  ".nervo",
  "coverage",
  ".turbo",
  ".vercel",
  ".cache",
]);

export interface LoadedProject {
  root: string;
  config: NervoConfig;
  info: ProjectInfo;
  /** True when nervo.config.json exists. */
  hasConfig: boolean;
}

/** Reads nervo.config.json and design.tokens.json. Throws INVALID_CONFIG with every problem. */
export function loadProject(cwd: string, catalog: CompiledCatalog): LoadedProject {
  const root = findProjectRoot(cwd) ?? cwd;
  const configPath = join(root, "nervo.config.json");
  const hasConfig = existsSync(configPath);
  let config: NervoConfig;
  if (hasConfig) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(configPath, "utf8"));
    } catch (e) {
      throw new NervoError(
        "INVALID_CONFIG",
        `nervo.config.json isn't valid JSON: ${errorMessage(e)}`,
      );
    }
    const parsed = configSchema.safeParse(raw);
    if (!parsed.success) {
      const issues = parsed.error.issues.map(
        (i) => `${i.path.join(".") || "(root)"}: ${i.message}`,
      );
      throw new NervoError(
        "INVALID_CONFIG",
        `nervo.config.json has problems:\n- ${issues.join("\n- ")}`,
      );
    }
    config = parsed.data;
    const problems = configProblems(config, catalog.rules);
    if (problems.length > 0)
      throw new NervoError(
        "INVALID_CONFIG",
        `nervo.config.json has problems:\n- ${problems.join("\n- ")}`,
      );
  } else config = configSchema.parse({});

  let tokens: ProjectInfo["tokens"];
  const tokensPath = join(root, "design.tokens.json");
  if (existsSync(tokensPath)) {
    try {
      tokens = tokenInfo(JSON.parse(readFileSync(tokensPath, "utf8")));
    } catch {
      tokens = undefined; // The tokens check reports invalid JSON.
    }
  }
  return { root, config, info: { mode: config.mode, tokens }, hasConfig };
}

const toPosix = (p: string) => p.split(sep).join("/");

function walk(root: string, dir: string, out: string[]): void {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const abs = join(dir, name);
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(abs);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(root, abs, out);
    else if (st.isFile() && detectLang(name) !== undefined) out.push(toPosix(relative(root, abs)));
  }
}

/**
 * Lists project-relative files to lint. With explicit paths, lints those
 * (files or folders) inside the project. Without, uses the config include
 * and exclude lists, plus design.tokens.json.
 */
export function discoverFiles(project: LoadedProject, paths: string[]): string[] {
  const found = new Set<string>();
  if (paths.length > 0) {
    for (const p of paths) {
      const abs = resolveInsideProject(project.root, p);
      if (!existsSync(abs)) throw new NervoError("IO_ERROR", `No such file or folder: ${p}`);
      if (statSync(abs).isDirectory()) {
        const list: string[] = [];
        walk(project.root, abs, list);
        for (const f of list) found.add(f);
      } else found.add(toPosix(relative(project.root, abs)));
    }
  } else {
    const all: string[] = [];
    walk(project.root, project.root, all);
    for (const f of all) {
      if (f === "design.tokens.json" || matchesAny(f, project.config.include)) found.add(f);
    }
  }
  return [...found]
    .filter((f) => detectLang(f) !== undefined && !matchesAny(f, project.config.exclude))
    .sort();
}
