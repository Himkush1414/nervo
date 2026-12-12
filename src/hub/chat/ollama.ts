import type { AdapterStatus, BrainAdapter, ChatEvent, ChatMessage } from "./types.js";

/**
 * A local model through Ollama's own HTTP API (POST /api/chat, streamed as
 * NDJSON; GET /api/tags; GET /api/version; docs.ollama.com/api, read
 * 2026-12-12). Nervo never installs Ollama or pulls a model: it only looks
 * for one already running on this computer and says what's missing.
 */

export interface OllamaOptions {
  /** Must be this computer (loopback). Default http://127.0.0.1:11434. */
  baseUrl?: string;
  /** Model to use; default the first installed one. */
  model?: string;
  fetch?: typeof fetch;
  /** How long status checks wait (ms). */
  timeoutMs?: number;
}

export const SYSTEM_PROMPT =
  "You are Nervo's local assistant, running on the owner's own computer. You have no access to secrets, files, the internet or tools: never claim to have read, changed or sent anything. Be brief and practical. Say when you are unsure.";

const INSTALL_HINT =
  "Ollama isn't running on this computer. Nervo doesn't install it: get it from ollama.com, pull a model (check its licence on its model card), then reopen the chat.";

export function loopbackUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    throw new Error("The Ollama address must be http on this computer (127.0.0.1 or localhost).");
  return url;
}

interface Tag {
  name: string;
  size?: number;
  details?: { parameter_size?: string; quantization_level?: string };
}

export class OllamaAdapter implements BrainAdapter {
  readonly id = "ollama";
  readonly label = "Local model (Ollama)";
  readonly dataClasses = ["public", "personal"] as Array<"public" | "personal">;
  readonly #base: URL;
  readonly #fetch: typeof fetch;
  readonly #timeout: number;
  readonly #wanted: string | undefined;
  #model: string | undefined;

  constructor(opts: OllamaOptions = {}) {
    this.#base = loopbackUrl(opts.baseUrl ?? "http://127.0.0.1:11434");
    this.#fetch = opts.fetch ?? fetch;
    this.#timeout = opts.timeoutMs ?? 1500;
    this.#wanted = opts.model;
  }

  get model(): string | undefined {
    return this.#model;
  }

  async #get<T>(path: string): Promise<T> {
    const res = await this.#fetch(new URL(path, this.#base), {
      signal: AbortSignal.timeout(this.#timeout),
    });
    if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
    return (await res.json()) as T;
  }

  async status(): Promise<AdapterStatus> {
    let version: string;
    try {
      version = (await this.#get<{ version: string }>("/api/version")).version;
    } catch {
      this.#model = undefined;
      return { ready: false, detail: INSTALL_HINT };
    }
    let tags: Tag[];
    try {
      tags = (await this.#get<{ models: Tag[] }>("/api/tags")).models ?? [];
    } catch (e) {
      return {
        ready: false,
        detail: `Ollama ${version} is running but its model list failed: ${String(e)}`,
      };
    }
    if (tags.length === 0)
      return {
        ready: false,
        detail: `Ollama ${version} is running but has no models. Pull one (ollama pull <name>; check its licence first), then reopen the chat.`,
      };
    const pick = this.#wanted ? tags.find((t) => t.name === this.#wanted) : tags[0];
    if (!pick)
      return {
        ready: false,
        detail: `Model ${this.#wanted} isn't installed. Installed: ${tags.map((t) => t.name).join(", ")}.`,
      };
    this.#model = pick.name;
    const size = pick.size ? `, ${(pick.size / 1e9).toFixed(1)} GB` : "";
    return {
      ready: true,
      detail: `${pick.name} on this computer (Ollama ${version}${size}). Small local models are far below Claude for design and code.`,
    };
  }

  async *chat(req: {
    messages: Pick<ChatMessage, "role" | "text">[];
    signal: AbortSignal;
  }): AsyncIterable<ChatEvent> {
    if (!this.#model) {
      const s = await this.status();
      if (!s.ready) return yield { type: "error", message: s.detail };
    }
    const res = await this.#fetch(new URL("/api/chat", this.#base), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.#model,
        stream: true,
        // Reasoning would arrive in message.thinking first; the chat shows answers only.
        think: false,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...req.messages.map((m) => ({ role: m.role, content: m.text })),
        ],
      }),
      signal: req.signal,
    });
    if (!res.ok || !res.body) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return yield { type: "error", message: `Ollama: ${err.error ?? `HTTP ${res.status}`}` };
    }
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;
    const lines = function* (final: boolean) {
      const parts = buffer.split("\n");
      buffer = final ? "" : (parts.pop() ?? "");
      for (const line of parts) if (line.trim()) yield line;
    };
    const handle = (line: string): ChatEvent | undefined => {
      let obj: { message?: { content?: string }; done?: boolean; error?: string };
      try {
        obj = JSON.parse(line);
      } catch {
        return undefined;
      }
      if (obj.error) return { type: "error", message: `Ollama: ${obj.error}` };
      if (obj.done) {
        finished = true;
        return { type: "done" };
      }
      const text = obj.message?.content;
      return text ? { type: "token", text } : undefined;
    };
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      for (const line of lines(false)) {
        const ev = handle(line);
        if (!ev) continue;
        yield ev;
        if (ev.type !== "token") return;
      }
    }
    buffer += decoder.decode();
    for (const line of lines(true)) {
      const ev = handle(line);
      if (!ev) continue;
      yield ev;
      if (ev.type !== "token") return;
    }
    // A stream that ends without done: true is incomplete (Ollama docs).
    if (!finished && !req.signal.aborted)
      yield { type: "error", message: "Ollama stopped before finishing the reply." };
  }
}
