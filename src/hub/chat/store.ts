import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isUlid } from "../../core/ulid.js";
import type { ChatMessage } from "./types.js";

/**
 * Keeps conversations: in memory always, and as JSON lines in
 * `.nervo/chat/<id>.jsonl` when the project has a `.nervo/` folder (which
 * `nervo init` gitignores). Nervo never creates `.nervo/` on its own.
 */
export class ChatStore {
  readonly #mem = new Map<string, ChatMessage[]>();
  readonly #dir: string | undefined;

  constructor(root?: string) {
    this.#dir = root && existsSync(join(root, ".nervo")) ? join(root, ".nervo", "chat") : undefined;
  }

  get persistent(): boolean {
    return this.#dir !== undefined;
  }

  history(id: string): ChatMessage[] {
    if (!isUlid(id)) return [];
    const cached = this.#mem.get(id);
    if (cached) return cached;
    const file = this.#dir && join(this.#dir, `${id}.jsonl`);
    if (!file || !existsSync(file)) return [];
    const msgs: ChatMessage[] = [];
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        msgs.push(JSON.parse(line) as ChatMessage);
      } catch {
        // A half-written last line from a crash: skip it.
      }
    }
    this.#mem.set(id, msgs);
    return msgs;
  }

  append(id: string, msg: ChatMessage): void {
    if (!isUlid(id)) throw new Error("conversation id must be a ULID");
    const msgs = this.history(id);
    msgs.push(msg);
    this.#mem.set(id, msgs);
    if (this.#dir) {
      mkdirSync(this.#dir, { recursive: true });
      appendFileSync(join(this.#dir, `${id}.jsonl`), `${JSON.stringify(msg)}\n`);
    }
  }
}
