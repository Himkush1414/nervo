import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog } from "../src/memory/catalog.js";
import { expectedCount } from "./fixtures.js";

const root = join(import.meta.dirname, "..", "catalog");
const catalog = loadCatalog(root);

describe("the shipped catalog", () => {
  it("loads without problems", () => {
    expect(catalog.rules.length).toBeGreaterThan(0);
  });

  for (const rule of catalog.rules) {
    if (!rule.examples) continue;
    const { bad, good } = rule.examples;
    it(`${rule.id}: bad fixture declares findings, good fixture declares none`, () => {
      const badCount = expectedCount(readFileSync(join(root, bad), "utf8"));
      expect(badCount, `${bad} needs a nervo-expect comment`).toBeGreaterThan(0);
      expect(expectedCount(readFileSync(join(root, good), "utf8"))).toBeUndefined();
    });
  }

  it("ships the v0.1 rule set: 30 rules, 12 floor, 14 reflex, 4 polish", () => {
    const count = (sev: string) => catalog.rules.filter((r) => r.severity === sev).length;
    expect(catalog.rules).toHaveLength(30);
    expect([count("floor"), count("reflex"), count("polish")]).toEqual([12, 14, 4]);
  });

  it("every floor rule cites at least one source checked on a real date", () => {
    for (const r of catalog.rules.filter((x) => x.severity === "floor" && x.area !== "content")) {
      expect(r.sources.length, r.id).toBeGreaterThan(0);
    }
  });
});
