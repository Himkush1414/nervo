import type { Severity } from "../memory/schema.js";
import type { Finding } from "./types.js";
export declare const MIN_REASON_LENGTH = 20;
export interface Waiver {
    ruleId: string;
    reason: string;
    /** First and last line the waiver covers. */
    fromLine: number;
    toLine: number;
}
export interface CommentLike {
    text: string;
    line: number;
    end: number;
}
/**
 * Reads `nervo-waive <rule-id>: <reason>` comments. A waiver covers its own
 * line through the end of the next CSS block ("}") or the next tag (">"),
 * so a comment above a rule or element applies to all of it.
 */
export declare function parseWaivers(text: string, comments: CommentLike[], lineAt: (offset: number) => number): Waiver[];
/**
 * Marks findings covered by valid waivers. Floor rules can't be waived and
 * short reasons don't count; both produce a note so the author sees why.
 */
export declare function applyWaivers(findings: Finding[], waivers: Waiver[], severityOf: (ruleId: string) => Severity | undefined): {
    findings: Finding[];
    notes: string[];
};
/** Per-file mode override: a `nervo-mode operate` comment. */
export declare function fileMode(comments: CommentLike[]): string | undefined;
