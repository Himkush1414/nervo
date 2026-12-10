import { describe, expect, it } from "vitest";
import {
  configProblems,
  configSchema,
  patternSchema,
  ruleAppliesTo,
  ruleSchema,
} from "./schema.js";

const goodRule = {
  id: "a11y-img-alt",
  title: "Images have a text alternative",
  area: "a11y",
  severity: "floor",
  modes: ["all"],
  why: "Screen reader users hear nothing useful when an image has no alternative text.",
  do: ["Give every informative image an alt text that says what it shows."],
  dont: ["Leave alt off, or use the file name as alt text."],
  check: { kind: "static", impl: "html-img-alt" },
  sources: [
    {
      title: "WCAG 2.2 Understanding SC 1.1.1",
      url: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html",
      checked: "2026-12-10",
    },
  ],
  examples: { bad: "fixtures/a11y-img-alt/bad.html", good: "fixtures/a11y-img-alt/good.html" },
  since: "0.1.0",
  status: "active",
};

describe("ruleSchema", () => {
  it("accepts a complete rule and fills defaults", () => {
    const r = ruleSchema.parse(goodRule);
    expect(r.check.kind === "static" && r.check.params).toEqual({});
  });

  it("requires fixtures for static rules", () => {
    const { examples: _e, ...noExamples } = goodRule;
    expect(ruleSchema.safeParse(noExamples).success).toBe(false);
  });

  it("requires a primary source for floor rules (except content honesty rules)", () => {
    expect(ruleSchema.safeParse({ ...goodRule, sources: [] }).success).toBe(false);
    const honesty = { ...goodRule, id: "content-no-invented-facts", area: "content", sources: [] };
    expect(ruleSchema.safeParse(honesty).success).toBe(true);
  });

  it("requires https sources with a checked date", () => {
    const http = {
      ...goodRule,
      sources: [{ title: "x x x", url: "http://example.com", checked: "2026-12-10" }],
    };
    expect(ruleSchema.safeParse(http).success).toBe(false);
    const undated = { ...goodRule, sources: [{ title: "x x x", url: "https://example.com" }] };
    expect(ruleSchema.safeParse(undated).success).toBe(false);
  });

  it("judge checks need checklist items and no impl", () => {
    const judge = {
      ...goodRule,
      check: { kind: "judge", judge: ["Is every image's alt text meaningful?"] },
    };
    expect(ruleSchema.safeParse(judge).success).toBe(true);
    expect(ruleSchema.safeParse({ ...goodRule, check: { kind: "judge", judge: [] } }).success).toBe(
      false,
    );
  });

  it("rejects bad ids, areas and mixed all/modes", () => {
    expect(ruleSchema.safeParse({ ...goodRule, id: "Alt" }).success).toBe(false);
    expect(ruleSchema.safeParse({ ...goodRule, area: "vibes" }).success).toBe(false);
    expect(ruleSchema.safeParse({ ...goodRule, modes: ["all", "read"] }).success).toBe(false);
  });

  it("ruleAppliesTo handles all and listed modes", () => {
    expect(ruleAppliesTo({ modes: ["all"] }, "read")).toBe(true);
    expect(ruleAppliesTo({ modes: ["persuade"] }, "read")).toBe(false);
    expect(ruleAppliesTo({ modes: ["persuade", "read"] }, "read")).toBe(true);
  });
});

describe("patternSchema", () => {
  it("accepts a pattern with defaults", () => {
    const p = patternSchema.parse({
      id: "nav-skip-link",
      title: "Skip link before navigation",
      modes: ["all"],
      problem: "Keyboard users must tab through every nav link on every page.",
      solution: "Put a skip link first in the page that becomes visible on focus.",
      structure: ["skip-link", "nav", "main"],
      status: "core",
    });
    expect(p.rules).toEqual([]);
    expect(p.inspired_by).toEqual([]);
  });
});

describe("config", () => {
  const rules = [
    { id: "a11y-img-alt", severity: "floor" as const },
    { id: "type-line-length", severity: "reflex" as const },
  ];

  it("fills defaults and rejects unknown keys", () => {
    expect(configSchema.parse({}).mode).toBe("persuade");
    expect(configSchema.safeParse({ colour: "red" }).success).toBe(false);
  });

  it("refuses to weaken floor rules and flags unknown ids", () => {
    const c = configSchema.parse({
      rules: { "a11y-img-alt": "off", "type-line-length": "polish", "no-such-rule": "off" },
    });
    const problems = configProblems(c, rules);
    expect(problems).toHaveLength(2);
    expect(problems.join(" ")).toMatch(/floor rule/);
    expect(problems.join(" ")).toMatch(/Unknown rule "no-such-rule"/);
  });
});
