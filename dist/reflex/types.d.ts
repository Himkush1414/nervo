import type { Mode, Severity } from "../memory/schema.js";
import type { CssRule, CssSheet } from "./css.js";
import type { MarkupDoc } from "./markup.js";
import type { LineIndex } from "./position.js";
export type Lang = "css" | "html" | "jsx" | "tokens";
/** Facts from the project's design.tokens.json that checks compare against. */
export interface TokenInfo {
    /** Every colour token as #rrggbb, when it could be resolved. */
    colors: string[];
    /** Spacing scale in px (tokens under a group named space or spacing). */
    spacePx: number[];
    /** Font sizes in px (dimension tokens under font-size, fontSize, type or text groups). */
    fontSizesPx: number[];
}
export interface ProjectInfo {
    mode: Mode;
    tokens: TokenInfo | undefined;
}
/** A file after parsing, shared by every check that runs on it. */
export interface ParsedFile {
    /** Project-relative path with forward slashes. */
    path: string;
    text: string;
    lang: Lang;
    index: LineIndex;
    /** Stylesheets: the file itself (css) or its <style> blocks (html). */
    sheets: CssSheet[];
    /** Every CSS rule, including one pseudo-rule per inline style attribute. */
    rules: CssRule[];
    markup: MarkupDoc | undefined;
}
export interface CheckContext {
    file: ParsedFile;
    params: Record<string, unknown>;
    project: ProjectInfo;
}
export interface RawFinding {
    line: number;
    col: number;
    message: string;
    fixHint?: string;
}
/** One check implementation. The `impl` name links it to rules in the catalog. */
export interface Check {
    impl: string;
    langs: Lang[];
    run(ctx: CheckContext): RawFinding[];
}
export interface Finding {
    ruleId: string;
    severity: Severity;
    file: string;
    line: number;
    col: number;
    message: string;
    fixHint?: string;
    waived?: {
        reason: string;
    };
}
/** Number param with a default, for check implementations. */
export declare function numParam(ctx: CheckContext, key: string, fallback: number): number;
