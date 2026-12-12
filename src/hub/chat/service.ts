import type { ServerResponse } from "node:http";
import { z } from "zod";
import type { EventBus } from "../../core/bus.js";
import { isUlid, ulid } from "../../core/ulid.js";
import type { ApiRoute } from "../../ui/server.js";
import { scrub } from "../scrub.js";
import type { ChatStore } from "./store.js";
import type { AdapterStatus, BrainAdapter } from "./types.js";

/**
 * The chat API behind the hub gateway:
 *   GET  /api/chat/adapters             adapters and whether they're ready
 *   GET  /api/chat/history?conversation history of one conversation
 *   POST /api/chat                      one turn, streamed back as SSE
 * Every message is scrubbed of secrets before it's stored or sent to an
 * adapter. Signals carry sizes and timings only, never message text.
 */

export const MAX_MESSAGE = 8000;
/** Turns of history an adapter sees. */
const CONTEXT_MESSAGES = 20;
/** Token-rate signals are aggregated, not sent per token. */
const RATE_EVERY_MS = 250;

const chatRequest = z.object({
  conversation: z.string().refine(isUlid, "must be a ULID").optional(),
  message: z.string().trim().min(1).max(MAX_MESSAGE),
  adapter: z.string().max(40).optional(),
});

export interface ChatServiceOptions {
  adapters: BrainAdapter[];
  store: ChatStore;
  bus: EventBus;
  /** Values to remove on top of the scrubber's patterns. */
  knownSecrets?: () => Iterable<string>;
  now?: () => number;
}

function sse(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

export function chatRoutes(opts: ChatServiceOptions): ApiRoute[] {
  const now = opts.now ?? Date.now;
  const byId = new Map(opts.adapters.map((a) => [a.id, a]));
  const emit = (nerve: string, source: string, payload: unknown) => {
    try {
      opts.bus.emit(nerve, source, payload);
    } catch {
      // Signals are for the map; a failed write never breaks the chat.
    }
  };

  return [
    {
      method: "GET",
      path: "/api/chat/adapters",
      perMinute: 60,
      handle: async ({ res }) => {
        const list = await Promise.all(
          opts.adapters.map(async (a) => ({
            id: a.id,
            label: a.label,
            ...(await a.status().catch((e: unknown) => ({
              ready: false,
              detail: e instanceof Error ? e.message : String(e),
            }))),
          })),
        );
        json(res, 200, { adapters: list, persistent: opts.store.persistent });
      },
    },
    {
      method: "GET",
      path: "/api/chat/history",
      perMinute: 120,
      handle: ({ res, url }) => {
        const id = url.searchParams.get("conversation") ?? "";
        if (!isUlid(id)) return json(res, 400, { error: "conversation must be a ULID" });
        json(res, 200, { conversation: id, messages: opts.store.history(id) });
      },
    },
    {
      method: "POST",
      path: "/api/chat",
      bodyLimit: 64 * 1024,
      perMinute: 30,
      handle: async ({ res, body }) => {
        const parsed = chatRequest.safeParse(body);
        if (!parsed.success)
          return json(res, 400, {
            error: parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "),
          });
        let adapter: BrainAdapter | undefined;
        let status: AdapterStatus = { ready: false, detail: "no adapter" };
        const check = (a: BrainAdapter) =>
          a.status().catch((): AdapterStatus => ({ ready: false, detail: "error" }));
        if (parsed.data.adapter) {
          adapter = byId.get(parsed.data.adapter);
          if (!adapter) return json(res, 400, { error: "unknown adapter" });
          status = await check(adapter);
        } else {
          // No choice made: the first adapter that is ready (a real one is listed before echo).
          for (const a of opts.adapters) {
            adapter = a;
            status = await check(a);
            if (status.ready) break;
          }
          if (!adapter) return json(res, 400, { error: "no adapters" });
        }
        if (!status.ready)
          return json(res, 409, { error: `${adapter.label} is not ready: ${status.detail}` });

        const known = [...(opts.knownSecrets?.() ?? [])];
        const clean = scrub(parsed.data.message, known);
        const conversation = parsed.data.conversation ?? ulid();
        const turn = ulid();
        const source = `brain.${adapter.id}`;
        opts.store.append(conversation, {
          id: turn,
          role: "user",
          text: clean.text,
          ts: new Date(now()).toISOString(),
        });
        emit("chat.request", source, {
          adapter: adapter.id,
          chars: clean.text.length,
          redactions: clean.redactions,
        });

        const abort = new AbortController();
        res.on("close", () => abort.abort());
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Accel-Buffering": "no",
        });
        sse(res, "meta", {
          conversation,
          turn,
          adapter: adapter.id,
          simulated: status.simulated === true,
          scrubbed: clean.kinds,
        });

        const history = opts.store.history(conversation).slice(-CONTEXT_MESSAGES);
        const started = now();
        let text = "";
        let count = 0;
        let windowCount = 0;
        let windowStart = started;
        let error: string | undefined;
        try {
          for await (const ev of adapter.chat({
            messages: history.map((m) => ({ role: m.role, text: m.text })),
            signal: abort.signal,
          })) {
            if (abort.signal.aborted) break;
            if (ev.type === "token") {
              text += ev.text;
              count += 1;
              windowCount += 1;
              sse(res, "token", { text: ev.text });
              const t = now();
              if (t - windowStart >= RATE_EVERY_MS) {
                emit("chat.tokens", source, {
                  adapter: adapter.id,
                  count: windowCount,
                  perSecond: Math.round((windowCount * 1000) / (t - windowStart)),
                });
                windowCount = 0;
                windowStart = t;
              }
            } else if (ev.type === "error") {
              error = ev.message;
              break;
            } else break;
          }
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
        }
        const aborted = abort.signal.aborted;
        if (text) {
          opts.store.append(conversation, {
            id: ulid(),
            role: "assistant",
            text: scrub(text, known).text,
            ts: new Date(now()).toISOString(),
            adapter: adapter.id,
            ...(status.simulated ? { simulated: true } : {}),
          });
        }
        emit("chat.done", source, {
          adapter: adapter.id,
          tokens: count,
          durationMs: Math.max(0, now() - started),
          outcome: error ? "error" : aborted ? "aborted" : "ok",
        });
        if (!aborted) {
          if (error) sse(res, "error", { message: scrub(error, known).text.slice(0, 300) });
          else sse(res, "done", { tokens: count });
          res.end();
        }
      },
    },
  ];
}
