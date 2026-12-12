import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { projectBus } from "../../core/project-bus.js";
import { startViewer } from "../../ui/server.js";
import { EchoAdapter } from "./echo.js";
import { loopbackUrl, OllamaAdapter, SYSTEM_PROMPT } from "./ollama.js";
import { chatRoutes } from "./service.js";
import { ChatStore } from "./store.js";
import type { ChatEvent } from "./types.js";

/** A stand-in for Ollama's HTTP API, shaped like docs.ollama.com/api. */
interface Fake {
  url: string;
  bodies: unknown[];
  close(): Promise<void>;
}
const servers: Server[] = [];

async function fakeOllama(opts: {
  models?: { name: string; size?: number }[];
  chat?: (res: import("node:http").ServerResponse) => void;
}): Promise<Fake> {
  const bodies: unknown[] = [];
  const server = createServer((req, res) => {
    if (req.url === "/api/version") return res.end(JSON.stringify({ version: "0.12.6" }));
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: opts.models ?? [] }));
    if (req.url === "/api/chat" && req.method === "POST") {
      let b = "";
      req.on("data", (c) => {
        b += c;
      });
      req.on("end", () => {
        bodies.push(JSON.parse(b));
        opts.chat?.(res);
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    bodies,
    close: () => new Promise((ok) => server.close(() => ok())),
  };
}

/** A loopback port with nothing listening. */
async function closedPort(): Promise<string> {
  const f = await fakeOllama({});
  await f.close();
  return f.url;
}

const line = (o: unknown) => `${JSON.stringify(o)}\n`;
const chunk = (content: string, extra: object = {}) =>
  line({ model: "m", message: { role: "assistant", content, ...extra }, done: false });

async function collect(a: OllamaAdapter, signal = new AbortController().signal) {
  const out: ChatEvent[] = [];
  for await (const ev of a.chat({ messages: [{ role: "user", text: "hi" }], signal })) out.push(ev);
  return out;
}

afterEach(async () => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections?.();
    s.close();
  }
});

describe("Ollama adapter", () => {
  it("only talks to this computer", () => {
    expect(loopbackUrl("http://localhost:11434").port).toBe("11434");
    expect(() => loopbackUrl("http://example.com:11434")).toThrow(/this computer/);
    expect(() => loopbackUrl("https://127.0.0.1:11434")).toThrow();
    expect(() => new OllamaAdapter({ baseUrl: "http://10.0.0.5:11434" })).toThrow();
  });

  it("says plainly when Ollama isn't running, and never offers to install it", async () => {
    const s = await new OllamaAdapter({ baseUrl: await closedPort() }).status();
    expect(s.ready).toBe(false);
    expect(s.detail).toMatch(/isn't running.*doesn't install it/);
  });

  it("says when no model is installed, or the chosen one is missing", async () => {
    const empty = await fakeOllama({});
    expect((await new OllamaAdapter({ baseUrl: empty.url }).status()).detail).toMatch(
      /0\.12\.6 is running but has no models/,
    );
    const some = await fakeOllama({ models: [{ name: "a:1b" }, { name: "b:3b" }] });
    const missing = await new OllamaAdapter({ baseUrl: some.url, model: "c:7b" }).status();
    expect(missing).toMatchObject({ ready: false });
    expect(missing.detail).toContain("Installed: a:1b, b:3b");
  });

  it("is ready with the first installed model, or the chosen one", async () => {
    const f = await fakeOllama({
      models: [{ name: "a:1b", size: 1_400_000_000 }, { name: "b:3b" }],
    });
    const first = new OllamaAdapter({ baseUrl: f.url });
    const s = await first.status();
    expect(s.ready).toBe(true);
    expect(s.detail).toMatch(/^a:1b on this computer \(Ollama 0\.12\.6, 1\.4 GB\)/);
    expect(s.detail).toContain("far below Claude");
    expect(first.model).toBe("a:1b");
    const chosen = new OllamaAdapter({ baseUrl: f.url, model: "b:3b" });
    await chosen.status();
    expect(chosen.model).toBe("b:3b");
  });

  it("streams answer text from NDJSON split anywhere, with a system prompt and thinking off", async () => {
    const f = await fakeOllama({
      models: [{ name: "a:1b" }],
      chat: (res) => {
        const all =
          chunk("Hel") +
          chunk("lo", { thinking: "" }) +
          chunk(" there") +
          line({ done: true, done_reason: "stop", eval_count: 3 });
        res.writeHead(200, { "Content-Type": "application/x-ndjson" });
        // Cut the stream in odd places, including inside a JSON line.
        for (let i = 0; i < all.length; i += 7) res.write(all.slice(i, i + 7));
        res.end();
      },
    });
    const evs = await collect(new OllamaAdapter({ baseUrl: f.url }));
    expect(evs).toEqual([
      { type: "token", text: "Hel" },
      { type: "token", text: "lo" },
      { type: "token", text: " there" },
      { type: "done" },
    ]);
    expect(f.bodies[0]).toEqual({
      model: "a:1b",
      stream: true,
      think: false,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: "hi" },
      ],
    });
  });

  it("reports HTTP errors, mid-stream errors and cut-off streams", async () => {
    const notFound = await fakeOllama({
      models: [{ name: "a:1b" }],
      chat: (res) => {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "model 'a:1b' not found" }));
      },
    });
    expect(await collect(new OllamaAdapter({ baseUrl: notFound.url }))).toEqual([
      { type: "error", message: "Ollama: model 'a:1b' not found" },
    ]);
    const midway = await fakeOllama({
      models: [{ name: "a:1b" }],
      chat: (res) => res.end(chunk("par") + line({ error: "out of memory" })),
    });
    expect(await collect(new OllamaAdapter({ baseUrl: midway.url }))).toEqual([
      { type: "token", text: "par" },
      { type: "error", message: "Ollama: out of memory" },
    ]);
    const cut = await fakeOllama({
      models: [{ name: "a:1b" }],
      chat: (res) => res.end(chunk("par")),
    });
    expect((await collect(new OllamaAdapter({ baseUrl: cut.url }))).at(-1)).toEqual({
      type: "error",
      message: "Ollama stopped before finishing the reply.",
    });
    const gone = new OllamaAdapter({ baseUrl: await closedPort() });
    expect((await collect(gone))[0]).toMatchObject({ type: "error" });
  });

  it("is the default brain when ready; echo answers when it isn't", async () => {
    const root = mkdtempSync(join(tmpdir(), "nervo-ollama-"));
    const statics = mkdtempSync(join(tmpdir(), "nervo-static-"));
    writeFileSync(join(statics, "index.html"), "<!doctype html><title>t</title>");
    const ask = async (ollamaUrl: string) => {
      const hub = await startViewer({
        root,
        staticDir: statics,
        api: chatRoutes({
          adapters: [new OllamaAdapter({ baseUrl: ollamaUrl }), new EchoAdapter(0)],
          store: new ChatStore(root),
          bus: projectBus(root, "hub.chat"),
        }),
      });
      try {
        return await new Promise<string>((ok, fail) => {
          const req = request(
            {
              host: "127.0.0.1",
              port: hub.port,
              path: "/api/chat",
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${hub.token}` },
            },
            (res) => {
              let t = "";
              res.on("data", (c) => {
                t += c;
              });
              res.on("end", () => ok(/"adapter":"(\w+)"/.exec(t)?.[1] ?? t));
            },
          );
          req.on("error", fail);
          req.end(JSON.stringify({ message: "hi" }));
        });
      } finally {
        await hub.close();
      }
    };
    expect(await ask(await closedPort())).toBe("echo");
    const live = await fakeOllama({
      models: [{ name: "a:1b" }],
      chat: (res) => res.end(chunk("ok") + line({ done: true })),
    });
    expect(await ask(live.url)).toBe("ollama");
  });
});
