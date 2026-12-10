import { describe, expect, it } from "vitest";
import { globToRegExp, matchesAny } from "./glob.js";

describe("globToRegExp", () => {
  const m = (p: string, s: string) => globToRegExp(p).test(s);

  it("handles **, * and ?", () => {
    expect(m("src/**", "src/a/b.tsx")).toBe(true);
    expect(m("src/**", "lib/a.tsx")).toBe(false);
    expect(m("*.html", "index.html")).toBe(true);
    expect(m("*.html", "pages/index.html")).toBe(false);
    expect(m("**/*.css", "a.css")).toBe(true);
    expect(m("**/*.css", "a/b/c.css")).toBe(true);
    expect(m("a?.css", "ab.css")).toBe(true);
  });

  it("handles braces and escapes regex characters", () => {
    expect(m("src/**/*.{ts,tsx}", "src/x/y.tsx")).toBe(true);
    expect(m("src/**/*.{ts,tsx}", "src/x/y.css")).toBe(false);
    expect(m("a+b.css", "a+b.css")).toBe(true);
    expect(m("a+b.css", "aab.css")).toBe(false);
  });

  it("matchesAny checks a list", () => {
    expect(matchesAny("app/page.tsx", ["src/**", "app/**"])).toBe(true);
    expect(matchesAny("README.md", ["src/**"])).toBe(false);
  });
});
