import type { AdapterStatus, BrainAdapter, ChatEvent, ChatMessage } from "./types.js";

/**
 * A stand-in brain with no model behind it. It says so in every reply, so
 * the chat box, streaming, signals and storage can be used and tested before
 * a real model is connected. Every reply is marked SIMULATED.
 */
export class EchoAdapter implements BrainAdapter {
  readonly id = "echo";
  readonly label = "Echo (simulated)";
  readonly dataClasses = ["public", "personal"] as Array<"public" | "personal">;

  constructor(readonly delayMs = 12) {}

  async status(): Promise<AdapterStatus> {
    return { ready: true, detail: "No model: replies are simulated.", simulated: true };
  }

  async *chat(req: {
    messages: Pick<ChatMessage, "role" | "text">[];
    signal: AbortSignal;
  }): AsyncIterable<ChatEvent> {
    const last = [...req.messages].reverse().find((m) => m.role === "user")?.text ?? "";
    for (const piece of tokens(reply(last, req.messages.length))) {
      if (req.signal.aborted) return;
      if (this.delayMs > 0) await sleep(this.delayMs, req.signal);
      if (req.signal.aborted) return;
      yield { type: "token", text: piece };
    }
    yield { type: "done" };
  }
}

export function reply(message: string, turns: number): string {
  const words = message.trim().split(/\s+/).filter(Boolean).length;
  const quoted = message
    .trim()
    .split(/\r?\n/)
    .slice(0, 6)
    .map((l) => `> ${l.slice(0, 200)}`)
    .join("\n");
  const asks = /\?\s*$/.test(message.trim()) ? "a question" : "a message";
  return [
    `SIMULATED: no model is connected, so this is an echo, not an answer.`,
    "",
    `You sent ${asks} of ${words} word${words === 1 ? "" : "s"} (turn ${Math.ceil(turns / 2)}):`,
    "",
    quoted,
    "",
    "To get real answers, connect a brain: a local Ollama model, or later the router.",
  ].join("\n");
}

/** Splits text into word-sized pieces that keep their whitespace. */
export function tokens(text: string): string[] {
  return text.match(/\s*\S+|\s+$/g) ?? [];
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((ok) => {
    const t = setTimeout(ok, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        ok();
      },
      { once: true },
    );
  });
}
