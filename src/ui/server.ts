import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, extname, resolve, sep } from "node:path";
import { EventLogTail, eventLogPath, readLastSignals } from "../core/eventlog.js";
import { HealthMonitor, type HealthVerdict } from "../core/health.js";
import type { Signal } from "../core/signal.js";
import type { AnatomyStore } from "./anatomy-asset.js";
import { bodymap, ORGANS, type Routed, SignalRouter } from "./bodymap.js";

/**
 * `nervo view` server: static viewer files plus a read-only API over the
 * project's event log. Binds to 127.0.0.1 only and rejects any Host header
 * that isn't this address, so other machines and DNS-rebinding pages can't
 * read the log.
 */

export interface ViewerOptions {
  root: string;
  staticDir: string;
  port?: number;
  /** How often to look for new signals. */
  pollMs?: number;
  /** Signals kept for clients that connect later. */
  backlog?: number;
  /** The anatomy model; without it /api/anatomy reports that there is none. */
  anatomy?: AnatomyStore;
}

export interface ViewerServer {
  url: string;
  port: number;
  server: Server;
  close(): Promise<void>;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".woff2": "font/woff2",
};

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

const CORTEX_NERVES = new Set(["cc.session.start", "cc.file.written", "cc.stop", "mcp.call"]);

/** Keeps routed signals and health for the viewer, fed from the event log. */
export class SignalHub {
  readonly #router = new SignalRouter();
  readonly #monitor = new HealthMonitor();
  readonly #recent: Routed[] = [];
  readonly #max: number;

  constructor(max = 1000) {
    this.#max = max;
  }

  add(signals: Signal[]): Routed[] {
    const out: Routed[] = [];
    for (const s of signals) {
      const r = this.#router.route(s);
      this.#monitor.observe(s);
      // Claude Code and the catalog don't write signals themselves: infer them from what they caused.
      if (CORTEX_NERVES.has(s.nerve))
        this.#monitor.observe({ ...s, source: "cortex", nerve: "cortex.activity" });
      if (r.edges.some((e) => e.endsWith(">memory.catalog")) || s.nerve === "lint.request") {
        this.#monitor.observe({ ...s, source: "memory.catalog", nerve: "memory.read" });
      }
      this.#recent.push(r);
      out.push(r);
    }
    if (this.#recent.length > this.#max) this.#recent.splice(0, this.#recent.length - this.#max);
    return out;
  }

  /** Signals after `since` (a signal id), or the newest `limit`. */
  backlog(since: string | undefined, limit = 200): Routed[] {
    if (since) return this.#recent.filter((r) => r.id > since);
    return this.#recent.slice(-limit);
  }

  health(now = Date.now()): Record<string, HealthVerdict> {
    return Object.fromEntries(ORGANS.map((o) => [o.id, this.#monitor.verdict(o.id, now)]));
  }
}

function sseWrite(res: ServerResponse, event: string, data: unknown, id?: string): void {
  res.write(`event: ${event}\n${id ? `id: ${id}\n` : ""}data: ${JSON.stringify(data)}\n\n`);
}

function staticFile(dir: string, urlPath: string): string | undefined {
  const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
  if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(rel) || rel.split("/").includes(".."))
    return undefined;
  const abs = resolve(dir, rel);
  if (!abs.startsWith(resolve(dir) + sep)) return undefined;
  return existsSync(abs) && statSync(abs).isFile() && TYPES[extname(abs)] ? abs : undefined;
}

export async function startViewer(opts: ViewerOptions): Promise<ViewerServer> {
  const pollMs = opts.pollMs ?? 100;
  const logPath = eventLogPath(opts.root);
  const hub = new SignalHub(opts.backlog ?? 1000);
  hub.add(readLastSignals(logPath, opts.backlog ?? 1000));
  const tail = new EventLogTail(logPath, true);
  const clients = new Set<ServerResponse>();
  let lastHealth = JSON.stringify(hub.health());
  let port = 0;

  const send = (
    res: ServerResponse,
    status: number,
    body: string,
    type = "text/plain; charset=utf-8",
  ) => {
    res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type });
    res.end(body);
  };

  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const host = req.headers.host ?? "";
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`)
      return send(res, 403, "Forbidden host");
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
    const url = new URL(req.url ?? "/", `http://${host}`);
    if (url.pathname === "/api/bodymap") {
      return send(
        res,
        200,
        JSON.stringify({ ...bodymap(), project: basename(opts.root) }),
        TYPES[".json"],
      );
    }
    if (url.pathname === "/api/anatomy" || url.pathname === "/api/anatomy/retry") {
      const store = opts.anatomy;
      if (!store)
        return send(
          res,
          200,
          JSON.stringify({
            state: "error",
            error: "No anatomy model configured.",
            retryable: false,
          }),
          TYPES[".json"],
        );
      if (url.pathname.endsWith("/retry") && store.status.state === "error") void store.ensure();
      return send(res, 200, JSON.stringify(store.status), TYPES[".json"]);
    }
    if (url.pathname.startsWith("/anatomy/")) {
      const file = opts.anatomy?.file(url.pathname.slice("/anatomy/".length));
      if (!file) return send(res, 404, "Not found");
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
        "Content-Length": statSync(file).size,
      });
      if (req.method === "HEAD") return res.end();
      return void createReadStream(file).pipe(res);
    }
    if (url.pathname === "/api/health")
      return send(res, 200, JSON.stringify(hub.health()), TYPES[".json"]);
    if (url.pathname === "/api/events") {
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": "text/event-stream; charset=utf-8",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.write("retry: 2000\n\n");
      const since =
        url.searchParams.get("since") ?? (req.headers["last-event-id"] as string | undefined);
      const backlog = hub.backlog(since ?? undefined);
      sseWrite(res, "signals", backlog, backlog.at(-1)?.id);
      sseWrite(res, "health", hub.health());
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    const file = staticFile(opts.staticDir, url.pathname);
    if (!file) return send(res, 404, "Not found");
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": type });
    res.end(req.method === "HEAD" ? undefined : readFileSync(file));
  };

  const server = createServer(handler);
  await new Promise<void>((ok, fail) => {
    server.once("error", fail);
    server.listen(opts.port ?? 0, "127.0.0.1", () => ok());
  });
  port = (server.address() as AddressInfo).port;

  const poll = setInterval(() => {
    let fresh: Routed[] = [];
    try {
      fresh = hub.add(tail.poll());
    } catch {
      // A rotation or a half-written line: the next poll catches up.
    }
    if (fresh.length > 0) for (const c of clients) sseWrite(c, "signals", fresh, fresh.at(-1)?.id);
    const health = JSON.stringify(hub.health());
    if (health !== lastHealth || fresh.length > 0) {
      lastHealth = health;
      for (const c of clients) sseWrite(c, "health", JSON.parse(health));
    }
  }, pollMs);
  const ping = setInterval(() => {
    for (const c of clients) c.write(": ping\n\n");
  }, 15_000);

  return {
    url: `http://127.0.0.1:${port}/`,
    port,
    server,
    close: () =>
      new Promise<void>((ok) => {
        clearInterval(poll);
        clearInterval(ping);
        for (const c of clients) c.end();
        clients.clear();
        server.close(() => ok());
        server.closeAllConnections?.();
      }),
  };
}
