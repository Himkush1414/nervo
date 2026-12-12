import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Append-only audit log of every action Nervo proposes or takes (round 3
 * plan file 28). One JSON line per entry in `.nervo/audit/YYYY-MM.jsonl`.
 * Each line carries the SHA-256 of the line before it (across months), so
 * an edited, removed or reordered line breaks the chain and `verify` finds
 * it. Entries hold ids, sizes, paths and hashes, never private content.
 */

export interface AuditEntry {
  kind: string;
  [field: string]: unknown;
}

export interface AuditLine extends AuditEntry {
  v: 1;
  seq: number;
  ts: string;
  prev: string;
}

export const GENESIS = "0".repeat(64);

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export class AuditLog {
  readonly dir: string;
  #prev = GENESIS;
  #seq = 0;
  readonly #now: () => Date;

  constructor(root: string, now: () => Date = () => new Date()) {
    this.dir = join(root, ".nervo", "audit");
    this.#now = now;
    const last = this.#files().at(-1);
    if (last) {
      const lines = readFileSync(join(this.dir, last), "utf8").split("\n").filter(Boolean);
      const tail = lines.at(-1);
      if (tail) {
        this.#prev = sha256(tail);
        this.#seq = (JSON.parse(tail) as AuditLine).seq;
      }
    }
  }

  #files(): string[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir)
      .filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f))
      .sort();
  }

  append(entry: AuditEntry): AuditLine {
    const now = this.#now();
    const line: AuditLine = {
      v: 1,
      seq: this.#seq + 1,
      ts: now.toISOString(),
      prev: this.#prev,
      ...entry,
    };
    const text = JSON.stringify(line);
    mkdirSync(this.dir, { recursive: true });
    appendFileSync(join(this.dir, `${line.ts.slice(0, 7)}.jsonl`), `${text}\n`);
    this.#prev = sha256(text);
    this.#seq = line.seq;
    return line;
  }

  /** Walks every file in order and checks each line's link to the one before. */
  verify(): { ok: true; lines: number } | { ok: false; lines: number; file: string; line: number } {
    let prev = GENESIS;
    let count = 0;
    for (const file of this.#files()) {
      const lines = readFileSync(join(this.dir, file), "utf8").split("\n").filter(Boolean);
      for (let i = 0; i < lines.length; i++) {
        const text = lines[i] as string;
        let parsed: AuditLine | undefined;
        try {
          parsed = JSON.parse(text) as AuditLine;
        } catch {
          parsed = undefined;
        }
        if (!parsed || parsed.prev !== prev) return { ok: false, lines: count, file, line: i + 1 };
        prev = sha256(text);
        count += 1;
      }
    }
    return { ok: true, lines: count };
  }
}
