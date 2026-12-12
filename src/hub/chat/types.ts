/**
 * The chat box talks to a "brain" through one interface, so echo, a local
 * Ollama model, the router and the (off by default) Anthropic API adapter are
 * interchangeable (round 3 plan file 17, B1).
 */

export type Role = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  text: string;
  ts: string;
  /** Which adapter wrote an assistant message. */
  adapter?: string;
  /** True when no real model produced it (echo). */
  simulated?: boolean;
}

export type ChatEvent =
  | { type: "token"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

/** What an adapter may receive (security plan S4). */
export type DataClass = "public" | "personal";

export interface AdapterStatus {
  ready: boolean;
  detail: string;
  simulated?: boolean;
}

export interface BrainAdapter {
  id: string;
  label: string;
  dataClasses: DataClass[];
  status(): Promise<AdapterStatus>;
  chat(req: {
    messages: Pick<ChatMessage, "role" | "text">[];
    signal: AbortSignal;
  }): AsyncIterable<ChatEvent>;
}
