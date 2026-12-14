import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eventLogPath, readLastSignals } from "../src/core/eventlog.js";
import { projectBus } from "../src/core/project-bus.js";
import { AnatomyStore } from "../src/ui/anatomy-asset.js";
import { startViewer, type ViewerServer, withSessionMeta } from "../src/ui/server.js";

let root: string;
let viewer: ViewerServer;

function get(path: string, headers: Record<string, string> = {}, method = "GET") {
  return new Promise<{ status: number; type: string; csp: string; body: string }>((ok, fail) => {
    const req = request({ host: "127.0.0.1", port: viewer.port, path, method, headers }, (res) => {
      let body = "";
      res.on("data", (c) => {
        body += c;
      });
      res.on("end", () =>
        ok({
          status: res.statusCode ?? 0,
          type: String(res.headers["content-type"]),
          csp: String(res.headers["content-security-policy"]),
          body,
        }),
      );
    });
    req.on("error", fail);
    req.end();
  });
}

/** Opens the SSE stream and collects events until `until` returns true. */
function events(
  path: string,
  until: (evs: { event: string; data: unknown }[]) => boolean,
  onOpen?: () => void,
) {
  return new Promise<{ event: string; data: unknown }[]>((ok, fail) => {
    const seen: { event: string; data: unknown }[] = [];
    let buf = "";
    const req = request({ host: "127.0.0.1", port: viewer.port, path }, (res) => {
      onOpen?.();
      res.on("data", (chunk) => {
        buf += chunk;
        let i = buf.indexOf("\n\n");
        while (i !== -1) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (event && data) seen.push({ event, data: JSON.parse(data) });
          i = buf.indexOf("\n\n");
        }
        if (until(seen)) {
          req.destroy();
          ok(seen);
        }
      });
    });
    req.on("error", (e) => (e.message.includes("socket hang up") ? ok(seen) : fail(e)));
    setTimeout(() => {
      req.destroy();
      fail(new Error(`timed out; saw ${seen.map((s) => s.event).join(",")}`));
    }, 5000);
    req.end();
  });
}

const signalIds = (evs: { event: string; data: unknown }[]) =>
  evs
    .filter((e) => e.event === "signals")
    .flatMap((e) => (e.data as { id: string; nerve: string }[]).map((s) => s.nerve));

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "nervo-view-"));
  writeFileSync(join(root, "package.json"), "{}");
  mkdirSync(join(root, ".nervo"));
  const bus = projectBus(root, "sense.cc-hooks");
  bus.emit("cc.session.start", "sense.cc-hooks", { sessionId: "s" });
  bus.emit("cc.file.written", "sense.cc-hooks", { path: "a.html", tool: "Write" });
  const statics = mkdtempSync(join(tmpdir(), "nervo-static-"));
  writeFileSync(join(statics, "index.html"), "<!doctype html><title>t</title>");
  writeFileSync(join(statics, "app.js"), "export {};");
  writeFileSync(join(statics, "secret.txt"), "not served");
  mkdirSync(join(statics, "brand"));
  writeFileSync(join(statics, "brand", "icon-32.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  viewer = await startViewer({ root, staticDir: statics, pollMs: 25 });
});

afterAll(async () => {
  await viewer?.close();
});

describe("nervo view server", () => {
  it("listens on 127.0.0.1 only", () => {
    expect(viewer.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(viewer.server.address()).toMatchObject({ address: "127.0.0.1" });
  });

  it("serves the viewer and the body map with security headers", async () => {
    const index = await get("/");
    expect(index).toMatchObject({ status: 200, type: "text/html; charset=utf-8" });
    expect(index.csp).toContain("default-src 'self'");
    expect((await get("/app.js")).type).toContain("text/javascript");
    // The logo mark and favicons.
    expect(await get("/brand/icon-32.png")).toMatchObject({ status: 200, type: "image/png" });
    const map = JSON.parse((await get("/api/bodymap")).body);
    expect(map.organs.length).toBeGreaterThan(5);
    expect(map.project).toMatch(/^nervo-view-/);
  });

  it("reports health honestly: active organs from data, gray for no data", async () => {
    const health = JSON.parse((await get("/api/health")).body);
    expect(health["sense.cc-hooks"].color).toBe("green");
    expect(health.cortex.color).toBe("green");
    expect(health["motor.scaffold"]).toEqual({ color: "gray", reason: "no data yet" });
  });

  it("refuses other hosts, other methods, traversal and unknown file types", async () => {
    expect((await get("/api/health", { Host: "evil.example" })).status).toBe(403);
    expect((await get("/api/health", { Host: `localhost:${viewer.port}` })).status).toBe(200);
    expect((await get("/", {}, "POST")).status).toBe(405);
    expect((await get("/../package.json")).status).toBe(404);
    expect((await get("/%2e%2e/package.json")).status).toBe(404);
    expect((await get("/secret.txt")).status).toBe(404);
  });

  it("streams the backlog, then new signals as they're written, then health", async () => {
    const bus = projectBus(root, "reflex.linter");
    const evs = await events(
      "/api/events",
      (seen) =>
        signalIds(seen).includes("lint.request") &&
        seen.filter((s) => s.event === "health").length >= 2,
      () =>
        setTimeout(
          () => bus.emit("lint.request", "reflex.linter", { files: ["a.html"], trigger: "hook" }),
          50,
        ),
    );
    expect(signalIds(evs).slice(0, 2)).toEqual(["cc.session.start", "cc.file.written"]);
    expect(signalIds(evs)).toContain("lint.request");
    const live = evs
      .filter((e) => e.event === "signals")
      .flatMap((e) => e.data as { nerve: string; edges: string[] }[])
      .find((s) => s.nerve === "lint.request");
    expect(live?.edges).toEqual(["sense.cc-hooks>reflex.linter"]);
  });

  it("resumes after a given signal id", async () => {
    const first = await events("/api/events", (seen) => seen.some((s) => s.event === "signals"));
    const all = first[0]?.data as { id: string }[];
    const since = all[0]?.id ?? "";
    const resumed = await events(`/api/events?since=${since}`, (seen) =>
      seen.some((s) => s.event === "signals"),
    );
    expect(resumed[0]?.data).toHaveLength(all.length - 1);
  });
});

describe("nervo view server: anatomy model", () => {
  it("says when no model is configured", async () => {
    const status = JSON.parse((await get("/api/anatomy")).body);
    expect(status).toMatchObject({ state: "error", retryable: false });
    expect((await get("/anatomy/body-default.glb")).status).toBe(404);
  });

  it("serves the verified model files and nothing else, with WASM allowed for the decoder", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nervo-anatomy-local-"));
    for (const f of ["manifest.json", "body-default.glb", "body-low.glb"])
      writeFileSync(join(dir, f), f.endsWith(".json") ? "{}" : "glTF");
    writeFileSync(join(dir, "other.glb"), "glTF");
    const statics = mkdtempSync(join(tmpdir(), "nervo-static-"));
    writeFileSync(join(statics, "index.html"), "<!doctype html><title>t</title>");
    const anatomy = new AnatomyStore({ localDir: dir });
    await anatomy.ensure();
    const second = await startViewer({ root, staticDir: statics, pollMs: 25, anatomy });
    const prev = viewer;
    viewer = second;
    try {
      expect(JSON.parse((await get("/api/anatomy")).body)).toEqual({
        state: "ready",
        source: "local",
      });
      const glb = await get("/anatomy/body-default.glb");
      expect(glb).toMatchObject({ status: 200, type: "model/gltf-binary", body: "glTF" });
      expect(glb.csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
      expect((await get("/anatomy/manifest.json")).type).toContain("application/json");
      expect((await get("/anatomy/other.glb")).status).toBe(404);
      expect((await get("/anatomy/../package.json")).status).toBe(404);
      expect((await get("/anatomy/body-low.glb", { Host: "evil.example" })).status).toBe(403);
    } finally {
      viewer = prev;
      await second.close();
    }
  });
});

describe("nervo view server: hub gateway (security plan S1)", () => {
  let hub: ViewerServer;
  let calls: unknown[];

  function call(
    method: string,
    path: string,
    headers: Record<string, string>,
    body?: string,
  ): Promise<{ status: number; body: string }> {
    return new Promise((ok, fail) => {
      const req = request({ host: "127.0.0.1", port: hub.port, path, method, headers }, (res) => {
        let text = "";
        res.on("data", (c) => {
          text += c;
        });
        res.on("end", () => ok({ status: res.statusCode ?? 0, body: text }));
      });
      req.on("error", fail);
      req.end(body);
    });
  }
  const json = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${hub.token}`,
    Origin: `http://127.0.0.1:${hub.port}`,
  });

  beforeAll(async () => {
    calls = [];
    const statics = mkdtempSync(join(tmpdir(), "nervo-static-"));
    writeFileSync(
      join(statics, "index.html"),
      "<!doctype html>\n<html><head><title>t</title>\n  </head><body></body></html>",
    );
    hub = await startViewer({
      root,
      staticDir: statics,
      pollMs: 25,
      api: [
        {
          method: "POST",
          path: "/api/test",
          bodyLimit: 64,
          perMinute: 8,
          handle: ({ res, body }) => {
            calls.push(body);
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true }));
          },
        },
        {
          method: "GET",
          path: "/api/test-get",
          handle: ({ res }) => {
            res.end("ok");
          },
        },
      ],
    });
  });

  afterAll(async () => {
    await hub?.close();
  });

  it("puts a fresh session token in index.html only, never in a URL", async () => {
    const page = await new Promise<string>((ok) => {
      request({ host: "127.0.0.1", port: hub.port, path: "/" }, (res) => {
        let t = "";
        res.on("data", (c) => {
          t += c;
        });
        res.on("end", () => ok(t));
      }).end();
    });
    expect(page).toContain(`<meta name="nervo-session" content="${hub.token}">`);
    expect(page.indexOf("nervo-session")).toBeLessThan(page.indexOf("</head>"));
    expect(hub.token).not.toBe(viewer.token);
    expect(withSessionMeta("<p>x</p>", "T")).toBe(
      '<meta name="nervo-session" content="T"><p>x</p>',
    );
  });

  it("runs a route only with the token, an allowed Origin and a JSON body", async () => {
    const good = await call("POST", "/api/test", json(), '{"hello":"hub"}');
    expect(good).toEqual({ status: 200, body: '{"ok":true}' });
    expect(calls).toEqual([{ hello: "hub" }]);
    const { Origin: _o, ...native } = json();
    expect((await call("POST", "/api/test", native, "{}")).status).toBe(200);
    expect(
      (await call("GET", "/api/test-get", { Authorization: `Bearer ${hub.token}` })).body,
    ).toBe("ok");
  });

  it("refuses a missing or wrong token, foreign origins, forms, big bodies and floods", async () => {
    const { Authorization: _a, ...noToken } = json();
    expect(await call("POST", "/api/test", noToken, "{}")).toEqual({
      status: 401,
      body: '{"error":"token"}',
    });
    expect(
      (
        await call(
          "POST",
          "/api/test",
          { ...json(), Authorization: `Bearer ${viewer.token}` },
          "{}",
        )
      ).status,
    ).toBe(401);
    expect((await call("GET", "/api/test-get", {})).status).toBe(401);
    expect(
      (await call("POST", "/api/test", { ...json(), Origin: "https://evil.example" }, "{}")).status,
    ).toBe(403);
    expect((await call("POST", "/api/test", { ...json(), Origin: "null" }, "{}")).status).toBe(403);
    expect(
      (await call("POST", "/api/test", { ...json(), Host: "evil.example" }, "{}")).status,
    ).toBe(403);
    expect(
      (
        await call(
          "POST",
          "/api/test",
          { ...json(), "Content-Type": "application/x-www-form-urlencoded" },
          "a=1",
        )
      ).status,
    ).toBe(415);
    expect(
      (await call("POST", "/api/test", { ...json(), "Content-Type": "text/plain" }, "{}")).status,
    ).toBe(415);
    expect(
      (await call("POST", "/api/test", json(), JSON.stringify({ x: "y".repeat(100) }))).status,
    ).toBe(413);
    expect((await call("POST", "/api/test", json(), "{bad")).status).toBe(400);
    expect((await call("POST", "/api/nope", json(), "{}")).status).toBe(405);
    expect(
      (await call("POST", "/api/nope", { ...json(), Origin: "https://evil.example" }, "{}")).status,
    ).toBe(403);
    expect((await call("GET", "/api/events", { Origin: "https://evil.example" })).status).toBe(403);
    // Every call that got past the token check spent one of the 8 per minute.
    const flood = [];
    for (let i = 0; i < 4; i++) flood.push((await call("POST", "/api/test", json(), "{}")).status);
    expect(flood).toContain(429);
    expect(calls.length).toBe(4);
  });

  it("records refusals on the map as immune.block, throttled per reason", () => {
    const blocks = readLastSignals(eventLogPath(root), 1000).filter(
      (s) => s.nerve === "immune.block",
    );
    const reasons = blocks.map((s) => (s.payload as { reason: string }).reason);
    expect(new Set(reasons)).toEqual(
      new Set(["host", "origin", "token", "content-type", "size", "json", "rate"]),
    );
    expect(reasons.filter((r) => r === "origin")).toHaveLength(1);
    expect(blocks.every((s) => s.source === "hub.gateway")).toBe(true);
  });
});
