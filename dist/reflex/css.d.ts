import { LineIndex } from "./position.js";
export interface CssDecl {
    /** Lowercased property name, e.g. "background-color". */
    prop: string;
    /** Value without !important, trimmed. */
    value: string;
    important: boolean;
    line: number;
    col: number;
}
export interface CssRule {
    /** Selectors split on top-level commas. "@font-face" for font-face blocks. */
    selectors: string[];
    decls: CssDecl[];
    line: number;
    col: number;
    /** Enclosing at-rule preludes, outermost first, e.g. ["@media (max-width: 600px)"]. */
    atRules: string[];
    /** True for the from/to/% blocks inside @keyframes. */
    inKeyframes: boolean;
}
export interface CssComment {
    text: string;
    line: number;
    endLine: number;
    /** Offset just after the comment, for waiver scoping. */
    end: number;
}
export interface CssSheet {
    rules: CssRule[];
    /** Every at-rule prelude seen, e.g. "@media (prefers-reduced-motion: reduce)". */
    atRules: string[];
    comments: CssComment[];
}
/** Parses `prop: value; ...` between start and end (a block body or a style attribute). */
export declare function parseDeclarations(text: string, start?: number, end?: number, index?: LineIndex): CssDecl[];
/** Parses a stylesheet (or the part of a file between start and end, e.g. a <style> block). */
export declare function parseCss(text: string, start?: number, end?: number, index?: LineIndex): CssSheet;
/** True when a selector targets a :hover, :focus or similar state of its subject. */
export declare function hasPseudo(selector: string, pseudo: string): boolean;
/** Strips pseudo-classes and pseudo-elements, e.g. ".btn:hover::after" → ".btn". */
export declare function baseSelector(selector: string): string;
