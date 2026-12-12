// The chat box: a sheet on the right that talks to the hub's /api/chat. The
// hub needs the session token from index.html's <meta name="nervo-session">;
// it's sent as a bearer header, never put in a URL. Replies stream in as
// server-sent events read from the fetch body. Text is always set with
// textContent: model output is never parsed as HTML.

export interface Adapter {
  id: string;
  label: string;
  ready: boolean;
  detail: string;
  simulated?: boolean;
}

export interface ChatPanel {
  open(from?: HTMLElement): void;
  close(): void;
  readonly isOpen: boolean;
  /** Opens the panel and sends `text` (from the command palette). */
  ask(text: string): void;
}

export const MAX_MESSAGE = 8000;
const STORE_KEY = "nervo.chat.conversation";

type StreamEvent = { event: string; data: Record<string, unknown> };

/** Splits an SSE buffer into complete events and the unfinished rest. */
export function parseSse(buffer: string): { events: StreamEvent[]; rest: string } {
  const events: StreamEvent[] = [];
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  for (const block of blocks) {
    const event = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    if (!event || !data) continue;
    try {
      events.push({ event, data: JSON.parse(data) as Record<string, unknown> });
    } catch {
      // A broken line from the hub: skip it rather than stop the stream.
    }
  }
  return { events, rest };
}

export function sessionToken(doc: Document = document): string {
  return doc.querySelector<HTMLMetaElement>('meta[name="nervo-session"]')?.content ?? "";
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} missing`);
  return node as T;
}

/** A small, honest description of where the reply comes from. */
function brainLine(a: Adapter | undefined): { badge: string; kind: string; text: string } {
  if (!a) return { badge: "OFFLINE", kind: "offline", text: "No brain is available." };
  if (!a.ready) return { badge: "OFFLINE", kind: "offline", text: `${a.label}: ${a.detail}` };
  if (a.simulated) return { badge: "SIMULATED", kind: "simulated", text: a.detail };
  return { badge: "CONNECTED", kind: "connected", text: a.label };
}

export function createChat(opts: { onOpen?: () => void } = {}): ChatPanel {
  const panel = byId<HTMLElement>("chat");
  const log = byId<HTMLOListElement>("chat-log");
  const empty = byId<HTMLElement>("chat-empty");
  const form = byId<HTMLFormElement>("chat-form");
  const input = byId<HTMLTextAreaElement>("chat-input");
  const count = byId<HTMLElement>("chat-count");
  const send = byId<HTMLButtonElement>("chat-send");
  const stop = byId<HTMLButtonElement>("chat-stop");
  const select = byId<HTMLSelectElement>("chat-adapter");
  const badge = byId<HTMLElement>("chat-badge");
  const brainText = byId<HTMLElement>("chat-brain-text");
  const live = byId<HTMLElement>("chat-live");
  const opener = byId<HTMLButtonElement>("chat-open");
  const token = sessionToken();

  let adapters: Adapter[] = [];
  let conversation = sessionStorage.getItem(STORE_KEY) ?? undefined;
  let streaming: AbortController | undefined;
  let returnFocus: HTMLElement | undefined;
  let loading: Promise<void> | undefined;
  let historyLoaded: Promise<void> | undefined;

  const headers = (json = false): HeadersInit => ({
    Authorization: `Bearer ${token}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
  });

  function renderBrain(): void {
    const a = adapters.find((x) => x.id === select.value) ?? adapters[0];
    const line = brainLine(a);
    badge.textContent = line.badge;
    badge.dataset.kind = line.kind;
    brainText.textContent = line.text;
    send.disabled = !a?.ready || streaming !== undefined;
  }

  function renderCount(): void {
    count.textContent = `${input.value.length} / ${MAX_MESSAGE}`;
    count.classList.toggle("is-over", input.value.length > MAX_MESSAGE * 0.95);
  }

  function bubble(role: "user" | "assistant" | "note", text: string, simulated = false) {
    const li = el("li", `chat-msg chat-msg--${role}`);
    const who = el(
      "p",
      "chat-who",
      role === "user" ? "You" : role === "note" ? "Nervo hub" : "Nervo",
    );
    if (simulated) who.append(" ", el("span", "chat-tag", "SIMULATED"));
    const body = el("p", "chat-text", text);
    li.append(who, body);
    log.append(li);
    empty.hidden = true;
    li.scrollIntoView({ block: "end" });
    return { li, body };
  }

  async function loadAdapters(): Promise<void> {
    try {
      const res = await fetch("/api/chat/adapters", { headers: headers() });
      if (!res.ok) throw new Error(`hub said ${res.status}`);
      const data = (await res.json()) as { adapters: Adapter[]; persistent: boolean };
      adapters = data.adapters;
      select.replaceChildren(
        ...adapters.map((a) => {
          const o = document.createElement("option");
          o.value = a.id;
          o.textContent = a.ready ? a.label : `${a.label} (not ready)`;
          return o;
        }),
      );
      select.disabled = adapters.length < 2;
      // Default to the first brain that is ready (a real one is listed before echo).
      const firstReady = adapters.find((a) => a.ready);
      if (firstReady) select.value = firstReady.id;
      byId<HTMLElement>("chat-keep").textContent = data.persistent
        ? "Chats are kept in this project's .nervo/chat folder (not in git)."
        : "This project has no .nervo/ folder, so chats are kept only until nervo view stops.";
    } catch (e) {
      adapters = [];
      brainText.textContent = `Can't reach the chat: ${e instanceof Error ? e.message : String(e)}`;
    }
    renderBrain();
  }

  async function loadHistory(): Promise<void> {
    if (!conversation) return;
    try {
      const res = await fetch(
        `/api/chat/history?conversation=${encodeURIComponent(conversation)}`,
        {
          headers: headers(),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        messages: { role: "user" | "assistant"; text: string; simulated?: boolean }[];
      };
      log.replaceChildren();
      for (const m of data.messages) bubble(m.role, m.text, m.simulated === true);
      empty.hidden = data.messages.length > 0;
    } catch {
      // History is a convenience; a new message still works.
    }
  }

  function setStreaming(ac: AbortController | undefined): void {
    streaming = ac;
    stop.hidden = ac === undefined;
    send.hidden = ac !== undefined;
    panel.setAttribute("aria-busy", String(ac !== undefined));
    renderBrain();
  }

  async function submit(text: string): Promise<void> {
    const message = text.trim();
    if (!message || streaming) return;
    if (message.length > MAX_MESSAGE) {
      bubble("note", `That message is over ${MAX_MESSAGE} characters. Shorten it and send again.`);
      return;
    }
    input.value = "";
    renderCount();
    const mine = bubble("user", message);
    const ac = new AbortController();
    setStreaming(ac);
    let reply: { li: HTMLLIElement; body: HTMLElement } | undefined;
    let simulated = false;
    let got = "";
    let ended = false;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: headers(true),
        body: JSON.stringify({ message, conversation, adapter: select.value || undefined }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        bubble("note", `Not sent: ${err.error ?? `the hub answered ${res.status}`}.`);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSse(buffer);
        buffer = parsed.rest;
        for (const ev of parsed.events) {
          if (ev.event === "meta") {
            conversation = String(ev.data.conversation);
            sessionStorage.setItem(STORE_KEY, conversation);
            simulated = ev.data.simulated === true;
            const kinds = (ev.data.scrubbed as string[] | undefined) ?? [];
            if (kinds.length > 0) {
              mine.body.textContent = "(sent with secrets removed, see the note below)";
              bubble(
                "note",
                `Removed before sending: ${kinds.join(", ")}. Secrets never go to a brain or into the chat file.`,
              );
            }
            reply = bubble("assistant", "", simulated);
            reply.li.setAttribute("aria-busy", "true");
          } else if (ev.event === "token" && reply) {
            got += String(ev.data.text);
            reply.body.textContent = got;
            reply.li.scrollIntoView({ block: "end" });
          } else if (ev.event === "done") {
            ended = true;
          } else if (ev.event === "error") {
            ended = true;
            bubble("note", `The brain stopped with an error: ${String(ev.data.message)}`);
          }
        }
      }
      if (!ended && !ac.signal.aborted) bubble("note", "The reply was cut off.");
    } catch (e) {
      if (!ac.signal.aborted)
        bubble("note", `Can't reach the hub: ${e instanceof Error ? e.message : String(e)}.`);
    } finally {
      if (ac.signal.aborted && reply) reply.body.textContent = `${got} [stopped]`;
      reply?.li.removeAttribute("aria-busy");
      if (got)
        live.textContent = `${simulated ? "Simulated reply" : "Reply"}: ${got.slice(0, 400)}`;
      setStreaming(undefined);
    }
  }

  function newChat(): void {
    streaming?.abort();
    conversation = undefined;
    sessionStorage.removeItem(STORE_KEY);
    log.replaceChildren();
    empty.hidden = false;
    input.focus();
  }

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void submit(input.value);
  });
  input.addEventListener("input", renderCount);
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      void submit(input.value);
    }
  });
  stop.addEventListener("click", () => {
    streaming?.abort();
    input.focus();
  });
  select.addEventListener("change", renderBrain);
  byId<HTMLButtonElement>("chat-new").addEventListener("click", newChat);
  byId<HTMLButtonElement>("chat-close").addEventListener("click", () => api.close());
  panel.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    ev.stopPropagation();
    if (streaming) streaming.abort();
    else api.close();
  });
  opener.addEventListener("click", () => (api.isOpen ? api.close() : api.open(opener)));
  renderCount();

  const api: ChatPanel = {
    get isOpen() {
      return !panel.hidden;
    },
    open(from) {
      returnFocus = from ?? (document.activeElement as HTMLElement | null) ?? undefined;
      opts.onOpen?.();
      panel.hidden = false;
      opener.setAttribute("aria-expanded", "true");
      // Brains can start or stop between opens (Ollama started later), so ask every time.
      historyLoaded ??= loadHistory();
      if (!streaming) loading = Promise.all([loadAdapters(), historyLoaded]).then(() => undefined);
      input.focus();
    },
    close() {
      if (panel.hidden) return;
      panel.hidden = true;
      opener.setAttribute("aria-expanded", "false");
      (returnFocus ?? opener).focus();
    },
    ask(text) {
      api.open(opener);
      input.value = text;
      renderCount();
      // Adapters load on first open; wait so the message goes to the chosen brain.
      void loading?.then(() => submit(text));
    },
  };
  return api;
}
