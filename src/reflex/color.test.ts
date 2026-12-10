import { describe, expect, it } from "vitest";
import { chroma, contrastRatio, findColors, hasLiteralColor, parseColor, toHex } from "./color.js";

const hex = (v: string) => {
  const c = parseColor(v);
  return c ? toHex(c) : undefined;
};

describe("parseColor", () => {
  it("parses hex in all lengths", () => {
    expect(hex("#fff")).toBe("#ffffff");
    expect(hex("#1C4DD9")).toBe("#1c4dd9");
    expect(parseColor("#0008")?.a).toBeCloseTo(0.533, 2);
    expect(parseColor("#12345")).toBeUndefined();
  });

  it("parses rgb in comma, space, percent and alpha forms", () => {
    expect(hex("rgb(28, 77, 217)")).toBe("#1c4dd9");
    expect(hex("rgb(28 77 217)")).toBe("#1c4dd9");
    expect(hex("rgb(100% 0% 0%)")).toBe("#ff0000");
    expect(parseColor("rgba(0, 0, 0, 0.5)")?.a).toBe(0.5);
    expect(parseColor("rgb(0 0 0 / 25%)")?.a).toBe(0.25);
  });

  it("parses hsl with units", () => {
    expect(hex("hsl(0 100% 50%)")).toBe("#ff0000");
    expect(hex("hsl(120, 100%, 25%)")).toBe("#008000");
    expect(hex("hsl(0.5turn 100% 50%)")).toBe("#00ffff");
  });

  it("parses oklch and oklab close to known sRGB values", () => {
    expect(hex("oklch(1 0 0)")).toBe("#ffffff");
    expect(hex("oklch(0 0 0)")).toBe("#000000");
    // oklch(62.8% 0.2577 29.23) is CSS red.
    expect(hex("oklch(62.8% 0.2577 29.23)")).toBe("#ff0000");
    expect(hex("oklab(1 0 0)")).toBe("#ffffff");
  });

  it("handles names, transparent and things it can't evaluate", () => {
    expect(hex("White")).toBe("#ffffff");
    expect(parseColor("transparent")?.a).toBe(0);
    expect(parseColor("var(--ink)")).toBeUndefined();
    expect(parseColor("currentColor")).toBeUndefined();
    expect(parseColor("rgb(1 2)")).toBeUndefined();
  });
});

describe("contrastRatio", () => {
  const ratio = (a: string, b: string) => {
    const fg = parseColor(a);
    const bg = parseColor(b);
    return fg && bg ? contrastRatio(fg, bg) : undefined;
  };

  it("matches known WCAG pairs", () => {
    expect(ratio("#000", "#fff")).toBeCloseTo(21, 5);
    expect(ratio("#fff", "#fff")).toBeCloseTo(1, 5);
    expect(ratio("#767676", "#fff")).toBeCloseTo(4.54, 2);
    expect(ratio("#aaaaaa", "#ffffff")).toBeCloseTo(2.32, 2);
    expect(ratio("#ffffff", "#ffcc00")).toBeCloseTo(1.51, 2);
  });

  it("blends a translucent foreground and refuses a translucent background", () => {
    expect(ratio("rgba(0,0,0,0.5)", "#fff")).toBeCloseTo(ratio("#808080", "#fff") ?? 0, 1);
    expect(ratio("#000", "rgba(255,255,255,0.5)")).toBeUndefined();
  });
});

describe("helpers", () => {
  it("findColors pulls colours out of shorthands", () => {
    expect(findColors("1px solid #e5e5e5").map((c) => c.text)).toEqual(["#e5e5e5"]);
    expect(findColors("0 0 40px rgba(124, 58, 237, 0.6)").map((c) => c.text)).toEqual([
      "rgba(124, 58, 237, 0.6)",
    ]);
    expect(findColors("url(a.png) no-repeat")).toEqual([]);
  });

  it("hasLiteralColor ignores keywords and variables", () => {
    expect(hasLiteralColor("hsl(0 80% 45%)")).toBe(true);
    expect(hasLiteralColor("var(--accent)")).toBe(false);
    expect(hasLiteralColor("transparent")).toBe(false);
  });

  it("chroma separates grey from vivid", () => {
    expect(chroma(parseColor("#808080") ?? { r: 0, g: 0, b: 0, a: 1 })).toBe(0);
    expect(chroma(parseColor("#22d3ee") ?? { r: 0, g: 0, b: 0, a: 1 })).toBeGreaterThan(0.5);
  });
});
