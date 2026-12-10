import { describe, expect, it } from "vitest";
import { shippedCatalog } from "../../memory/runtime.js";
import { lintSource } from "../engine.js";
import type { Lang, TokenInfo } from "../types.js";

const catalog = shippedCatalog();

function ids(text: string, lang: Lang = "css", tokens?: TokenInfo, mode = "persuade" as const) {
  return lintSource(`x.${lang === "jsx" ? "tsx" : lang}`, text, lang, {
    catalog,
    config: { mode, rules: {} },
    project: { mode, tokens },
  }).findings.map((f) => f.ruleId);
}

describe("false-positive guards", () => {
  it("colour and opacity transitions are not motion", () => {
    expect(ids(".a { transition: color 200ms, opacity 200ms; }")).not.toContain(
      "motion-reduced-motion",
    );
    expect(ids(".a { transition: transform 200ms; }")).toContain("motion-reduced-motion");
  });

  it("a focus ring without blur is not a glow", () => {
    expect(ids(".a { box-shadow: 0 0 0 3px #1c4dd9; }")).not.toContain("fx-no-decorative-glow");
    expect(ids(".a { box-shadow: 0 0 24px rgba(0,0,0,0.3); }")).not.toContain(
      "fx-no-decorative-glow",
    );
  });

  it("custom property definitions are not raw colours", () => {
    const tokens = { colors: ["#000000"], spacePx: [], fontSizesPx: [] };
    expect(
      ids(":root { --ink: #111; } .a { --x: #222; color: var(--ink); }", "css", tokens),
    ).not.toContain("color-tokens-not-hex");
    expect(ids(".a { color: #222; }")).not.toContain("color-tokens-not-hex");
  });

  it("an outline removed on :focus is fine when :focus-visible restores it, including nested CSS", () => {
    expect(
      ids(".b { &:focus { outline: none } &:focus-visible { outline: 2px solid blue } }"),
    ).not.toContain("a11y-focus-visible");
  });

  it("checks style blocks and inline styles in HTML", () => {
    expect(ids(`<style>.p { color: #bbb; background: #fff }</style>`, "html")).toContain(
      "a11y-contrast-text",
    );
    expect(ids(`<p style="color: #bbb; background-color: #fff">x</p>`, "html")).toContain(
      "a11y-contrast-text",
    );
  });
});

describe("tailwind in jsx", () => {
  it("flags outline-none without a focus-visible replacement", () => {
    expect(
      ids(`export const B = () => <button className="outline-none">Go</button>;`, "jsx"),
    ).toContain("a11y-focus-visible");
    expect(
      ids(
        `export const B = () => <button className="focus:outline-none focus-visible:ring-2">Go</button>;`,
        "jsx",
      ),
    ).not.toContain("a11y-focus-visible");
  });

  it("flags small icon buttons, small paragraph text and endless pulse", () => {
    const r = ids(
      `export const X = () => (<div><button className="size-4">x</button><p className="text-sm">Hi</p><span className="animate-ping" /></div>);`,
      "jsx",
    );
    expect(r).toEqual(
      expect.arrayContaining([
        "a11y-target-size",
        "type-min-body-size",
        "motion-no-infinite-decoration",
        "motion-reduced-motion",
      ]),
    );
  });

  it("accepts motion-reduce variants and max-w-prose", () => {
    const r = ids(
      `export const X = () => <article className="max-w-prose animate-pulse motion-reduce:animate-none">x</article>;`,
      "jsx",
    );
    expect(r).not.toContain("motion-reduced-motion");
    expect(r).not.toContain("type-line-length");
  });
});
