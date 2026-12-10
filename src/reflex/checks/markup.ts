import { classList, type MarkupElement } from "../markup.js";
import { setsAspectRatio, utilities } from "../tailwind.js";
import type { Check, CheckContext, RawFinding } from "../types.js";

const at = (el: MarkupElement, message: string, fixHint?: string): RawFinding => ({
  line: el.line,
  col: el.col,
  message,
  ...(fixHint ? { fixHint } : {}),
});

const elements = (ctx: CheckContext) => ctx.file.markup?.elements ?? [];
const attrValue = (el: MarkupElement, name: string) => el.attrs.get(name)?.value;
const hasNonEmpty = (el: MarkupElement, name: string) => {
  const a = el.attrs.get(name);
  return a !== undefined && (a.dynamic || (a.value !== undefined && a.value.trim() !== ""));
};

function ancestors(ctx: CheckContext, el: MarkupElement): MarkupElement[] {
  const out: MarkupElement[] = [];
  const all = elements(ctx);
  let p = el.parent;
  while (p !== -1) {
    const parent = all[p];
    if (!parent) break;
    out.push(parent);
    p = parent.parent;
  }
  return out;
}

const imgAlt: Check = {
  impl: "img-alt",
  langs: ["html", "jsx"],
  run(ctx) {
    return elements(ctx)
      .filter((el) => el.tag === "img" || el.tag === "Image")
      .filter((el) => !el.attrs.has("alt"))
      .filter(
        (el) =>
          attrValue(el, "aria-hidden") !== "true" &&
          !/^(presentation|none)$/.test(attrValue(el, "role") ?? ""),
      )
      .map((el) =>
        at(
          el,
          "Image has no alt attribute.",
          'Add alt="…" saying what the image shows, or alt="" if it is purely decorative.',
        ),
      );
  },
};

const NOT_LABELLED_TYPES = new Set(["hidden", "submit", "button", "reset", "image"]);

const labelInputs: Check = {
  impl: "label-inputs",
  langs: ["html", "jsx"],
  run(ctx) {
    const all = elements(ctx);
    const labelFor = new Set(
      all
        .filter((e) => e.tag === "label")
        .map((e) => attrValue(e, "for"))
        .filter(Boolean),
    );
    const dynamicFor = all.some((e) => e.tag === "label" && e.attrs.get("for")?.dynamic);
    return all
      .filter((el) => ["input", "select", "textarea"].includes(el.tag))
      .filter(
        (el) =>
          !(
            el.tag === "input" &&
            NOT_LABELLED_TYPES.has((attrValue(el, "type") ?? "text").toLowerCase())
          ),
      )
      .filter((el) => {
        if (hasNonEmpty(el, "aria-label") || hasNonEmpty(el, "aria-labelledby")) return false;
        const id = el.attrs.get("id");
        if (id?.value && labelFor.has(id.value)) return false;
        if (id?.dynamic && dynamicFor) return false;
        return !ancestors(ctx, el).some((a) => a.tag === "label");
      })
      .map((el) =>
        at(
          el,
          `<${el.tag}> has no label${el.attrs.has("placeholder") ? " (a placeholder is not a label)" : ""}.`,
          `Add <label for="…"> matching its id, wrap it in <label>, or give it aria-label.`,
        ),
      );
  },
};

const headingOrder: Check = {
  impl: "heading-order",
  langs: ["html", "jsx"],
  run(ctx) {
    const out: RawFinding[] = [];
    let prev: number | undefined;
    let h1s = 0;
    for (const el of elements(ctx)) {
      const m = /^h([1-6])$/.exec(el.tag);
      if (!m) continue;
      const level = Number(m[1]);
      if (level === 1 && ++h1s > 1) {
        out.push(
          at(
            el,
            "More than one h1 on the page.",
            "Keep one h1 for the main topic and use h2 for sections.",
          ),
        );
      } else if (prev !== undefined && level > prev + 1) {
        out.push(
          at(
            el,
            `Heading jumps from h${prev} to h${level}.`,
            `Use h${prev + 1} here and size it with CSS if needed.`,
          ),
        );
      }
      prev = level;
    }
    return out;
  },
};

const htmlLang: Check = {
  impl: "html-lang",
  langs: ["html", "jsx"],
  run(ctx) {
    return elements(ctx)
      .filter((el) => el.tag === "html" && !hasNonEmpty(el, "lang"))
      .map((el) =>
        at(
          el,
          "The <html> element has no lang attribute.",
          'Add lang="en" (or the page\'s language).',
        ),
      );
  },
};

const imgDimensions: Check = {
  impl: "img-dimensions",
  langs: ["html", "jsx"],
  run(ctx) {
    return elements(ctx)
      .filter((el) => el.tag === "img")
      .filter((el) => !(el.attrs.has("width") && el.attrs.has("height")))
      .filter((el) => !/aspect-ratio\s*:/.test(attrValue(el, "style") ?? ""))
      .filter((el) => !utilities(classList(el)).some(setsAspectRatio))
      .map((el) =>
        at(
          el,
          "Image has no width and height, so the page jumps when it loads.",
          "Add width and height attributes matching the image, or set aspect-ratio in CSS.",
        ),
      );
  },
};

const VAGUE = new Set([
  "click here",
  "here",
  "read more",
  "learn more",
  "more",
  "click",
  "this",
  "link",
  "this link",
  "more info",
  "details",
]);

const vagueLinkText: Check = {
  impl: "vague-link-text",
  langs: ["html", "jsx"],
  run(ctx) {
    return elements(ctx)
      .filter((el) => el.tag === "a" || el.tag === "button" || el.tag === "Link")
      .filter((el) => !hasNonEmpty(el, "aria-label"))
      .filter((el) =>
        VAGUE.has(
          el.text
            .toLowerCase()
            .replace(/[.!…→›»]+$/u, "")
            .trim(),
        ),
      )
      .map((el) =>
        at(
          el,
          `"${el.text}" doesn't say what this ${el.tag === "button" ? "button does" : "link opens"}.`,
          'Name the action or destination, e.g. "Compare plans".',
        ),
      );
  },
};

const isCard = (el: MarkupElement) =>
  el.tag === "Card" ||
  classList(el).some((c) => /^(card|[a-z0-9]+-card|card--[a-z0-9-]+)$/.test(c));

const nestedCards: Check = {
  impl: "nested-cards",
  langs: ["html", "jsx"],
  run(ctx) {
    return elements(ctx)
      .filter((el) => isCard(el) && ancestors(ctx, el).some(isCard))
      .map((el) =>
        at(
          el,
          "A card is nested inside another card.",
          "Group the inner content with spacing, a divider or a heading instead.",
        ),
      );
  },
};

const CLAIM_NOUNS =
  "customers|users|teams|companies|clients|downloads|installs|members|businesses|developers|people|reviews|stars|countries|subscribers|brands|creators";
const BIG_NUMBER = new RegExp(
  `(\\b\\d{1,3}(?:[,.]\\d{3})+\\+?|\\b\\d+(?:\\.\\d+)?\\s?[kKmM]\\+?|\\b\\d{2,}\\+)(?:\\s+\\S+){0,3}?\\s+(?:${CLAIM_NOUNS})\\b`,
  "i",
);
const RATING = /\b[0-5](?:\.\d)?\s*(?:\/\s*5|out of 5|stars?)\b/i;
const PLACEHOLDER = /\[[A-Z][A-Z0-9 ,.'’()-]{3,}\]|\bTODO\b|PLACEHOLDER/;

const inventedFacts: Check = {
  impl: "invented-facts",
  langs: ["html", "jsx"],
  run(ctx) {
    const doc = ctx.file.markup;
    if (!doc) return [];
    const sourced = doc.comments
      .filter((c) => /nervo-source\s*:/.test(c.text))
      .map((c) => c.endLine);
    const isSourced = (line: number) => sourced.some((s) => line - s >= 0 && line - s <= 3);
    const out: RawFinding[] = [];
    for (const t of doc.texts) {
      if (PLACEHOLDER.test(t.text) || isSourced(t.line)) continue;
      const pos = ctx.file.index.at(t.offset);
      if (BIG_NUMBER.test(t.text)) {
        out.push({
          ...pos,
          message: `Unsourced claim: "${t.text.slice(0, 60)}".`,
          fixHint:
            "Use a figure from PRODUCT.md with a nervo-source comment, or a clear [PLACEHOLDER].",
        });
      } else if (RATING.test(t.text)) {
        out.push({
          ...pos,
          message: `Unsourced rating: "${t.text.slice(0, 60)}".`,
          fixHint: "Cite the real rating with a nervo-source comment, or use a [PLACEHOLDER].",
        });
      }
    }
    for (const el of doc.elements.filter((e) => e.tag === "blockquote")) {
      if (PLACEHOLDER.test(el.text) || isSourced(el.line)) continue;
      out.push(
        at(
          el,
          "Testimonial without a source.",
          "Use a real quote with permission and a nervo-source comment, or a clear [PLACEHOLDER].",
        ),
      );
    }
    return out;
  },
};

export const markupChecks: Check[] = [
  imgAlt,
  labelInputs,
  headingOrder,
  htmlLang,
  imgDimensions,
  vagueLinkText,
  nestedCards,
  inventedFacts,
];
