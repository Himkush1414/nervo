import { describe, expect, it } from "vitest";
import {
  GENERATED_BANNER,
  jsonSchemas,
  reviewChecklist,
  ruleDoc,
  rulesIndex,
  skillReference,
} from "./generate.js";
import type { Rule } from "./schema.js";

const base: Rule = {
  id: "type-line-length",
  title: "Body text lines stay a comfortable length",
  area: "typography",
  severity: "reflex",
  modes: ["read", "persuade"],
  why: "Long lines make the eye\n lose its place.",
  do: ["Limit the width of running text."],
  dont: ["Let paragraphs stretch across the screen."],
  check: {
    kind: "static",
    impl: "line-length",
    params: {},
    judge: ["Running text is held to a column."],
  },
  sources: [{ title: "WCAG SC 1.4.8", url: "https://www.w3.org/x", checked: "2026-12-10" }],
  examples: { bad: "b", good: "g" },
  since: "0.1.0",
  status: "active",
};
const floor: Rule = {
  ...base,
  id: "a11y-img-alt",
  area: "a11y",
  severity: "floor",
  modes: ["all"],
  check: { kind: "judge", judge: ["Alt texts are meaningful."] },
};

describe("generators", () => {
  it("ruleDoc shows the waiver form only for reflex rules", () => {
    const reflexDoc = ruleDoc(base);
    expect(reflexDoc.startsWith(GENERATED_BANNER)).toBe(true);
    expect(reflexDoc).toContain("nervo-waive type-line-length:");
    expect(reflexDoc).toContain("Long lines make the eye lose its place.");
    expect(reflexDoc).toContain("- [ ] Running text is held to a column.");
    const floorDoc = ruleDoc(floor);
    expect(floorDoc).not.toContain("nervo-waive");
    expect(floorDoc).toContain("can't be waived");
  });

  it("rulesIndex counts severities and links each rule page", () => {
    const idx = rulesIndex([base, floor]);
    expect(idx).toContain("2 rules: 1 floor, 1 reflex, 0 polish.");
    expect(idx).toContain("(type-line-length.md)");
    expect(idx.indexOf("## Accessibility")).toBeLessThan(idx.indexOf("## Typography"));
  });

  it("skillReference lists only its area and marks non-default modes", () => {
    const ref = skillReference("typography", [base, floor]);
    expect(ref).toContain("## type-line-length · reflex · read, persuade");
    expect(ref).not.toContain("a11y-img-alt");
  });

  it("reviewChecklist groups judge items by severity", () => {
    const list = reviewChecklist([base, floor]);
    expect(list.indexOf("## floor")).toBeLessThan(list.indexOf("## reflex"));
    expect(list).toContain("- [ ] Alt texts are meaningful. (`a11y-img-alt`)");
  });

  it("jsonSchemas produces draft 2020-12 schemas", () => {
    const s = jsonSchemas() as Record<string, { $schema: string }>;
    expect(Object.keys(s).sort()).toEqual([
      "config.schema.json",
      "pattern.schema.json",
      "rule.schema.json",
    ]);
    expect(s["config.schema.json"]?.$schema).toContain("2020-12");
  });
});
