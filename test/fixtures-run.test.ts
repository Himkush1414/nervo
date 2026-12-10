import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compileCatalog, loadCatalog } from "../src/memory/catalog.js";
import { lintSource } from "../src/reflex/engine.js";
import { detectLang } from "../src/reflex/parse.js";
import { checks } from "../src/reflex/registry.js";
import { tokenInfo } from "../src/reflex/tokens.js";
import { expectedCount } from "./fixtures.js";

const root = join(import.meta.dirname, "..", "catalog");
const catalog = compileCatalog(loadCatalog(root));
const staticRules = catalog.rules.filter((r) => r.check.kind === "static");

/** Check implementations not written yet. Shrinks to empty as M3 lands. */
const PENDING = new Set<string>([
  "contrast-text",
  "contrast-ui",
  "focus-visible",
  "target-size",
  "reduced-motion",
  "infinite-animation",
  "duration-range",
  "line-length",
  "min-body-size",
  "type-scale",
  "font-families",
  "hardcoded-color",
  "dtcg-valid",
  "space-scale",
  "gradient-text",
  "decorative-glow",
  "interactive-states",
  "font-display",
]);

function implOf(rule: (typeof staticRules)[number]): string {
  return rule.check.kind === "static" ? rule.check.impl : "";
}

describe("check registry", () => {
  it("has a check for every static rule, apart from the pending list", () => {
    const missing = staticRules
      .map(implOf)
      .filter((impl) => !checks.has(impl) && !PENDING.has(impl));
    expect(missing).toEqual([]);
    const done = [...PENDING].filter((impl) => checks.has(impl));
    expect(done, "remove these from PENDING").toEqual([]);
  });
});

describe("rule fixtures", () => {
  for (const rule of staticRules) {
    if (!rule.examples || !checks.has(implOf(rule))) continue;
    const dir = join(root, "fixtures", rule.id);
    const tokensFile = join(dir, "tokens.json");
    const project = {
      mode: "persuade" as const,
      tokens: existsSync(tokensFile)
        ? tokenInfo(JSON.parse(readFileSync(tokensFile, "utf8")))
        : undefined,
    };
    const lint = (rel: string) => {
      const text = readFileSync(join(root, rel), "utf8");
      const lang = detectLang(rel);
      if (!lang) throw new Error(`no language for ${rel}`);
      const mode = rule.modes[0] === "all" ? "persuade" : rule.modes[0];
      return {
        text,
        result: lintSource(rel, text, lang, {
          catalog,
          config: { mode, rules: {} },
          project,
          only: [rule.id],
        }),
      };
    };

    it(`${rule.id}: bad fixture gives exactly the declared findings`, () => {
      const { text, result } = lint(rule.examples?.bad ?? "");
      const open = result.findings.filter((f) => !f.waived);
      expect(open.map((f) => `${f.line}: ${f.message}`)).toHaveLength(expectedCount(text) ?? -1);
      expect(result.notes).toEqual([]);
    });

    it(`${rule.id}: good fixture has no open findings`, () => {
      const { result } = lint(rule.examples?.good ?? "");
      expect(
        result.findings.filter((f) => !f.waived).map((f) => `${f.line}: ${f.message}`),
      ).toEqual([]);
      expect(result.notes).toEqual([]);
    });
  }
});
