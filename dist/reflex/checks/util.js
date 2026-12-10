import { classList } from "../markup.js";
import { utilities } from "../tailwind.js";
/** px value of a CSS length (px, rem, em at 16px). Undefined for %, vw, var() and friends. */
export function lengthPx(token) {
    const m = /^(-?\d*\.?\d+)(px|rem|em)?$/i.exec(token.trim());
    if (!m)
        return undefined;
    const n = Number(m[1]);
    const unit = (m[2] ?? "").toLowerCase();
    if (unit === "rem" || unit === "em")
        return n * 16;
    if (unit === "px" || n === 0)
        return n;
    return undefined;
}
/** Times in ms found in a value, in order. */
export function timesMs(value) {
    return [...value.matchAll(/(?<![\w-])(\d*\.?\d+)(ms|s)\b/gi)].map((m) => (m[2] ?? "").toLowerCase() === "s" ? Number(m[1]) * 1000 : Number(m[1]));
}
/** Splits on top-level commas (not inside parentheses). */
export function splitCommas(value) {
    const out = [];
    let depth = 0;
    let last = 0;
    for (let i = 0; i < value.length; i++) {
        if (value[i] === "(")
            depth++;
        else if (value[i] === ")")
            depth--;
        else if (value[i] === "," && depth === 0) {
            out.push(value.slice(last, i).trim());
            last = i + 1;
        }
    }
    out.push(value.slice(last).trim());
    return out.filter(Boolean);
}
/** Space-separated tokens, keeping functions like rgba(…) whole. */
export function tokens(value) {
    const out = [];
    let depth = 0;
    let cur = "";
    for (const c of value) {
        if (c === "(")
            depth++;
        if (c === ")")
            depth--;
        if (/\s/.test(c) && depth === 0) {
            if (cur)
                out.push(cur);
            cur = "";
        }
        else
            cur += c;
    }
    if (cur)
        out.push(cur);
    return out;
}
export const decl = (rule, ...props) => [...rule.decls].reverse().find((d) => props.includes(d.prop));
export const declAt = (d, message, fixHint) => ({
    line: d.line,
    col: d.col,
    message,
    ...(fixHint ? { fixHint } : {}),
});
export const ruleAt = (r, message, fixHint) => ({
    line: r.line,
    col: r.col,
    message,
    ...(fixHint ? { fixHint } : {}),
});
export const elAt = (el, message, fixHint) => ({
    line: el.line,
    col: el.col,
    message,
    ...(fixHint ? { fixHint } : {}),
});
/** Rules that hold real declarations (not keyframe steps). */
export const styleRules = (ctx) => ctx.file.rules.filter((r) => !r.inKeyframes);
/** Elements with their parsed Tailwind utilities (only those with classes). */
export function classed(ctx) {
    return (ctx.file.markup?.elements ?? [])
        .map((el) => ({ el, utils: utilities(classList(el)) }))
        .filter((x) => x.utils.length > 0);
}
export const selectorText = (r) => r.selectors.join(", ");
//# sourceMappingURL=util.js.map