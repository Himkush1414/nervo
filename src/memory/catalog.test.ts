import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { compileCatalog, loadCatalog } from "./catalog.js";

const rule = (id: string, area = "a11y", extra: Record<string, unknown> = {}) => ({
  id,
  title: "A rule title here",
  area,
  severity: "reflex",
  modes: ["all"],
  why: "Because it matters for the people using the page.",
  do: ["Do the right thing every single time."],
  dont: ["Do the wrong thing on purpose ever."],
  check: { kind: "static", impl: "html-img-alt" },
  examples: { bad: `fixtures/${id}/bad.html`, good: `fixtures/${id}/good.html` },
  since: "0.1.0",
  status: "active",
  ...extra,
});

function catalogDir(files: Record<string, unknown>): string {
  const root = mkdtempSync(join(tmpdir(), "nervo-cat-"));
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof body === "string" ? body : stringify(body));
  }
  return root;
}

const fixtures = (id: string) => ({
  [`fixtures/${id}/bad.html`]: "<img>",
  [`fixtures/${id}/good.html`]: "<img alt=x>",
});

describe("loadCatalog", () => {
  it("loads rules and patterns sorted by id", () => {
    const root = catalogDir({
      "rules/a11y/b-rule.yaml": rule("b-rule"),
      "rules/a11y/a-rule.yaml": rule("a-rule"),
      ...fixtures("a-rule"),
      ...fixtures("b-rule"),
      "patterns/nav-skip.yaml": {
        id: "nav-skip",
        title: "Skip link first",
        modes: ["all"],
        problem: "Keyboard users tab through the nav on every page.",
        solution: "A skip link that becomes visible on focus.",
        structure: ["skip-link"],
        rules: ["a-rule"],
        status: "core",
      },
    });
    const c = loadCatalog(root);
    expect(c.rules.map((r) => r.id)).toEqual(["a-rule", "b-rule"]);
    expect(c.patterns.map((p) => p.id)).toEqual(["nav-skip"]);
  });

  it("reports every problem at once", () => {
    const root = catalogDir({
      "rules/a11y/dup-rule.yaml": rule("dup-rule"),
      "rules/color/dup-rule.yaml": rule("dup-rule", "color"),
      "rules/a11y/wrong-name.yaml": rule("other-name"),
      "rules/a11y/old-rule.yaml": rule("old-rule"),
      "rules/a11y/broken-yaml.yaml": "id: [unclosed",
      "rules/a11y/bad-schema.yaml": { id: "bad-schema" },
      "rules/motion/misplaced-rule.yaml": rule("misplaced-rule"),
      "retired.yaml": [
        { id: "old-rule", retired: "0.1.0", reason: "Merged into another rule here." },
      ],
      ...fixtures("dup-rule"),
      ...fixtures("other-name"),
      ...fixtures("old-rule"),
      ...fixtures("misplaced-rule"),
      "patterns/pat-one.yaml": {
        id: "pat-one",
        title: "A pattern title",
        modes: ["all"],
        problem: "A problem that is long enough.",
        solution: "A solution that is long enough.",
        structure: ["x"],
        rules: ["no-such-rule"],
        status: "draft",
      },
    });
    try {
      loadCatalog(root);
      expect.fail("should throw");
    } catch (e) {
      const msg = String((e as Error).message);
      expect(msg).toMatch(/already used by/);
      expect(msg).toMatch(/file name must be other-name\.yaml/);
      expect(msg).toMatch(/"old-rule" is retired/);
      expect(msg).toMatch(/YAML error/);
      expect(msg).toMatch(/bad-schema\.yaml: /);
      expect(msg).toMatch(/must live in rules\/a11y\//);
      expect(msg).toMatch(/links unknown rule "no-such-rule"/);
    }
  });

  it("checks that fixtures exist", () => {
    const root = catalogDir({ "rules/a11y/no-fixture.yaml": rule("no-fixture") });
    expect(() => loadCatalog(root)).toThrow(/bad fixture not found/);
  });

  it("returns an empty catalog for an empty folder", () => {
    expect(loadCatalog(catalogDir({}))).toEqual({ rules: [], patterns: [], retired: [] });
  });
});

describe("compileCatalog", () => {
  it("adds a stable hash that changes with content", () => {
    const root = catalogDir({ "rules/a11y/a-rule.yaml": rule("a-rule"), ...fixtures("a-rule") });
    const a = compileCatalog(loadCatalog(root));
    const b = compileCatalog(loadCatalog(root));
    expect(a.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(a.hash).toBe(b.hash);
    const first = a.rules[0];
    if (!first) throw new Error("fixture rule missing");
    // Passing a compiled catalog back in must not reuse its old hash.
    const changed = compileCatalog({ ...a, rules: [{ ...first, title: "Changed title" }] });
    expect(changed.hash).not.toBe(a.hash);
  });
});
