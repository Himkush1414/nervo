import { describe, expect, it } from "vitest";
import { baseSelector, hasPseudo, parseCss, parseDeclarations } from "./css.js";

describe("parseCss", () => {
  it("parses rules, selectors and declarations with positions", () => {
    const css = `.a, .b {\n  color: red;\n  background: #fff !important;\n}\n`;
    const { rules } = parseCss(css);
    expect(rules).toHaveLength(1);
    const r = rules[0];
    expect(r?.selectors).toEqual([".a", ".b"]);
    expect(r?.line).toBe(1);
    expect(r?.decls).toEqual([
      { prop: "color", value: "red", important: false, line: 2, col: 3 },
      { prop: "background", value: "#fff", important: true, line: 3, col: 3 },
    ]);
  });

  it("handles a last declaration without semicolon, and comments and strings with braces", () => {
    const css = `/* a { b } */\n.x::before { content: "}{;"; color: blue }`;
    const { rules, comments } = parseCss(css);
    expect(rules).toHaveLength(1);
    expect(rules[0]?.decls.map((d) => [d.prop, d.value])).toEqual([
      ["content", '"}{;"'],
      ["color", "blue"],
    ]);
    expect(comments).toEqual([{ text: " a { b } ", line: 1, endLine: 1, end: 13 }]);
  });

  it("tracks at-rules, media context and keyframes", () => {
    const css = `@import url("x.css");
@media (prefers-reduced-motion: reduce) { .a { animation: none } }
@keyframes spin { from { transform: rotate(0) } to { transform: rotate(1turn) } }
@font-face { font-family: "Inter"; src: url(a.woff2); }`;
    const sheet = parseCss(css);
    expect(sheet.atRules).toEqual([
      '@import url("x.css")',
      "@media (prefers-reduced-motion: reduce)",
      "@keyframes spin",
    ]);
    const [media, from, to, face] = sheet.rules;
    expect(media?.atRules).toEqual(["@media (prefers-reduced-motion: reduce)"]);
    expect(from?.inKeyframes).toBe(true);
    expect(to?.selectors).toEqual(["to"]);
    expect(face?.selectors).toEqual(["@font-face"]);
    expect(face?.decls.map((d) => d.prop)).toEqual(["font-family", "src"]);
  });

  it("supports css nesting with and without &", () => {
    const { rules } = parseCss(
      `.card { color: red; &:hover { color: blue } .title { margin: 0 } }`,
    );
    expect(rules.map((r) => r.selectors)).toEqual([[".card"], [".card:hover"], [".card .title"]]);
    expect(rules[0]?.decls.map((d) => d.prop)).toEqual(["color"]);
  });

  it("parses a range of a larger file and reports file positions", () => {
    const html = `<p>x</p>\n<style>\n.a { color: red }\n</style>`;
    const start = html.indexOf("<style>") + 7;
    const end = html.indexOf("</style>");
    const { rules } = parseCss(html, start, end);
    expect(rules[0]?.line).toBe(3);
    expect(rules[0]?.decls[0]?.line).toBe(3);
  });

  it("keeps comments out of selectors but keeps attribute strings", () => {
    const { rules } = parseCss(`/* note */\n.card,\n/* x */ input[type="email"] { color: red }`);
    expect(rules[0]?.selectors).toEqual([".card", 'input[type="email"]']);
  });

  it("survives unbalanced input without throwing", () => {
    expect(() => parseCss(".a { color: red; .b { ")).not.toThrow();
    expect(() => parseCss("}}} .a { }")).not.toThrow();
  });
});

describe("parseDeclarations", () => {
  it("parses an inline style attribute value", () => {
    const decls = parseDeclarations("aspect-ratio: 16 / 9; width: 100%; background: url(a;b.png)");
    expect(decls.map((d) => [d.prop, d.value])).toEqual([
      ["aspect-ratio", "16 / 9"],
      ["width", "100%"],
      ["background", "url(a;b.png)"],
    ]);
  });

  it("keeps custom properties and skips junk", () => {
    expect(parseDeclarations("--Brand-1: #fff; not a decl; : x").map((d) => d.prop)).toEqual([
      "--brand-1",
    ]);
  });
});

describe("selector helpers", () => {
  it("detects pseudo-classes precisely", () => {
    expect(hasPseudo("button:focus", "focus")).toBe(true);
    expect(hasPseudo("button:focus-visible", "focus")).toBe(false);
    expect(hasPseudo("a:hover span", "hover")).toBe(true);
  });

  it("strips pseudo parts", () => {
    expect(baseSelector(".btn:hover::after")).toBe(".btn");
    expect(baseSelector("li:not(.x):hover")).toBe("li");
  });
});
