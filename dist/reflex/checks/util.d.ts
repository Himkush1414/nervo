import type { CssDecl, CssRule } from "../css.js";
import { type MarkupElement } from "../markup.js";
import { type Utility } from "../tailwind.js";
import type { CheckContext, RawFinding } from "../types.js";
/** px value of a CSS length (px, rem, em at 16px). Undefined for %, vw, var() and friends. */
export declare function lengthPx(token: string): number | undefined;
/** Times in ms found in a value, in order. */
export declare function timesMs(value: string): number[];
/** Splits on top-level commas (not inside parentheses). */
export declare function splitCommas(value: string): string[];
/** Space-separated tokens, keeping functions like rgba(…) whole. */
export declare function tokens(value: string): string[];
export declare const decl: (rule: CssRule, ...props: string[]) => CssDecl | undefined;
export declare const declAt: (d: CssDecl, message: string, fixHint?: string) => RawFinding;
export declare const ruleAt: (r: CssRule, message: string, fixHint?: string) => RawFinding;
export declare const elAt: (el: MarkupElement, message: string, fixHint?: string) => RawFinding;
/** Rules that hold real declarations (not keyframe steps). */
export declare const styleRules: (ctx: CheckContext) => CssRule[];
/** Elements with their parsed Tailwind utilities (only those with classes). */
export declare function classed(ctx: CheckContext): {
    el: MarkupElement;
    utils: Utility[];
}[];
export declare const selectorText: (r: CssRule) => string;
