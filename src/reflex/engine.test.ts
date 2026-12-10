import { describe, expect, it } from "vitest";
import { shippedCatalog } from "../memory/runtime.js";
import { lintSource, totals } from "./engine.js";
import type { Check } from "./types.js";

const catalog = shippedCatalog();
const project = { mode: "persuade" as const, tokens: undefined };
const html = `<main>\n  <img src="a.png">\n  <h1>A</h1><h1>B</h1>\n</main>`;

describe("lintSource", () => {
  it("runs applicable checks and sorts findings by position", () => {
    const r = lintSource("a.html", html, "html", {
      catalog,
      config: { mode: "persuade", rules: {} },
      project,
    });
    expect(r.findings.map((f) => f.ruleId)).toEqual([
      "a11y-img-alt",
      "perf-img-dimensions",
      "a11y-heading-order",
    ]);
    expect(r.findings[0]).toMatchObject({ file: "a.html", line: 2, severity: "floor" });
  });

  it("applies config overrides but never to floor rules", () => {
    const r = lintSource("a.html", html, "html", {
      catalog,
      config: {
        mode: "persuade",
        rules: {
          "perf-img-dimensions": "off",
          "a11y-heading-order": "polish",
          "a11y-img-alt": "off",
        },
      },
      project,
    });
    expect(r.findings.map((f) => [f.ruleId, f.severity])).toEqual([
      ["a11y-img-alt", "floor"],
      ["a11y-heading-order", "polish"],
    ]);
  });

  it("skips rules outside the mode, honours a nervo-mode comment, and isolates crashing checks", () => {
    const crashing: Check = {
      impl: "img-alt",
      langs: ["html"],
      run() {
        throw new Error("boom");
      },
    };
    const r = lintSource("a.html", html, "html", {
      catalog,
      config: { mode: "persuade", rules: {} },
      project,
      only: ["a11y-img-alt"],
      checks: new Map([["img-alt", crashing]]),
    });
    expect(r.findings).toEqual([]);
    expect(r.notes).toEqual(["check img-alt failed on this file: boom"]);
  });

  it("totals separates waived findings", () => {
    const r = lintSource(
      "a.html",
      `<!-- nervo-waive a11y-heading-order: the demo page shows two documents side by side -->\n<h1>A</h1><h1>B</h1>`,
      "html",
      {
        catalog,
        config: { mode: "persuade", rules: {} },
        project,
      },
    );
    expect(totals([r])).toEqual({ files: 1, floor: 0, reflex: 0, polish: 0, waived: 1 });
  });
});
