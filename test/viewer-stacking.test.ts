import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// jsdom does not paint, so it cannot see a panel hidden behind another layer. This
// reads the real stylesheet instead. Round 6 bug 0: since the V3 shell (#61) the scene
// is a fixed, full-window layer at z-index 0; the chat and the organ drawer were static
// grid items, and a static box paints UNDER every positioned layer. The chat "opened"
// (focus moved into it) but stayed invisible behind the scene.
const css = readFileSync(join(import.meta.dirname, "..", "viewer", "style.css"), "utf8")
  // Top-level rules only: media and supports blocks may relax layout on small screens.
  .replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every top-level rule whose selector list includes `selector`. */
function decls(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  let depth = 0;
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") {
      if (depth === 0) {
        const head = css.slice(start, i).trim();
        const close = css.indexOf("}", i);
        const selectors = head.split(",").map((s) => s.trim());
        if (!head.startsWith("@") && selectors.includes(selector)) {
          for (const d of css.slice(i + 1, close).split(";")) {
            const [k, ...v] = d.split(":");
            if (k && v.length > 0) out[k.trim()] = v.join(":").trim();
          }
        }
      }
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) start = i + 1;
    }
  }
  return out;
}

const z = (d: Record<string, string>) => Number(d["z-index"] ?? Number.NaN);

describe("viewer stacking", () => {
  const scene = decls(".stage3d");
  const bars = decls(".stage-bar");

  it("the scene is a fixed full-window layer (the premise of this test)", () => {
    expect(scene.position).toBe("fixed");
    expect(Number.isFinite(z(scene))).toBe(true);
  });

  it.each([".chat", ".drawer"])("%s is positioned above the scene and the bars", (sel) => {
    const d = decls(sel);
    expect(["relative", "absolute", "fixed", "sticky"]).toContain(d.position);
    expect(z(d)).toBeGreaterThan(z(scene));
    expect(z(d)).toBeGreaterThan(z(bars));
  });
});
