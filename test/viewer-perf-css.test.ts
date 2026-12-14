import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The stylesheet's performance rules (round 7 B), checked on the source:
 * - backdrop-filter over the live WebGL canvas is expensive, so real blur is allowed only
 *   on the two small elements (the notch pill and the dock), and only in the High tier;
 * - motion animates transform, opacity and clip-path, never layout properties.
 */
const css = readFileSync(join(import.meta.dirname, "..", "viewer", "style.css"), "utf8");

/** Top-level and nested rules as [selector, body] (one level of @media/@supports). */
function rules(text: string): [string, string][] {
  const out: [string, string][] = [];
  let depth = 0;
  let start = 0;
  let selector = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "{") {
      const head = text.slice(start, i).trim();
      if (head.startsWith("@media") || head.startsWith("@supports")) {
        start = i + 1;
        continue;
      }
      if (depth === 0) selector = head;
      depth += 1;
      start = i + 1;
    } else if (c === "}") {
      if (depth === 0) {
        start = i + 1;
        continue;
      }
      depth -= 1;
      if (depth === 0)
        out.push([selector.replace(/\/\*[\s\S]*?\*\//g, "").trim(), text.slice(start, i)]);
      start = i + 1;
    }
  }
  return out;
}

const all = rules(css);

describe("viewer stylesheet: performance rules", () => {
  it("blurs only the notch pill and the dock, through one token that is off by default", () => {
    const blurred = all.filter(([, body]) => /backdrop-filter\s*:/.test(body));
    expect(blurred.map(([sel]) => sel).sort()).toEqual([".dock", ".notch-pill"]);
    for (const [, body] of blurred) expect(body).toMatch(/backdrop-filter:\s*var\(--blur-small\)/);
    const root = all
      .filter(([sel]) => sel === ":root")
      .map(([, body]) => body)
      .join("\n");
    expect(root).toMatch(/--blur-small:\s*none/);
    // Only the High tier turns it on: at most 2 blurred layers at once.
    const on = all.filter(([, body]) => /--blur-small:\s*blur\(/.test(body)).map(([s]) => s);
    expect(on).toEqual([':root[data-quality="high"]']);
  });

  it("never transitions layout properties", () => {
    const layout = /\b(width|height|top|left|right|bottom|margin|padding|max-height|inset)\b/;
    const bad = all.filter(([, body]) =>
      [...body.matchAll(/transition(?:-property)?\s*:\s*([^;]+);/g)].some((m) =>
        layout.test(m[1] ?? ""),
      ),
    );
    expect(bad.map(([s]) => s)).toEqual([]);
  });

  it("keeps the notch panel laid out while closed, so hovering costs no layout", () => {
    const closed = all.find(([sel]) => sel === ".notch-panel[hidden]")?.[1] ?? "";
    expect(closed).toMatch(/display:\s*grid/);
    expect(closed).toMatch(/visibility:\s*hidden/);
    expect(closed).not.toMatch(/display:\s*none/);
  });

  it("contains layout on the floating notch and dock", () => {
    for (const sel of [".notch", ".dock"]) {
      const body = all.find(([s]) => s === sel)?.[1] ?? "";
      expect(body, sel).toMatch(/contain:\s*layout/);
    }
  });
});
