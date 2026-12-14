import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { userInfo } from "node:os";
import { basename, extname, resolve, sep } from "node:path";
import { EventLogTail, eventLogPath, readLastSignals } from "../core/eventlog.js";
import { HealthMonitor, type HealthVerdict } from "../core/health.js";
import { projectBus } from "../core/project-bus.js";
import type { Signal } from "../core/signal.js";
import {
  type BlockReason,
  BlockThrottle,
  bearerValid,
  createSessionToken,
  GatewayError,
  hostAllowed,
  originAllowed,
  RateLimiter,
  readJsonBody,
} from "../hub/gateway.js";
import type { AnatomyStore } from "./anatomy-asset.js";
import { bodymap, ORGANS, type Routed, SignalRouter } from "./bodymap.js";

/**
 * `nervo view` server: static viewer files plus a read-only API over the
 * project's event log, and the local hub's token-protected API (`api`
 * routes). Binds to 127.0.0.1 only and rejects any Host header that isn't
 * this address, so other machines and DNS-rebinding pages can't read the log.
 * Hub routes also need the session token (inlined in index.html, never in a
 * URL), an allowed Origin and JSON bodies (security plan S1).
 */

export interface ApiContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  /** The parsed JSON body (POST), else undefined. */
  body: unknown;
}

/** A hub endpoint. Every one needs the session token. */
export interface ApiRoute {
  method: "GET" | "POST";
  path: string;
  /** Largest JSON body in bytes (default 64 KiB). */
  bodyLimit?: number;
  /** Requests per minute, with the same burst (default 120). */
  perMinute?: number;
  handle(ctx: ApiContext): void | Promise<void>;
}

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
  /** Token-protected hub endpoints. */
  api?: ApiRoute[];
  /** Session token; a fresh random one by default. */
  token?: string;
  /** Chrome extension ids whose Origin is allowed (security plan S6). */
  extensionIds?: string[];
}

export interface ViewerServer {
  url: string;
  port: number;
  server: Server;
  /** The session token hub clients must send as `Authorization: Bearer`. */
  token: string;
  close(): Promise<void>;
}

/** The local account name, for the avatar's initials. Never leaves this computer's loopback page. */
function localUser(): string {
  try {
    return userInfo().username;
  } catch {
    return "";
  }
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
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

/** Puts the session token into index.html as data (CSP forbids inline script). */
export function withSessionMeta(html: string, token: string): string {
  const meta = `<meta name="nervo-session" content="${token}">`;
  return html.includes("</head>") ? html.replace("</head>", `    ${meta}\n  </head>`) : meta + html;
}

export async function startViewer(opts: ViewerOptions): Promise<ViewerServer> {
  const pollMs = opts.pollMs ?? 100;
  const token = opts.token ?? createSessionToken();
  const routes = new Map((opts.api ?? []).map((r) => [`${r.method} ${r.path}`, r]));
  const limiters = new Map(
    [...routes].map(([k, r]) => [k, new RateLimiter(r.perMinute ?? 120, r.perMinute ?? 120)]),
  );
  const throttle = new BlockThrottle();
  const bus = projectBus(opts.root, "hub.gateway");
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

  const block = (
    res: ServerResponse,
    status: number,
    reason: BlockReason,
    req: IncomingMessage,
  ) => {
    if (throttle.shouldReport(reason)) {
      try {
        bus.emit("immune.block", "hub.gateway", {
          reason,
          method: (req.method ?? "?").slice(0, 8),
          path: new URL(req.url ?? "/", "http://x").pathname.slice(0, 120),
        });
      } catch {
        // The map is best effort; the refusal itself never depends on it.
      }
    }
    const json = JSON.stringify({ error: reason });
    return send(res, status, json, TYPES[".json"]);
  };

  const api = async (route: ApiRoute, key: string, req: IncomingMessage, res: ServerResponse) => {
    if (!originAllowed(req.headers.origin, port, opts.extensionIds))
      return block(res, 403, "origin", req);
    if (!bearerValid(req.headers.authorization, token)) return block(res, 401, "token", req);
    if (!limiters.get(key)?.take("all")) return block(res, 429, "rate", req);
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    try {
      const body =
        route.method === "POST" ? await readJsonBody(req, route.bodyLimit ?? 65_536) : undefined;
      await route.handle({ req, res, url, body });
    } catch (e) {
      if (e instanceof GatewayError) return block(res, e.status, e.reason, req);
      if (!res.headersSent) send(res, 500, JSON.stringify({ error: "internal" }), TYPES[".json"]);
      else res.end();
    }
  };

  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const host = req.headers.host ?? "";
    if (!hostAllowed(host, port)) return block(res, 403, "host", req);
    const url = new URL(req.url ?? "/", `http://${host}`);
    const key = `${req.method} ${url.pathname}`;
    const route = routes.get(key);
    if (route) return void api(route, key, req, res);
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (!originAllowed(req.headers.origin, port, opts.extensionIds))
        return block(res, 403, "origin", req);
      return send(res, 405, "Method not allowed");
    }
    if (url.pathname === "/api/bodymap") {
      return send(
        res,
        200,
        JSON.stringify({ ...bodymap(), project: basename(opts.root), user: localUser() }),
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
      if (!originAllowed(req.headers.origin, port, opts.extensionIds))
        return block(res, 403, "origin", req);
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
    if (req.method === "HEAD") return res.end();
    if (basename(file) === "index.html" && file === resolve(opts.staticDir, "index.html"))
      return res.end(withSessionMeta(readFileSync(file, "utf8"), token));
    res.end(readFileSync(file));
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
    token,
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
