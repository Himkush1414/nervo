import { describe, expect, it } from "vitest";
import type { CompiledCatalog } from "./catalog.js";
import { getPattern, getRule, searchPatterns, searchRules, suggestIds } from "./query.js";
import type { Pattern, Rule } from "./schema.js";

const base = {
  why: "Some reason that is long enough.",
  do: ["Do this thing properly."],
  dont: ["Never do that other thing."],
  since: "0.1.0",
  status: "active" as const,
  sources: [],
};
const rules: Rule[] = [
  {
    ...base,
    id: "a11y-img-alt",
    title: "Images have alt text",
    area: "a11y",
    severity: "floor",
    modes: ["all"],
    check: { kind: "static", impl: "html-img-alt", params: {} },
  },
  {
    ...base,
    id: "type-line-length",
    title: "Readable line length",
    area: "typography",
    severity: "reflex",
    modes: ["read", "persuade"],
    check: { kind: "static", impl: "css-measure", params: {} },
  },
  {
    ...base,
    id: "perf-img-dimensions",
    title: "Images reserve their space",
    area: "performance",
    severity: "reflex",
    modes: ["all"],
    check: { kind: "judge", judge: ["Do images have width and height?"] },
  },
];
const patterns: Pattern[] = [
  {
    id: "nav-skip-link",
    title: "Skip link before navigation",
    modes: ["all"],
    problem: "Keyboard users tab through nav.",
    solution: "Skip link visible on focus.",
    structure: ["skip-link"],
    tokens: {},
    rules: [],
    avoid: [],
    inspired_by: [],
    status: "core",
  },
  {
    id: "hero-single-promise",
    title: "Hero with one promise",
    modes: ["persuade"],
    problem: "Visitors decide fast.",
    solution: "One headline and one action.",
    structure: ["headline"],
    tokens: {},
    rules: [],
    avoid: [],
    inspired_by: [],
    status: "core",
  },
];
const catalog: CompiledCatalog = { formatVersion: 1, hash: "x", rules, patterns, retired: [] };

describe("searchRules", () => {
  it("returns everything ordered by severity then id without a query", () => {
    expect(searchRules(catalog).map((r) => r.item.id)).toEqual([
      "a11y-img-alt",
      "perf-img-dimensions",
      "type-line-length",
    ]);
  });

  it("adds up id, title and body hits", () => {
    // Both titles say "images"; perf-img-dimensions also mentions it in its checklist.
    const ids = searchRules(catalog, { text: "images" }).map((r) => r.item.id);
    expect(ids).toEqual(["perf-img-dimensions", "a11y-img-alt"]);
    const scored = searchRules(catalog, { text: "alt" });
    expect(scored.map((r) => [r.item.id, r.score])).toEqual([["a11y-img-alt", 8]]);
  });

  it("filters by area, severity and mode, and limits", () => {
    expect(searchRules(catalog, { area: "typography" }).map((r) => r.item.id)).toEqual([
      "type-line-length",
    ]);
    expect(searchRules(catalog, { severity: "floor" })).toHaveLength(1);
    expect(searchRules(catalog, { mode: "operate" }).map((r) => r.item.id)).not.toContain(
      "type-line-length",
    );
    expect(searchRules(catalog, { limit: 1 })).toHaveLength(1);
  });

  it("searches judge checklist text too", () => {
    expect(searchRules(catalog, { text: "width height" })[0]?.item.id).toBe("perf-img-dimensions");
  });

  it("returns nothing for text that matches nothing", () => {
    expect(searchRules(catalog, { text: "quantum" })).toEqual([]);
  });
});

describe("lookups", () => {
  it("gets rules and patterns by id", () => {
    expect(getRule(catalog, "a11y-img-alt")?.title).toBe("Images have alt text");
    expect(getRule(catalog, "nope")).toBeUndefined();
    expect(getPattern(catalog, "nav-skip-link")?.status).toBe("core");
  });

  it("searches patterns by text and mode", () => {
    expect(searchPatterns(catalog, { text: "keyboard" })[0]?.item.id).toBe("nav-skip-link");
    expect(searchPatterns(catalog, { mode: "operate" }).map((p) => p.item.id)).toEqual([
      "nav-skip-link",
    ]);
  });

  it("suggests close ids for typos", () => {
    const ids = rules.map((r) => r.id);
    expect(suggestIds(ids, "a11y-img-alts")[0]).toBe("a11y-img-alt");
    expect(suggestIds(ids, "zzzzzzzzzz")).toEqual([]);
  });
});
