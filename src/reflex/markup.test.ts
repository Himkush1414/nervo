import { describe, expect, it } from "vitest";
import { classList, parseMarkup } from "./markup.js";

describe("parseMarkup (html)", () => {
  const html = `<!doctype html>
<html lang="en">
<head><title>Home  page</title>
<style>.a { color: red }</style>
<script>if (a < b) { document.write("<p>") }</script>
</head>
<body>
  <!-- nervo-waive x-y: reason -->
  <a href="/x" class="btn  primary">Read <span>more</span></a>
  <img src=a.png alt="">
  <input type="email" disabled>
</body>
</html>`;
  const doc = parseMarkup(html, { jsx: false });

  it("finds elements with tags, attributes, positions and parents", () => {
    const tags = doc.elements.map((e) => e.tag);
    expect(tags).toEqual([
      "html",
      "head",
      "title",
      "style",
      "script",
      "body",
      "a",
      "span",
      "img",
      "input",
    ]);
    const a = doc.elements.find((e) => e.tag === "a");
    expect(a?.attrs.get("href")?.value).toBe("/x");
    expect(a && classList(a)).toEqual(["btn", "primary"]);
    expect(a?.line).toBe(9);
    expect(doc.elements[a?.parent ?? -1]?.tag).toBe("body");
    const input = doc.elements.find((e) => e.tag === "input");
    expect(input?.attrs.get("disabled")).toMatchObject({ value: undefined, dynamic: false });
    expect(doc.elements.find((e) => e.tag === "img")?.attrs.get("src")?.value).toBe("a.png");
  });

  it("collects nested text, raw title text, comments and style ranges", () => {
    expect(doc.elements.find((e) => e.tag === "a")?.text).toBe("Read more");
    expect(doc.elements.find((e) => e.tag === "title")?.text).toBe("Home page");
    expect(doc.comments.map((c) => c.text.trim())).toEqual(["nervo-waive x-y: reason"]);
    const s = doc.styles[0];
    expect(s && html.slice(s.start, s.end)).toBe(".a { color: red }");
  });

  it("does not treat script contents as markup", () => {
    expect(doc.elements.filter((e) => e.tag === "p")).toHaveLength(0);
  });

  it("does not nest elements under void elements", () => {
    const d = parseMarkup(`<p><img src="a"><span>x</span></p>`, { jsx: false });
    expect(d.elements.map((e) => [e.tag, d.elements[e.parent]?.tag])).toEqual([
      ["p", undefined],
      ["img", "p"],
      ["span", "p"],
    ]);
  });
});

describe("parseMarkup (jsx)", () => {
  const tsx = `import Image from "next/image";
// nervo-waive a11y-x: line comment
const cmp = (a: number, b: number) => a < b;
function useThing<T>(x: T) { return x; }
const s = "<div>not a tag</div>";
export function Card({ items }: { items: string[] }) {
  return (
    <section className="card" aria-label={label}>
      {/* nervo-waive y-z: jsx comment */}
      <h2 className={"title"}>Don't {count} stop</h2>
      {items.map((i) => <li key={i} className={\`row\`}>{i}</li>)}
      <Image src="/a.png" alt="" fill />
      <input {...props} htmlFor="q" />
      <></>
    </section>
  );
}`;
  const doc = parseMarkup(tsx, { jsx: true });

  it("finds JSX elements and ignores comparisons, generics and strings", () => {
    expect(doc.elements.map((e) => e.tag)).toEqual(["section", "h2", "li", "Image", "input", ""]);
  });

  it("normalises className and htmlFor, and marks dynamic values", () => {
    const section = doc.elements[0];
    expect(section && classList(section)).toEqual(["card"]);
    expect(section?.attrs.get("aria-label")).toMatchObject({ dynamic: true, value: undefined });
    expect(doc.elements[1]?.attrs.get("class")?.value).toBe("title");
    expect(doc.elements[2]?.attrs.get("class")?.value).toBe("row");
    expect(doc.elements[4]?.attrs.get("for")?.value).toBe("q");
  });

  it("keeps parents across expressions and collects children text", () => {
    expect(doc.elements[2]?.parent).toBe(0);
    expect(doc.elements[1]?.text).toBe("Don't stop");
  });

  it("collects // and {/* */} comments", () => {
    expect(doc.comments.map((c) => c.text.trim())).toEqual([
      "nervo-waive a11y-x: line comment",
      "nervo-waive y-z: jsx comment",
    ]);
  });

  it("survives broken markup", () => {
    expect(() => parseMarkup("<div <span class=", { jsx: false })).not.toThrow();
    expect(() => parseMarkup("return (<div>{oops", { jsx: true })).not.toThrow();
  });
});
