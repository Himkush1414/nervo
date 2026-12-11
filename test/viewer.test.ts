import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shippedCatalog } from "../src/memory/runtime.js";
import { contrastRatio, parseColor } from "../src/reflex/color.js";
import { discoverFiles, loadProject } from "../src/reflex/project.js";
import { runLint } from "../src/reflex/run.js";
import { DotScheduler, easeOut, Ring } from "../viewer/src/scheduler.js";

const root = join(import.meta.dirname, "..");
const css = readFileSync(join(root, "viewer", "style.css"), "utf8");

function vars(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]),
  );
}
/** The declarations of the first rule whose selector starts at `from` (after `after`). */
function block(selector: string, after = 0): string {
  const at = css.indexOf(selector, after);
  if (at < 0) throw new Error(`no ${selector} in style.css`);
  const open = css.indexOf("{", at + selector.length - 1);
  return css.slice(open + 1, css.indexOf("}", open));
}
const dark = vars(block(":root {"));
const hcDark = { ...dark, ...vars(block(":root.hc {")) };
const ratio = (a?: string, b?: string) =>
  contrastRatio(parseColor(a ?? "") as never, parseColor(b ?? "") as never);

describe("viewer colour scheme", () => {
  it("is dark by design (DESIGN.md §2), so no light palette can drift out of contrast", () => {
    expect(css).not.toContain("prefers-color-scheme: light");
    expect(block(":root {")).toContain("color-scheme: dark");
  });
});

describe("viewer high-contrast palette", () => {
  it("muted text reaches 7:1 and lines 3:1 against the page", () => {
    expect(ratio(hcDark.muted, hcDark.bg), "muted on bg").toBeGreaterThanOrEqual(7);
    expect(ratio(hcDark.text, hcDark.bg), "text on bg").toBeGreaterThanOrEqual(7);
    expect(ratio(hcDark.line, hcDark.bg), "line on bg").toBeGreaterThanOrEqual(3);
  });
});

describe("viewer palette", () => {
  const p = dark;
  it("health, nerve and accent colours reach 3:1 against the page and panels (WCAG 1.4.11)", () => {
    for (const key of [
      "health-green",
      "health-blue",
      "health-amber",
      "health-red",
      "health-gray",
      "afferent",
      "efferent",
      "internal",
      "accent",
      "cyan",
      "violet",
      "magenta",
    ]) {
      expect(ratio(p[key], p.bg), `${key} on bg`).toBeGreaterThanOrEqual(3);
      expect(ratio(p[key], p.surface), `${key} on surface`).toBeGreaterThanOrEqual(3);
    }
  });

  it("text reaches 4.5:1 (muted 7:1), including health words and ember labels on panels", () => {
    for (const key of ["text", "muted", "ember", "ember-hot", "cyan"]) {
      expect(ratio(p[key], p.bg), `${key} on bg`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(p[key], p.surface), `${key} on surface`).toBeGreaterThanOrEqual(4.5);
    }
    expect(ratio(p.muted, p.bg), "muted on bg").toBeGreaterThanOrEqual(7);
    for (const key of [
      "health-green",
      "health-blue",
      "health-amber",
      "health-red",
      "health-gray",
    ]) {
      expect(ratio(p[key], p.surface), `${key} text on surface`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps decoration-only --faint off text", () => {
    expect(css).not.toMatch(/(?<![-\w])color:\s*var\(--faint\)/);
  });
});

describe("viewer", () => {
  it("passes Nervo's own rules", () => {
    const catalog = shippedCatalog();
    const project = loadProject(root, catalog);
    const run = runLint({ catalog, project, files: discoverFiles(project, ["viewer"]) });
    expect(run.totals.files).toBe(2);
    expect(run.results.flatMap((r) => r.findings)).toEqual([]);
  });
});

describe("Ring", () => {
  it("keeps the newest items, newest first, with a filter", () => {
    const r = new Ring<number>(3);
    for (const n of [1, 2, 3, 4, 5]) r.push(n);
    expect(r.size).toBe(3);
    expect(r.newest(10)).toEqual([5, 4, 3]);
    expect(r.newest(1, (n) => n % 2 === 1)).toEqual([5]);
  });

  it("caps at 5,000 like the viewer", () => {
    const r = new Ring<number>(5000);
    for (let i = 0; i < 6000; i++) r.push(i);
    expect(r.size).toBe(5000);
    expect(r.newest(1)).toEqual([5999]);
  });
});

describe("DotScheduler", () => {
  it("draws at most 200 dots and counts the rest", () => {
    const s = new DotScheduler(200);
    for (let i = 0; i < 250; i++) s.add("a>b", 100, 0);
    expect(s.inFlight).toBe(200);
    expect(s.dropped).toBe(50);
  });

  it("clamps durations to 300-800 ms and removes finished dots", () => {
    expect(DotScheduler.duration(10)).toBe(300);
    expect(DotScheduler.duration(1000)).toBe(800);
    const s = new DotScheduler();
    s.add("a>b", 10, 0);
    expect(s.tick(150)[0]?.t).toBeCloseTo(0.5);
    expect(s.tick(301)).toEqual([]);
    expect(s.inFlight).toBe(0);
  });

  it("eases out", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
  });
});
