import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eventLogPath, readLastSignals } from "../../core/eventlog.js";
import { projectBus } from "../../core/project-bus.js";
import { ulid } from "../../core/ulid.js";
import { startViewer, type ViewerServer } from "../../ui/server.js";
import { EchoAdapter, reply, tokens } from "./echo.js";
import { chatRoutes } from "./service.js";
import { ChatStore } from "./store.js";
import type { BrainAdapter, ChatEvent } from "./types.js";

const fakeKey = `sk-ant-api03-${"Zq9".repeat(12)}`;

describe("echo adapter", () => {
  it("says it is simulated and streams pieces that add up to the reply", async () => {
    const echo = new EchoAdapter(0);
    expect(await echo.status()).toMatchObject({ ready: true, simulated: true });
    let text = "";
    const types: string[] = [];
    for await (const ev of echo.chat({
      messages: [{ role: "user", text: "Is the hero too tall?" }],
      signal: new AbortController().signal,
    })) {
      types.push(ev.type);
      if (ev.type === "token") text += ev.text;
    }
    expect(text).toBe(reply("Is the hero too tall?", 1));
    expect(text).toMatch(/^SIMULATED: no model is connected/);
    expect(text).toContain("a question of 5 words");
    expect(text).toContain("> Is the hero too tall?");
    expect(types.at(-1)).toBe("done");
    expect(tokens("a  b\nc ").join("")).toBe("a  b\nc ");
  });

  it("stops when aborted", async () => {
    const ac = new AbortController();
    const seen: ChatEvent[] = [];
    for await (const ev of new EchoAdapter(5).chat({
      messages: [{ role: "user", text: "hello" }],
      signal: ac.signal,
    })) {
      seen.push(ev);
      if (seen.length === 3) ac.abort();
    }
    expect(seen).toHaveLength(3);
    expect(seen.some((e) => e.type === "done")).toBe(false);
  });
});

describe("chat store", () => {
  it("writes JSON lines only when the project has .nervo/", () => {
    const bare = mkdtempSync(join(tmpdir(), "nervo-chat-bare-"));
    const mem = new ChatStore(bare);
    const id = ulid();
    mem.append(id, { id: ulid(), role: "user", text: "hi", ts: "2026-12-12T00:00:00.000Z" });
    expect(mem.persistent).toBe(false);
    expect(mem.history(id)).toHaveLength(1);
    expect(existsSync(join(bare, ".nervo"))).toBe(false);

    const root = mkdtempSync(join(tmpdir(), "nervo-chat-"));
    mkdirSync(join(root, ".nervo"));
    const disk = new ChatStore(root);
    disk.append(id, { id: ulid(), role: "user", text: "hi", ts: "2026-12-12T00:00:00.000Z" });
    const file = join(root, ".nervo", "chat", `${id}.jsonl`);
    writeFileSync(file, `${readFileSync(file, "utf8")}{"half`);
    expect(new ChatStore(root).history(id).map((m) => m.text)).toEqual(["hi"]);
    expect(new ChatStore(root).history("../../etc/passwd")).toEqual([]);
    expect(() => disk.append("../x", { id: "x", role: "user", text: "", ts: "" })).toThrow();
  });
});

describe("chat API", () => {
  let root: string;
  let hub: ViewerServer;
  let releaseSlow: () => void = () => {};

  const slow: BrainAdapter = {
    id: "slow",
    label: "Slow",
    dataClasses: ["public"],
    status: async () => ({ ready: true, detail: "test" }),
    async *chat({ signal }) {
      yield { type: "token", text: "first" };
      await new Promise<void>((ok) => {
        releaseSlow = ok;
        signal.addEventListener("abort", () => ok(), { once: true });
      });
      if (!signal.aborted) yield { type: "token", text: " late" };
      yield { type: "done" };
    },
  };
  const broken: BrainAdapter = {
    id: "broken",
    label: "Broken",
    dataClasses: ["public"],
    status: async () => ({ ready: true, detail: "test" }),
    async *chat() {
      yield { type: "token", text: "partial" };
      throw new Error(`model crashed, key was ${fakeKey}`);
    },
  };
  const offline: BrainAdapter = {
    ...broken,
    id: "offline",
    label: "Offline",
    status: async () => ({ ready: false, detail: "not running" }),
  };

  type Ev = { event: string; data: Record<string, unknown> };
  function post(body: unknown, headers: Record<string, string> = {}, onFirst?: () => void) {
    return new Promise<{ status: number; events: Ev[]; body: string; abort: () => void }>(
      (ok, fail) => {
        const payload = typeof body === "string" ? body : JSON.stringify(body);
        let hungUp = false;
        const req = request(
          {
            host: "127.0.0.1",
            port: hub.port,
            path: "/api/chat",
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${hub.token}`,
              ...headers,
            },
          },
          (res) => {
            let text = "";
            const events: Ev[] = [];
            res.on("data", (c) => {
              text += c;
              if (onFirst && text.includes("event: token")) {
                onFirst();
                onFirst = undefined;
                hungUp = true;
                req.destroy();
                setTimeout(
                  () => ok({ status: res.statusCode ?? 0, events, body: text, abort }),
                  100,
                );
              }
            });
            res.on("end", () => {
              for (const block of text.split("\n\n")) {
                const event = /^event: (.+)$/m.exec(block)?.[1];
                const data = /^data: (.+)$/m.exec(block)?.[1];
                if (event && data) events.push({ event, data: JSON.parse(data) });
              }
              ok({ status: res.statusCode ?? 0, events, body: text, abort });
            });
          },
        );
        const abort = () => req.destroy();
        req.on("error", (e) => (hungUp ? undefined : fail(e)));
        req.end(payload);
      },
    );
  }
  function get(path: string) {
    return new Promise<{ status: number; body: Record<string, unknown> }>((ok, fail) => {
      request(
        {
          host: "127.0.0.1",
          port: hub.port,
          path,
          headers: { Authorization: `Bearer ${hub.token}` },
        },
        (res) => {
          let t = "";
          res.on("data", (c) => {
            t += c;
          });
          res.on("end", () => ok({ status: res.statusCode ?? 0, body: JSON.parse(t) }));
        },
      )
        .on("error", fail)
        .end();
    });
  }
  const signals = (nerve: string) =>
    readLastSignals(eventLogPath(root), 1000).filter((s) => s.nerve === nerve);

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "nervo-chatapi-"));
    mkdirSync(join(root, ".nervo"));
    const statics = mkdtempSync(join(tmpdir(), "nervo-static-"));
    writeFileSync(join(statics, "index.html"), "<!doctype html><title>t</title>");
    hub = await startViewer({
      root,
      staticDir: statics,
      pollMs: 25,
      api: chatRoutes({
        adapters: [new EchoAdapter(0), slow, broken, offline],
        store: new ChatStore(root),
        bus: projectBus(root, "hub.chat"),
      }),
    });
  });

  afterAll(async () => {
    await hub?.close();
  });

  it("lists adapters with their real status", async () => {
    const { status, body } = await get("/api/chat/adapters");
    expect(status).toBe(200);
    expect(body.persistent).toBe(true);
    expect(body.adapters).toEqual([
      expect.objectContaining({ id: "echo", ready: true, simulated: true }),
      expect.objectContaining({ id: "slow", ready: true }),
      expect.objectContaining({ id: "broken", ready: true }),
      expect.objectContaining({ id: "offline", ready: false, detail: "not running" }),
    ]);
  });

  it("streams a turn, stores both sides and continues the conversation", async () => {
    const first = await post({ message: "Make the nav calmer" });
    expect(first.status).toBe(200);
    const meta = first.events[0];
    expect(meta).toMatchObject({ event: "meta", data: { adapter: "echo", simulated: true } });
    const conversation = String(meta?.data.conversation);
    const text = first.events
      .filter((e) => e.event === "token")
      .map((e) => e.data.text)
      .join("");
    expect(text).toBe(reply("Make the nav calmer", 1));
    expect(first.events.at(-1)).toEqual({ event: "done", data: { tokens: tokens(text).length } });

    const second = await post({ message: "and the footer?", conversation });
    expect(second.events[0]?.data.conversation).toBe(conversation);
    const hist = await get(`/api/chat/history?conversation=${conversation}`);
    const msgs = hist.body.messages as { role: string; text: string; simulated?: boolean }[];
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(msgs[3]?.text).toContain("(turn 2)");
    expect(msgs[1]?.simulated).toBe(true);
    expect(existsSync(join(root, ".nervo", "chat", `${conversation}.jsonl`))).toBe(true);
  });

  it("removes secrets before storing and says which kinds it removed", async () => {
    const r = await post({ message: `deploy with ${fakeKey} now` });
    expect(r.events[0]?.data.scrubbed).toEqual(["anthropic-key"]);
    expect(r.body).not.toContain(fakeKey);
    const conversation = String(r.events[0]?.data.conversation);
    const file = readFileSync(join(root, ".nervo", "chat", `${conversation}.jsonl`), "utf8");
    expect(file).toContain("[REDACTED:anthropic-key]");
    expect(file).not.toContain(fakeKey);
    expect(signals("chat.request").at(-1)?.payload).toMatchObject({ redactions: 1 });
  });

  it("writes signals with sizes and timings only, never the text", () => {
    expect(signals("chat.request").length).toBeGreaterThanOrEqual(3);
    expect(signals("chat.done").every((s) => s.source.startsWith("brain."))).toBe(true);
    const log = readFileSync(eventLogPath(root), "utf8");
    expect(log).not.toContain("Make the nav calmer");
    expect(log).not.toContain(fakeKey);
  });

  it("refuses bad requests and adapters that aren't ready", async () => {
    expect((await post({ message: "   " })).status).toBe(400);
    expect((await post({ message: "x".repeat(8001) })).status).toBe(400);
    expect((await post({ message: "hi", adapter: "nope" })).status).toBe(400);
    expect((await post({ message: "hi", conversation: "../../x" })).status).toBe(400);
    expect((await post({ message: "hi", adapter: "offline" })).status).toBe(409);
    expect(
      (await post({ message: "hi" }, { Authorization: "Bearer nope-nope-nope-nope" })).status,
    ).toBe(401);
    expect((await get("/api/chat/history?conversation=nope")).status).toBe(400);
  });

  it("reports adapter failures without leaking secrets", async () => {
    const r = await post({ message: "go", adapter: "broken" });
    const err = r.events.at(-1);
    expect(err?.event).toBe("error");
    expect(String(err?.data.message)).toContain("[REDACTED:anthropic-key]");
    expect(r.body).not.toContain(fakeKey);
    expect(signals("chat.done").at(-1)?.payload).toMatchObject({
      adapter: "broken",
      outcome: "error",
    });
  });

  it("stops the adapter when the browser goes away", async () => {
    await post({ message: "go", adapter: "slow" }, {}, () => {});
    await new Promise((ok) => setTimeout(ok, 100));
    releaseSlow();
    const done = signals("chat.done").at(-1)?.payload;
    expect(done).toMatchObject({ adapter: "slow", outcome: "aborted", tokens: 1 });
  });
});
