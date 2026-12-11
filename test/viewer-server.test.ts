import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { projectBus } from "../src/core/project-bus.js";
import { AnatomyStore } from "../src/ui/anatomy-asset.js";
import { startViewer, type ViewerServer } from "../src/ui/server.js";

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
