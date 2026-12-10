import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { parse as parseYaml } from "yaml";
import { errorMessage, NervoError } from "../core/errors.js";
import {
  type Pattern,
  patternSchema,
  type RetiredEntry,
  type Rule,
  retiredSchema,
  ruleSchema,
} from "./schema.js";

export interface Catalog {
  rules: Rule[];
  patterns: Pattern[];
  retired: RetiredEntry[];
}

export interface CompiledCatalog extends Catalog {
  formatVersion: 1;
  /** sha256 of the canonical rules + patterns + retired JSON, first 16 hex chars. */
  hash: string;
}

function yamlFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...yamlFiles(p));
    else if (name.endsWith(".yaml")) out.push(p);
  }
  return out;
}

function readYaml(file: string, errors: string[], root: string): unknown {
  try {
    return parseYaml(readFileSync(file, "utf8"));
  } catch (e) {
    errors.push(`${relative(root, file)}: YAML error: ${errorMessage(e)}`);
    return undefined;
  }
}

function issues(err: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return err.issues
    .map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

/**
 * Loads and validates the whole catalog from a folder holding
 * `rules/<area>/<id>.yaml`, `patterns/<id>.yaml` and `retired.yaml`.
 * Collects every problem and throws them together, so one run shows all
 * mistakes instead of the first one.
 */
export function loadCatalog(root: string): Catalog {
  const errors: string[] = [];
  const rules: Rule[] = [];
  const patterns: Pattern[] = [];

  let retired: RetiredEntry[] = [];
  const retiredFile = join(root, "retired.yaml");
  if (existsSync(retiredFile)) {
    const parsed = retiredSchema.safeParse(readYaml(retiredFile, errors, root) ?? []);
    if (parsed.success) retired = parsed.data;
    else errors.push(`retired.yaml: ${issues(parsed.error)}`);
  }
  const retiredIds = new Set(retired.map((r) => r.id));
  const seen = new Map<string, string>();

  const claim = (id: string, file: string) => {
    const rel = relative(root, file);
    const prev = seen.get(id);
    if (prev) errors.push(`${rel}: id "${id}" is already used by ${prev}`);
    else seen.set(id, rel);
    if (retiredIds.has(id)) errors.push(`${rel}: id "${id}" is retired and can't be reused`);
  };

  for (const file of yamlFiles(join(root, "rules"))) {
    const rel = relative(root, file);
    const raw = readYaml(file, errors, root);
    if (raw === undefined) continue;
    const parsed = ruleSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`${rel}: ${issues(parsed.error)}`);
      continue;
    }
    const rule = parsed.data;
    if (basename(file, ".yaml") !== rule.id)
      errors.push(`${rel}: file name must be ${rule.id}.yaml`);
    if (basename(join(file, "..")) !== rule.area)
      errors.push(`${rel}: must live in rules/${rule.area}/`);
    if (rule.examples) {
      for (const which of ["bad", "good"] as const) {
        if (!existsSync(join(root, rule.examples[which]))) {
          errors.push(`${rel}: ${which} fixture not found: ${rule.examples[which]}`);
        }
      }
    }
    claim(rule.id, file);
    rules.push(rule);
  }

  for (const file of yamlFiles(join(root, "patterns"))) {
    const rel = relative(root, file);
    const raw = readYaml(file, errors, root);
    if (raw === undefined) continue;
    const parsed = patternSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`${rel}: ${issues(parsed.error)}`);
      continue;
    }
    if (basename(file, ".yaml") !== parsed.data.id)
      errors.push(`${rel}: file name must be ${parsed.data.id}.yaml`);
    claim(parsed.data.id, file);
    patterns.push(parsed.data);
  }

  const ruleIds = new Set(rules.map((r) => r.id));
  for (const p of patterns) {
    for (const id of p.rules) {
      if (!ruleIds.has(id)) errors.push(`patterns/${p.id}.yaml: links unknown rule "${id}"`);
    }
  }

  if (errors.length > 0) {
    throw new NervoError(
      "INVALID_CATALOG",
      `The catalog has ${errors.length} problem(s):\n- ${errors.join("\n- ")}`,
      {
        errors,
      },
    );
  }
  rules.sort((a, b) => a.id.localeCompare(b.id));
  patterns.sort((a, b) => a.id.localeCompare(b.id));
  return { rules, patterns, retired };
}

/** Adds a content hash so tools can tell whether two catalogs are the same. */
export function compileCatalog(catalog: Catalog): CompiledCatalog {
  const { rules, patterns, retired } = catalog;
  const body = JSON.stringify({ rules, patterns, retired });
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 16);
  return { formatVersion: 1, hash, rules, patterns, retired };
}
