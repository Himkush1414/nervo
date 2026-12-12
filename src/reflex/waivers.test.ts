import { describe, expect, it } from "vitest";
import { parseCss } from "./css.js";
import { LineIndex } from "./position.js";
import type { Finding } from "./types.js";
import { applyWaivers, fileMode, parseWaivers } from "./waivers.js";

const css = `/* nervo-waive motion-no-infinite-decoration: the spinner shows that work is still running */
.spinner {
  color: red;
  animation: spin 1s infinite;
}
.other { animation: x 1s infinite; }
/* nervo-waive a11y-img-alt: floor rules can never be waived at all */
/* nervo-waive type-line-length: short */
/* nervo-waive no-such-rule: a reason that is long enough here */`;

const finding = (ruleId: string, line: number): Finding => ({
  ruleId,
  severity: "reflex",
  file: "a.css",
  line,
  col: 1,
  message: "x",
});

const sev = (id: string) =>
  ({
    "motion-no-infinite-decoration": "reflex",
    "a11y-img-alt": "floor",
    "type-line-length": "reflex",
  })[id] as "reflex" | "floor" | undefined;

describe("waivers", () => {
  const index = new LineIndex(css);
  const waivers = parseWaivers(css, parseCss(css).comments, (o) => index.at(o).line);

  it("parses rule id, reason and covers the following block", () => {
    expect(waivers[0]).toEqual({
      ruleId: "motion-no-infinite-decoration",
      reason: "the spinner shows that work is still running",
      fromLine: 1,
      toLine: 5,
    });
  });

  it("still covers the whole block when a child combinator (>) comes earlier in the file", () => {
    const text = `.list > li { margin: 0; }
/* nervo-waive motion-no-infinite-decoration: shows that loading is still in progress */
.skeleton {
  background: none;
  animation: shimmer 1s infinite;
}`;
    const at = new LineIndex(text);
    const [w] = parseWaivers(text, parseCss(text).comments, (o) => at.at(o).line);
    expect(w).toMatchObject({ fromLine: 2, toLine: 6 });
  });

  it("waives matching findings inside the range only", () => {
    const { findings } = applyWaivers(
      [finding("motion-no-infinite-decoration", 4), finding("motion-no-infinite-decoration", 6)],
      waivers,
      sev,
    );
    expect(findings[0]?.waived?.reason).toContain("spinner");
    expect(findings[1]?.waived).toBeUndefined();
  });

  it("rejects floor, short-reason and unknown-rule waivers with notes", () => {
    const { notes } = applyWaivers([], waivers, sev);
    expect(notes).toEqual([
      'line 7: "a11y-img-alt" is a floor rule and can\'t be waived',
      'line 8: waiver for "type-line-length" needs a reason of at least 20 characters',
      'line 9: nervo-waive names unknown rule "no-such-rule"',
    ]);
  });

  it("reads HTML comment waivers and the per-file mode", () => {
    const html = `<!-- nervo-waive layout-no-nested-cards: the pricing table needs an inner panel -->\n<div class="card">`;
    const comments = [
      { text: html.slice(4, html.indexOf("-->")), line: 1, end: html.indexOf("-->") + 3 },
    ];
    const idx = new LineIndex(html);
    expect(parseWaivers(html, comments, (o) => idx.at(o).line)[0]).toMatchObject({
      ruleId: "layout-no-nested-cards",
      toLine: 2,
    });
    expect(fileMode([{ text: " nervo-mode operate ", line: 1, end: 1 }])).toBe("operate");
  });
});
