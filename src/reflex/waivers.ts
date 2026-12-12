import type { Severity } from "../memory/schema.js";
import type { Finding } from "./types.js";

export const MIN_REASON_LENGTH = 20;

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

const WAIVE = /nervo-waive\s+([a-z0-9-]+)\s*:\s*([^*\n]*?)\s*(?:-->|\*\/|$)/i;

/**
 * Reads `nervo-waive <rule-id>: <reason>` comments. A waiver covers its own
 * line through the end of the next CSS block ("}") or the next tag (">"),
 * so a comment above a rule or element applies to all of it.
 */
export function parseWaivers(
  text: string,
  comments: CommentLike[],
  lineAt: (offset: number) => number,
): Waiver[] {
  const out: Waiver[] = [];
  for (const c of comments) {
    const m = WAIVE.exec(c.text.trim());
    if (!m?.[1]) continue;
    const reason = (m[2] ?? "").trim();
    const nextBrace = text.indexOf("}", c.end);
    // Only a real tag after the comment ends it: with no "<" left, indexOf(">", -1)
    // would find a CSS child combinator anywhere in the file, even before the comment.
    const open = text.indexOf("<", c.end);
    const nextTag = open === -1 ? -1 : text.indexOf(">", open);
    const ends = [nextBrace, nextTag].filter((n) => n !== -1);
    const stop = ends.length > 0 ? Math.min(...ends) : c.end;
    out.push({ ruleId: m[1], reason, fromLine: c.line, toLine: Math.max(c.line, lineAt(stop)) });
  }
  return out;
}

/**
 * Marks findings covered by valid waivers. Floor rules can't be waived and
 * short reasons don't count; both produce a note so the author sees why.
 */
export function applyWaivers(
  findings: Finding[],
  waivers: Waiver[],
  severityOf: (ruleId: string) => Severity | undefined,
): { findings: Finding[]; notes: string[] } {
  const notes: string[] = [];
  const valid: Waiver[] = [];
  for (const w of waivers) {
    const sev = severityOf(w.ruleId);
    if (sev === undefined)
      notes.push(`line ${w.fromLine}: nervo-waive names unknown rule "${w.ruleId}"`);
    else if (sev === "floor")
      notes.push(`line ${w.fromLine}: "${w.ruleId}" is a floor rule and can't be waived`);
    else if (w.reason.length < MIN_REASON_LENGTH) {
      notes.push(
        `line ${w.fromLine}: waiver for "${w.ruleId}" needs a reason of at least ${MIN_REASON_LENGTH} characters`,
      );
    } else valid.push(w);
  }
  const out = findings.map((f) => {
    const w = valid.find(
      (x) => x.ruleId === f.ruleId && f.line >= x.fromLine && f.line <= x.toLine,
    );
    return w ? { ...f, waived: { reason: w.reason } } : f;
  });
  return { findings: out, notes };
}

/** Per-file mode override: a `nervo-mode operate` comment. */
export function fileMode(comments: CommentLike[]): string | undefined {
  for (const c of comments) {
    const m = /nervo-mode\s+(persuade|operate|read|experience)\b/.exec(c.text);
    if (m) return m[1];
  }
  return undefined;
}
