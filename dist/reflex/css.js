import { LineIndex } from "./position.js";
/**
 * Replaces comments and string contents with spaces (keeping length and
 * newlines), so structural characters inside them can't confuse the parser.
 */
function mask(text, start, end, comments, index) {
    const chars = text.slice(0, end).split("");
    let i = start;
    while (i < end) {
        const c = chars[i];
        if (c === "/" && chars[i + 1] === "*") {
            const close = text.indexOf("*/", i + 2);
            const stop = close === -1 || close + 2 > end ? end : close + 2;
            comments.push({
                text: text.slice(i + 2, close === -1 ? end : close),
                line: index.at(i).line,
                endLine: index.at(stop - 1).line,
                end: stop,
            });
            for (let k = i; k < stop; k++)
                if (chars[k] !== "\n")
                    chars[k] = " ";
            i = stop;
        }
        else if (c === '"' || c === "'") {
            let k = i + 1;
            while (k < end && chars[k] !== c && chars[k] !== "\n")
                k += chars[k] === "\\" ? 2 : 1;
            for (let m = i + 1; m < k && m < end; m++)
                chars[m] = "x";
            i = k + 1;
        }
        else
            i++;
    }
    return chars.join("");
}
function splitTopLevel(text, sep) {
    const out = [];
    let depth = 0;
    let last = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === "(" || c === "[")
            depth++;
        else if (c === ")" || c === "]")
            depth--;
        else if (c === sep && depth === 0) {
            out.push({ part: text.slice(last, i), offset: last });
            last = i + 1;
        }
    }
    out.push({ part: text.slice(last), offset: last });
    return out;
}
/** Parses `prop: value; ...` between start and end (a block body or a style attribute). */
export function parseDeclarations(text, start = 0, end = text.length, index = new LineIndex(text)) {
    const masked = mask(text, start, end, [], index);
    const decls = [];
    for (const { part, offset } of splitTopLevel(masked.slice(start, end), ";")) {
        const colon = part.indexOf(":");
        if (colon === -1)
            continue;
        const prop = part.slice(0, colon).trim().toLowerCase();
        if (!/^-?[a-z][a-z0-9-]*$|^--[a-z0-9-]+$/i.test(prop))
            continue;
        const abs = start + offset;
        const lead = part.length - part.trimStart().length;
        let raw = text.slice(abs + colon + 1, abs + part.length).trim();
        const important = /!\s*important\s*$/i.test(raw);
        if (important)
            raw = raw.replace(/!\s*important\s*$/i, "").trim();
        const pos = index.at(abs + lead);
        decls.push({ prop, value: raw, important, line: pos.line, col: pos.col });
    }
    return decls;
}
/** Parses a stylesheet (or the part of a file between start and end, e.g. a <style> block). */
export function parseCss(text, start = 0, end = text.length, index = new LineIndex(text)) {
    const comments = [];
    const m = mask(text, start, end, comments, index);
    const rules = [];
    const atRules = [];
    const stack = [];
    let segStart = start;
    const selectorsFor = (prelude) => {
        const own = splitTopLevel(prelude, ",")
            .map((s) => s.part.trim())
            .filter(Boolean);
        const parent = [...stack].reverse().find((f) => f.kind === "rule");
        if (!parent)
            return own;
        // CSS nesting: combine with the parent selectors.
        return parent.selectors.flatMap((p) => own.map((o) => (o.includes("&") ? o.replaceAll("&", p) : `${p} ${o}`)));
    };
    for (let i = start; i < end; i++) {
        const c = m[i];
        if (c === "{") {
            const prelude = m.slice(segStart, i).trim();
            const preludeText = text
                .slice(segStart, i)
                .replace(/\/\*[\s\S]*?\*\//g, " ")
                .trim();
            const lead = segStart + (m.slice(segStart, i).length - m.slice(segStart, i).trimStart().length);
            const inKeyframes = stack.some((f) => f.keyframes);
            if (prelude.startsWith("@") &&
                prelude.toLowerCase() !== "@font-face" &&
                !prelude.toLowerCase().startsWith("@page")) {
                atRules.push(preludeText.replace(/\s+/g, " "));
                stack.push({
                    kind: "at",
                    prelude: preludeText.replace(/\s+/g, " "),
                    selectors: [],
                    bodyStart: i + 1,
                    keyframes: /^@(-[a-z]+-)?keyframes\b/i.test(prelude),
                });
            }
            else {
                const pos = index.at(lead);
                const rule = {
                    selectors: prelude.startsWith("@")
                        ? [prelude.toLowerCase()]
                        : inKeyframes
                            ? [preludeText]
                            : selectorsFor(preludeText),
                    decls: [],
                    line: pos.line,
                    col: pos.col,
                    atRules: stack.filter((f) => f.kind === "at").map((f) => f.prelude),
                    inKeyframes,
                };
                rules.push(rule);
                stack.push({
                    kind: "rule",
                    prelude: preludeText,
                    selectors: rule.selectors,
                    bodyStart: i + 1,
                    rule,
                    keyframes: false,
                });
            }
            segStart = i + 1;
        }
        else if (c === "}") {
            const frame = stack.pop();
            if (frame?.rule)
                frame.rule.decls.push(...parseDeclarations(text, segStart, i, index));
            segStart = i + 1;
        }
        else if (c === ";") {
            const top = stack[stack.length - 1];
            if (top?.rule) {
                top.rule.decls.push(...parseDeclarations(text, segStart, i + 1, index));
            }
            else {
                const stmt = m.slice(segStart, i).trim();
                if (stmt.startsWith("@"))
                    atRules.push(text.slice(segStart, i).trim().replace(/\s+/g, " "));
            }
            segStart = i + 1;
        }
    }
    return { rules, atRules, comments };
}
/** True when a selector targets a :hover, :focus or similar state of its subject. */
export function hasPseudo(selector, pseudo) {
    return new RegExp(`:${pseudo}(?![a-z-])`, "i").test(selector);
}
/** Strips pseudo-classes and pseudo-elements, e.g. ".btn:hover::after" → ".btn". */
export function baseSelector(selector) {
    return selector.replace(/::?[a-z-]+(\([^)]*\))?/gi, "").trim();
}
//# sourceMappingURL=css.js.map