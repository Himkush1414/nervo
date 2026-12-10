import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { basename, extname, resolve, sep } from "node:path";
import { EventLogTail, eventLogPath, readLastSignals } from "../core/eventlog.js";
import { HealthMonitor } from "../core/health.js";
import { bodymap, ORGANS, SignalRouter } from "./bodymap.js";
const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
};
const SECURITY_HEADERS = {
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
};
const CORTEX_NERVES = new Set(["cc.session.start", "cc.file.written", "cc.stop", "mcp.call"]);
/** Keeps routed signals and health for the viewer, fed from the event log. */
export class SignalHub {
    #router = new SignalRouter();
    #monitor = new HealthMonitor();
    #recent = [];
    #max;
    constructor(max = 1000) {
        this.#max = max;
    }
    add(signals) {
        const out = [];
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
        if (this.#recent.length > this.#max)
            this.#recent.splice(0, this.#recent.length - this.#max);
        return out;
    }
    /** Signals after `since` (a signal id), or the newest `limit`. */
    backlog(since, limit = 200) {
        if (since)
            return this.#recent.filter((r) => r.id > since);
        return this.#recent.slice(-limit);
    }
    health(now = Date.now()) {
        return Object.fromEntries(ORGANS.map((o) => [o.id, this.#monitor.verdict(o.id, now)]));
    }
}
function sseWrite(res, event, data, id) {
    res.write(`event: ${event}\n${id ? `id: ${id}\n` : ""}data: ${JSON.stringify(data)}\n\n`);
}
function staticFile(dir, urlPath) {
    const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
    if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(rel) || rel.split("/").includes(".."))
        return undefined;
    const abs = resolve(dir, rel);
    if (!abs.startsWith(resolve(dir) + sep))
        return undefined;
    return existsSync(abs) && statSync(abs).isFile() && TYPES[extname(abs)] ? abs : undefined;
}
export async function startViewer(opts) {
    const pollMs = opts.pollMs ?? 100;
    const logPath = eventLogPath(opts.root);
    const hub = new SignalHub(opts.backlog ?? 1000);
    hub.add(readLastSignals(logPath, opts.backlog ?? 1000));
    const tail = new EventLogTail(logPath, true);
    const clients = new Set();
    let lastHealth = JSON.stringify(hub.health());
    let port = 0;
    const send = (res, status, body, type = "text/plain; charset=utf-8") => {
        res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type });
        res.end(body);
    };
    const handler = (req, res) => {
        const host = req.headers.host ?? "";
        if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`)
            return send(res, 403, "Forbidden host");
        if (req.method !== "GET" && req.method !== "HEAD")
            return send(res, 405, "Method not allowed");
        const url = new URL(req.url ?? "/", `http://${host}`);
        if (url.pathname === "/api/bodymap") {
            return send(res, 200, JSON.stringify({ ...bodymap(), project: basename(opts.root) }), TYPES[".json"]);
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
            const since = url.searchParams.get("since") ?? req.headers["last-event-id"];
            const backlog = hub.backlog(since ?? undefined);
            sseWrite(res, "signals", backlog, backlog.at(-1)?.id);
            sseWrite(res, "health", hub.health());
            clients.add(res);
            req.on("close", () => clients.delete(res));
            return;
        }
        const file = staticFile(opts.staticDir, url.pathname);
        if (!file)
            return send(res, 404, "Not found");
        const type = TYPES[extname(file)] ?? "application/octet-stream";
        res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": type });
        res.end(req.method === "HEAD" ? undefined : readFileSync(file));
    };
    const server = createServer(handler);
    await new Promise((ok, fail) => {
        server.once("error", fail);
        server.listen(opts.port ?? 0, "127.0.0.1", () => ok());
    });
    port = server.address().port;
    const poll = setInterval(() => {
        let fresh = [];
        try {
            fresh = hub.add(tail.poll());
        }
        catch {
            // A rotation or a half-written line: the next poll catches up.
        }
        if (fresh.length > 0)
            for (const c of clients)
                sseWrite(c, "signals", fresh, fresh.at(-1)?.id);
        const health = JSON.stringify(hub.health());
        if (health !== lastHealth || fresh.length > 0) {
            lastHealth = health;
            for (const c of clients)
                sseWrite(c, "health", JSON.parse(health));
        }
    }, pollMs);
    const ping = setInterval(() => {
        for (const c of clients)
            c.write(": ping\n\n");
    }, 15_000);
    return {
        url: `http://127.0.0.1:${port}/`,
        port,
        server,
        close: () => new Promise((ok) => {
            clearInterval(poll);
            clearInterval(ping);
            for (const c of clients)
                c.end();
            clients.clear();
            server.close(() => ok());
            server.closeAllConnections?.();
        }),
    };
}
//# sourceMappingURL=server.js.map