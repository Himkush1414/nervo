import { type CssRule, type CssSheet, parseCss, parseDeclarations } from "./css.js";
import { parseMarkup } from "./markup.js";
import { LineIndex } from "./position.js";
import type { Lang, ParsedFile } from "./types.js";

/** Picks the language from the file name. Returns undefined for files Nervo doesn't lint. */
export function detectLang(path: string): Lang | undefined {
  const p = path.toLowerCase();
  if (p.endsWith(".tokens.json") || p.endsWith("/design.tokens.json") || p === "design.tokens.json")
    return "tokens";
  if (p.endsWith(".css")) return "css";
  if (/\.(html?|vue|svelte|astro)$/.test(p)) return "html";
  if (/\.(jsx|tsx|js|mjs)$/.test(p)) return "jsx";
  return undefined;
}

/** Parses a file once for all checks. */
export function parseFile(path: string, text: string, lang: Lang): ParsedFile {
  const index = new LineIndex(text);
  const sheets: CssSheet[] = [];
  const markup =
    lang === "html" || lang === "jsx" ? parseMarkup(text, { jsx: lang === "jsx" }) : undefined;
  if (lang === "css") sheets.push(parseCss(text, 0, text.length, index));
  if (markup) for (const s of markup.styles) sheets.push(parseCss(text, s.start, s.end, index));

  const rules: CssRule[] = sheets.flatMap((s) => s.rules);
  if (markup) {
    for (const el of markup.elements) {
      const style = el.attrs.get("style");
      if (!style?.value) continue;
      // Inline style: parse the attribute value where it sits in the file.
      const valueStart = text.indexOf(style.value, el.start);
      if (valueStart === -1 || valueStart > el.openEnd) continue;
      rules.push({
        selectors: [el.tag],
        decls: parseDeclarations(text, valueStart, valueStart + style.value.length, index),
        line: el.line,
        col: el.col,
        atRules: [],
        inKeyframes: false,
      });
    }
  }
  return { path, text, lang, index, sheets, rules, markup };
}

/** Every comment in the file, for waivers and mode overrides. */
export function fileComments(file: ParsedFile): { text: string; line: number; end: number }[] {
  return [...file.sheets.flatMap((s) => s.comments), ...(file.markup?.comments ?? [])];
}
