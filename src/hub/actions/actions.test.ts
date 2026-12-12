import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { eventLogPath, readLastSignals } from "../../core/eventlog.js";
import { projectBus } from "../../core/project-bus.js";
import { startViewer } from "../../ui/server.js";
import { AuditLog, GENESIS } from "./audit.js";
import { ActionEngine, CONFIRM_TTL_MS } from "./engine.js";
import { noteLimb, slug } from "./limbs/note.js";
import { outputDir, safeOutPath } from "./outdir.js";
import { actionRoutes } from "./routes.js";

const project = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "nervo-actions-")));
  mkdirSync(join(root, ".nervo"));
  return root;
};
const fakeKey = `ghp_${"Q".repeat(36)}`;

function setup(root = project()) {
  let now = Date.parse("2026-12-12T10:00:00.000Z");
  const audit = new AuditLog(root, () => new Date(now));
  const engine = new ActionEngine({
    limbs: [noteLimb({ root, outDir: () => outputDir(root), now: () => new Date(now) })],
    audit,
    bus: projectBus(root, "hub.actions"),
    now: () => now,
  });
  return {
    root,
    audit,
    engine,
    tick: (ms: number) => {
      now += ms;
    },
  };
}

describe("audit log", () => {
  it("chains every line to the one before, across restarts and months", () => {
    const root = project();
    let t = new Date("2026-11-30T23:59:00.000Z");
    const log = new AuditLog(root, () => t);
    const first = log.append({ kind: "a" });
    expect(first).toMatchObject({ v: 1, seq: 1, prev: GENESIS });
    t = new Date("2026-12-01T00:01:00.000Z");
    log.append({ kind: "b" });
    const again = new AuditLog(root, () => t);
    expect(again.append({ kind: "c" }).seq).toBe(3);
    expect(readdirSync(log.dir).sort()).toEqual(["2026-11.jsonl", "2026-12.jsonl"]);
    expect(again.verify()).toEqual({ ok: true, lines: 3 });
  });

  it("finds an edited or removed line", () => {
    const root = project();
    const log = new AuditLog(root, () => new Date("2026-12-12T00:00:00.000Z"));
    for (const k of ["a", "b", "c"]) log.append({ kind: k });
    const file = join(log.dir, "2026-12.jsonl");
    const lines = readFileSync(file, "utf8").split("\n");
    writeFileSync(file, lines.map((l, i) => (i === 1 ? l.replace('"b"', '"x"') : l)).join("\n"));
    expect(log.verify()).toEqual({ ok: false, lines: 2, file: "2026-12.jsonl", line: 3 });
    writeFileSync(file, [lines[0], lines[2], ""].join("\n"));
    expect(log.verify()).toMatchObject({ ok: false, line: 2 });
  });
});

describe("output folder", () => {
  it("is .nervo/out by default, or a folder inside the project from .nervo/config.json", () => {
    const root = project();
    expect(outputDir(root)).toBe(join(root, ".nervo", "out"));
    writeFileSync(join(root, ".nervo", "config.json"), '{"outputDir":"out"}');
    expect(outputDir(root)).toBe(join(root, "out"));
    for (const bad of ["/tmp/x", "../elsewhere", "a/../../b", "."]) {
      writeFileSync(join(root, ".nervo", "config.json"), JSON.stringify({ outputDir: bad }));
      expect(() => outputDir(root), bad).toThrow(/inside the project/);
    }
  });

  it("refuses odd names, .. and symlinks anywhere on the way", () => {
    const root = project();
    const base = outputDir(root);
    expect(safeOutPath(base, "notes/a.md")).toBe(join(base, "notes", "a.md"));
    for (const bad of ["../a.md", "notes/../../a.md", ".env", "notes/.hidden", "a b.md", "/etc/x"])
      expect(() => safeOutPath(base, bad), bad).toThrow();
    mkdirSync(base, { recursive: true });
    const elsewhere = mkdtempSync(join(tmpdir(), "nervo-elsewhere-"));
    symlinkSync(elsewhere, join(base, "notes"));
    expect(() => safeOutPath(base, "notes/a.md")).toThrow(/symlink/);
    const linked = project();
    symlinkSync(elsewhere, join(linked, ".nervo", "out"));
    expect(() => outputDir(linked)).toThrow(/symlink/);
  });
});

describe("note limb through the confirmation engine", () => {
  it("shows the exact note on the card, and writes it only after a confirmed click", () => {
    const { root, engine } = setup();
    const card = engine.propose("limb.note", { title: "Hero ideas!", text: "Make it calmer." });
    expect(card).toMatchObject({
      limb: "limb.note",
      origin: "owner",
      path: ".nervo/out/notes/2026-12-12-hero-ideas.md",
      preview: "# Hero ideas!\n\nMake it calmer.\n",
      bytes: 31,
      expiresAt: "2026-12-12T10:02:00.000Z",
    });
    expect(card.hash).toMatch(/^[0-9a-f]{64}$/);
    const file = join(root, card.path as string);
    expect(existsSync(file)).toBe(false);
    expect(engine.confirm(card.id, card.hash, false)).toMatchObject({
      ok: false,
      reason: "gesture",
    });
    expect(engine.confirm(card.id, "0".repeat(64), true)).toMatchObject({
      ok: false,
      reason: "hash",
    });
    expect(existsSync(file)).toBe(false);
    expect(engine.confirm(card.id, card.hash, true)).toEqual({
      ok: true,
      result: "Wrote .nervo/out/notes/2026-12-12-hero-ideas.md",
      path: ".nervo/out/notes/2026-12-12-hero-ideas.md",
      bytes: 31,
    });
    expect(readFileSync(file, "utf8")).toBe(card.preview);
    expect(engine.confirm(card.id, card.hash, true)).toMatchObject({
      ok: false,
      reason: "unknown",
    });
    // Same title again: a new name, never an overwrite.
    expect(engine.propose("limb.note", { title: "Hero ideas", text: "x" }).path).toBe(
      ".nervo/out/notes/2026-12-12-hero-ideas-2.md",
    );
  });

  it("removes secrets before the card, and keeps note text out of the audit log and signals", () => {
    const { root, engine, audit } = setup();
    const card = engine.propose("limb.note", { title: "keys", text: `token ${fakeKey} here` });
    expect(card.preview).toContain("[REDACTED:github-token]");
    expect(card.preview).not.toContain(fakeKey);
    engine.confirm(card.id, card.hash, true);
    const auditText = readFileSync(join(audit.dir, "2026-12.jsonl"), "utf8");
    expect(auditText).not.toContain("token");
    expect(auditText).toContain(card.hash);
    expect(
      auditText
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l).kind),
    ).toEqual(["action.proposed", "action.confirmed", "action.executed"]);
    const nerves = readLastSignals(eventLogPath(root), 100).map((s) => `${s.nerve}:${s.source}`);
    expect(nerves).toEqual(
      expect.arrayContaining([
        "tool.proposed:limb.note",
        "tool.confirmed:limb.note",
        "tool.executed:limb.note",
      ]),
    );
    expect(readFileSync(eventLogPath(root), "utf8")).not.toContain("token");
  });

  it("lets cards expire, be turned down, and be dropped by the kill switch", () => {
    const { engine, tick, audit } = setup();
    const late = engine.propose("limb.note", { title: "late", text: "x" });
    tick(CONFIRM_TTL_MS + 1);
    expect(engine.confirm(late.id, late.hash, true)).toMatchObject({
      ok: false,
      reason: "unknown",
    });
    const no = engine.propose("limb.note", { title: "no", text: "x" });
    expect(engine.reject(no.id)).toBe(true);
    expect(engine.confirm(no.id, no.hash, true)).toMatchObject({ ok: false, reason: "unknown" });
    const pending = engine.propose("limb.note", { title: "pending", text: "x" });
    expect(engine.stop()).toBe(1);
    expect(engine.confirm(pending.id, pending.hash, true)).toMatchObject({ reason: "stopped" });
    expect(() => engine.propose("limb.note", { title: "x", text: "x" })).toThrow(/stopped/);
    engine.resume();
    expect(engine.propose("limb.note", { title: "x", text: "x" }).id).toBeTruthy();
    expect(audit.verify()).toMatchObject({ ok: true });
  });

  it("refuses bad input and a symlink that appears after the card", () => {
    const { root, engine } = setup();
    expect(() => engine.propose("limb.note", { title: "", text: "x" })).toThrow(/title/);
    expect(() => engine.propose("limb.nope", {})).toThrow(/No limb/);
    const card = engine.propose("limb.note", { title: "swap", text: "x" });
    const elsewhere = mkdtempSync(join(tmpdir(), "nervo-elsewhere-"));
    mkdirSync(join(root, ".nervo", "out"), { recursive: true });
    symlinkSync(elsewhere, join(root, ".nervo", "out", "notes"));
    expect(engine.confirm(card.id, card.hash, true)).toMatchObject({ ok: false, reason: "failed" });
    expect(readdirSync(elsewhere)).toEqual([]);
  });

  it("makes plain file names from titles", () => {
    expect(slug("Hello, World! Café")).toBe("hello-world-cafe");
    expect(slug("???")).toBe("note");
    expect(slug("a".repeat(100))).toHaveLength(60);
  });
});

describe("action routes", () => {
  it("propose and confirm over the hub, with the token and the card's hash", async () => {
    const { root, engine, audit } = setup();
    const statics = mkdtempSync(join(tmpdir(), "nervo-static-"));
    writeFileSync(join(statics, "index.html"), "<!doctype html><title>t</title>");
    const hub = await startViewer({ root, staticDir: statics, api: actionRoutes(engine, audit) });
    const call = (path: string, body?: unknown, token = hub.token) =>
      new Promise<{ status: number; body: Record<string, unknown> }>((ok, fail) => {
        const req = request(
          {
            host: "127.0.0.1",
            port: hub.port,
            path,
            method: body === undefined ? "GET" : "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          },
          (res) => {
            let t = "";
            res.on("data", (c) => {
              t += c;
            });
            res.on("end", () => ok({ status: res.statusCode ?? 0, body: JSON.parse(t) }));
          },
        );
        req.on("error", fail);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    try {
      expect((await call("/api/actions/limbs")).body).toEqual({
        limbs: [{ id: "limb.note", label: "Write a Markdown note" }],
        stopped: false,
      });
      const { body } = await call("/api/actions/propose", {
        limb: "limb.note",
        input: { title: "From the hub", text: "hello" },
      });
      const card = body.proposal as { id: string; hash: string; path: string };
      expect(
        (
          await call(
            "/api/actions/confirm",
            { id: card.id, hash: card.hash, gesture: true },
            "x".repeat(43),
          )
        ).status,
      ).toBe(401);
      expect(
        (await call("/api/actions/confirm", { id: card.id, hash: "f".repeat(64), gesture: true }))
          .status,
      ).toBe(409);
      expect(
        (await call("/api/actions/confirm", { id: card.id, hash: card.hash })).body,
      ).toMatchObject({ reason: "gesture" });
      const done = await call("/api/actions/confirm", {
        id: card.id,
        hash: card.hash,
        gesture: true,
      });
      expect(done).toMatchObject({ status: 200, body: { ok: true, path: card.path } });
      expect(existsSync(join(root, card.path))).toBe(true);
      expect((await call("/api/actions/propose", { limb: "limb.note", input: {} })).status).toBe(
        400,
      );
      expect((await call("/api/actions/audit")).body).toMatchObject({ ok: true });
    } finally {
      await hub.close();
    }
  });
});
