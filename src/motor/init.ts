import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../core/pkg.js";
import { projectBus } from "../core/project-bus.js";
import { MODES, type Mode } from "../memory/schema.js";

/**
 * `nervo init`: adds Nervo's files to a project. Never overwrites a file
 * (writes use the "wx" flag, so even a race can't clobber one), never
 * touches anything outside the project, and never edits Claude Code's
 * settings: the user installs the plugin themselves.
 */

export const FRAMEWORKS = ["next", "astro", "vite", "static", "other"] as const;
export type Framework = (typeof FRAMEWORKS)[number];

export interface InitOptions {
  root: string;
  mode?: Mode;
  dryRun?: boolean;
}

export interface InitResult {
  root: string;
  framework: Framework;
  mode: Mode;
  created: string[];
  skipped: string[];
  gitignore: "created" | "added" | "present";
  /** Things the user should know, e.g. that --mode was ignored. */
  notes: string[];
}

const TEMPLATE_DIR = join(PACKAGE_ROOT, "scaffolds", "_init");
const SCHEMA_URL =
  "https://raw.githubusercontent.com/Himkush1414/nervo/main/schemas/config.schema.json";

/** Guesses the framework from package.json, to pick sensible include globs. */
export function detectFramework(root: string): Framework {
  const pkgPath = join(root, "package.json");
  if (!existsSync(pkgPath)) return "static";
  let deps: Record<string, unknown> = {};
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as Record<
      string,
      Record<string, unknown> | undefined
    >;
    deps = { ...pkg.dependencies, ...pkg.devDependencies };
  } catch {
    return "other";
  }
  if ("next" in deps) return "next";
  if ("astro" in deps) return "astro";
  if ("vite" in deps) return "vite";
  return Object.keys(deps).length === 0 ? "static" : "other";
}

export function includeFor(framework: Framework): string[] {
  switch (framework) {
    case "next":
      return ["app/**", "src/**", "components/**", "pages/**"];
    case "astro":
      return ["src/**"];
    case "vite":
      return ["src/**", "index.html"];
    case "static":
      return ["**/*.html", "**/*.css"];
    default:
      return ["src/**", "app/**", "pages/**", "components/**", "*.html"];
  }
}

function configText(framework: Framework, mode: Mode): string {
  const config = {
    $schema: SCHEMA_URL,
    mode,
    include: includeFor(framework),
    exclude: [],
    rules: {},
  };
  return `${JSON.stringify(config, null, 2)}\n`;
}

function existingMode(root: string): Mode | undefined {
  try {
    const v = JSON.parse(readFileSync(join(root, "nervo.config.json"), "utf8")) as {
      mode?: unknown;
    };
    return (MODES as readonly unknown[]).includes(v.mode) ? (v.mode as Mode) : undefined;
  } catch {
    return undefined;
  }
}

/** True when a .gitignore line already ignores .nervo/. */
function ignoresNervo(text: string): boolean {
  return text.split(/\r?\n/).some((l) => /^\/?\.nervo\/?(\*\*)?$/.test(l.trim()));
}

export function initProject(opts: InitOptions): InitResult {
  const { root } = opts;
  const framework = detectFramework(root);
  const notes: string[] = [];
  const hadConfig = existsSync(join(root, "nervo.config.json"));
  const current = hadConfig ? existingMode(root) : undefined;
  if (hadConfig && opts.mode && opts.mode !== current) {
    notes.push(
      `nervo.config.json already exists, so --mode ${opts.mode} was not applied. Edit "mode" there to change it.`,
    );
  }
  const mode = current ?? opts.mode ?? "persuade";
  const files: [string, () => string][] = [
    ["nervo.config.json", () => configText(framework, mode)],
    ["design.tokens.json", () => readFileSync(join(TEMPLATE_DIR, "design.tokens.json"), "utf8")],
    [
      "DESIGN.md",
      () =>
        readFileSync(join(TEMPLATE_DIR, "DESIGN.md"), "utf8").replace("{{mode}}", `\`${mode}\``),
    ],
    ["PRODUCT.md", () => readFileSync(join(TEMPLATE_DIR, "PRODUCT.md"), "utf8")],
  ];
  const created: string[] = [];
  const skipped: string[] = [];
  for (const [rel, content] of files) {
    const abs = join(root, rel);
    if (existsSync(abs)) {
      skipped.push(rel);
      continue;
    }
    if (!opts.dryRun) {
      try {
        writeFileSync(abs, content(), { flag: "wx" });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") {
          skipped.push(rel);
          continue;
        }
        throw e;
      }
    }
    created.push(rel);
  }

  if (existsSync(join(root, ".nervo"))) skipped.push(".nervo/");
  else {
    if (!opts.dryRun) mkdirSync(join(root, ".nervo"));
    created.push(".nervo/");
  }

  const gitignorePath = join(root, ".gitignore");
  let gitignore: InitResult["gitignore"];
  if (!existsSync(gitignorePath)) {
    gitignore = "created";
    if (!opts.dryRun)
      writeFileSync(gitignorePath, "# Nervo's local event log\n.nervo/\n", { flag: "wx" });
  } else {
    const text = readFileSync(gitignorePath, "utf8");
    if (ignoresNervo(text)) gitignore = "present";
    else {
      gitignore = "added";
      const lead = text === "" || text.endsWith("\n") ? "" : "\n";
      if (!opts.dryRun)
        appendFileSync(gitignorePath, `${lead}\n# Nervo's local event log\n.nervo/\n`);
    }
  }

  if (!opts.dryRun) {
    projectBus(root, "motor.init").emit("init.done", "motor.init", { created, skipped });
  }
  return { root, framework, mode, created, skipped, gitignore, notes };
}
