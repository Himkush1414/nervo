import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AnatomyRelease, AnatomyStore, cacheRoot } from "../src/ui/anatomy-asset.js";

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const FILES: Record<string, Buffer> = {
  "manifest.json": Buffer.from('{"format":"nervo-anatomy"}'),
  "body-default.glb": Buffer.alloc(200_000, 7),
  "body-low.glb": Buffer.alloc(50_000, 3),
};

let server: Server;
let base = "";
let hits = 0;
const broken = new Set<string>();

beforeAll(async () => {
  server = createServer((req, res) => {
    hits++;
    const name = (req.url ?? "").split("/").pop() ?? "";
    const body = FILES[name];
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    const out = broken.has(name) ? Buffer.concat([body, Buffer.from("x")]) : body;
    res.writeHead(200, { "Content-Length": out.length }).end(out);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/anatomy-v1/`;
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

function release(over: Partial<AnatomyRelease> = {}): AnatomyRelease {
  return {
    tag: "anatomy-test",
    baseUrl: base,
    files: Object.fromEntries(Object.entries(FILES).map(([k, v]) => [k, sha(v)])),
    maxBytes: 1_000_000,
    ...over,
  };
}
const fresh = () => mkdtempSync(join(tmpdir(), "nervo-anatomy-"));

describe("anatomy model store", () => {
  it("downloads every file, checks its SHA-256 and reports progress", async () => {
    const dir = fresh();
    const store = new AnatomyStore({ release: release(), dir });
    expect(store.file("body-default.glb")).toBeUndefined();
    const seen: string[] = [];
    const timer = setInterval(() => seen.push(store.status.state), 1);
    await store.ensure();
    clearInterval(timer);
    expect(store.status).toEqual({ state: "ready", source: "download" });
    for (const [name, body] of Object.entries(FILES))
      expect(readFileSync(join(dir, name)).equals(body)).toBe(true);
    expect(store.file("body-default.glb")).toBe(join(dir, "body-default.glb"));
    expect(store.file("../secret")).toBeUndefined();
    expect(readdirSync(dir).some((f) => f.includes(".part-"))).toBe(false);
  });

  it("uses the cache on the next start without any request", async () => {
    const dir = fresh();
    await new AnatomyStore({ release: release(), dir }).ensure();
    const before = hits;
    const again = new AnatomyStore({ release: release(), dir });
    await again.ensure();
    expect(again.status).toEqual({ state: "ready", source: "cache" });
    expect(hits).toBe(before);
  });

  it("downloads again when a cached file was changed", async () => {
    const dir = fresh();
    await new AnatomyStore({ release: release(), dir }).ensure();
    writeFileSync(join(dir, "body-low.glb"), "tampered");
    const store = new AnatomyStore({ release: release(), dir });
    await store.ensure();
    expect(store.status).toEqual({ state: "ready", source: "download" });
    expect(readFileSync(join(dir, "body-low.glb")).equals(FILES["body-low.glb"] as Buffer)).toBe(
      true,
    );
  });

  it("discards a file that fails its checksum and says so", async () => {
    broken.add("body-low.glb");
    try {
      const dir = fresh();
      const store = new AnatomyStore({ release: release(), dir });
      await store.ensure();
      expect(store.status.state).toBe("error");
      expect(store.status).toMatchObject({ retryable: true });
      expect(JSON.stringify(store.status)).toContain("failed its checksum");
      expect(existsSync(join(dir, "body-low.glb"))).toBe(false);
      expect(readdirSync(dir).some((f) => f.includes(".part-"))).toBe(false);
      expect(store.file("body-default.glb")).toBeUndefined();
    } finally {
      broken.delete("body-low.glb");
    }
  });

  it("reports a clear error for a missing file, a dead server and an oversized file", async () => {
    const missing = new AnatomyStore({
      release: release({ files: { ...release().files, "nope.glb": "a".repeat(64) } }),
      dir: fresh(),
    });
    await missing.ensure();
    expect(JSON.stringify(missing.status)).toContain("answered 404");

    const dead = new AnatomyStore({
      release: release({ baseUrl: "http://127.0.0.1:9/" }),
      dir: fresh(),
    });
    await dead.ensure();
    expect(JSON.stringify(dead.status)).toContain("Check the internet connection");

    const big = new AnatomyStore({ release: release({ maxBytes: 100_000 }), dir: fresh() });
    await big.ensure();
    expect(JSON.stringify(big.status)).toContain("larger than expected");
  });

  it("refuses to download without pinned checksums", async () => {
    const store = new AnatomyStore({
      release: release({ files: { "body-default.glb": "" } }),
      dir: fresh(),
    });
    await store.ensure();
    expect(store.status).toMatchObject({ state: "error", retryable: false });
  });

  it("serves a local folder as is (NERVO_ANATOMY_DIR) and names missing files", async () => {
    const dir = fresh();
    for (const [name, body] of Object.entries(FILES)) writeFileSync(join(dir, name), body);
    const local = new AnatomyStore({ release: release(), localDir: dir });
    await local.ensure();
    expect(local.status).toEqual({ state: "ready", source: "local" });

    const empty = fresh();
    mkdirSync(join(empty, "x"));
    const none = new AnatomyStore({ release: release(), localDir: empty });
    await none.ensure();
    expect(JSON.stringify(none.status)).toContain("missing manifest.json");
  });

  it("puts the cache in the platform's cache folder", () => {
    expect(cacheRoot({ NERVO_CACHE_DIR: "/c" }, "linux")).toBe("/c");
    expect(cacheRoot({ XDG_CACHE_HOME: "/x" }, "linux")).toBe(join("/x", "nervo"));
    expect(cacheRoot({ LOCALAPPDATA: "C:/L" }, "win32")).toBe(join("C:/L", "nervo", "Cache"));
    expect(cacheRoot({}, "darwin")).toContain(join("Library", "Caches", "nervo"));
  });
});
