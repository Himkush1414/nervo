import { describe, expect, it } from "vitest";
import { z } from "zod";
import { isNervoError } from "./errors.js";
import { coreNerves, NerveRegistry } from "./nerves.js";

const goodSamples: Record<keyof typeof coreNerves, unknown> = {
  "organ.lifecycle": { organ: "reflex.linter", phase: "ready", pid: 12 },
  "health.beat": { organ: "runtime.heart", status: "ok", metrics: { lag: 1 } },
  "health.state": {
    organ: "reflex.linter",
    color: "green",
    since: "2026-12-10T00:00:00.000Z",
    reason: "beating",
  },
  "pain.error": { organ: "reflex.linter", code: "CHECK_FAILED", message: "x", recoverable: true },
  "cc.session.start": {},
  "cc.file.written": { path: "src/a.tsx", tool: "Write" },
  "cc.stop": { sessionId: "s1" },
  "lint.request": { files: ["src/a.css"], trigger: "cli" },
  "lint.finding": {
    ruleId: "a11y-img-alt",
    severity: "floor",
    file: "a.html",
    line: 3,
    message: "x",
  },
  "lint.summary": {
    files: 1,
    counts: { floor: 0, reflex: 1, polish: 0, waived: 0 },
    durationMs: 12,
    floorClean: true,
  },
  "floor.report": { unresolved: 0, ruleIds: [] },
  "scaffold.done": { template: "static-site", files: ["index.html"], durationMs: 5 },
  "init.done": { created: ["DESIGN.md"], skipped: [] },
  "mcp.call": { tool: "nervo_rule_get", durationMs: 3, ok: true },
  "immune.verdict": { organ: "dev.color", verdict: "allow", reasons: [] },
  "immune.block": { reason: "origin", method: "POST", path: "/api/chat" },
  "chat.request": { adapter: "echo", chars: 12, redactions: 0 },
  "chat.tokens": { adapter: "echo", count: 20, perSecond: 80 },
  "chat.done": { adapter: "echo", tokens: 60, durationMs: 800, outcome: "ok" },
  "tool.proposed": { limb: "limb.note", action: "a1", bytes: 120 },
  "tool.confirmed": { limb: "limb.note", action: "a1" },
  "tool.executed": { limb: "limb.note", action: "a1", bytes: 120, durationMs: 3 },
  "tool.rejected": { limb: "limb.note", action: "a1", reason: "hash" },
  "tool.failed": { limb: "limb.note", action: "a1", code: "IO_ERROR" },
};

describe("core nerves", () => {
  const registry = new NerveRegistry();

  it("registers every core nerve with a description and direction", () => {
    expect(registry.list().map((n) => n.name)).toEqual(Object.keys(coreNerves).sort());
    for (const n of registry.list()) {
      expect(n.description.length).toBeGreaterThan(10);
      expect(["afferent", "efferent", "internal"]).toContain(n.direction);
    }
  });

  for (const [name, sample] of Object.entries(goodSamples)) {
    it(`${name} accepts a good payload and rejects garbage`, () => {
      expect(() => registry.validate(name, sample)).not.toThrow();
      expect(() => registry.validate(name, "garbage")).toThrow(/Invalid payload/);
    });
  }

  it("refuses absolute paths in file payloads (signals stay project-relative)", () => {
    expect(() =>
      registry.validate("cc.file.written", { path: "/home/u/x.css", tool: "Write" }),
    ).toThrow(/project-relative/);
    expect(() =>
      registry.validate("cc.file.written", { path: "C:\\x.css", tool: "Write" }),
    ).toThrow(/project-relative/);
  });
});

describe("NerveRegistry", () => {
  it("throws UNKNOWN_NERVE for nerves nobody registered", () => {
    try {
      new NerveRegistry().get("no.such");
      expect.fail("should throw");
    } catch (e) {
      expect(isNervoError(e, "UNKNOWN_NERVE")).toBe(true);
    }
  });

  it("lets organs register extra nerves but not duplicates or bad names", () => {
    const r = new NerveRegistry(false);
    r.register({
      name: "dev.ping",
      direction: "internal",
      description: "test",
      schema: z.object({}),
    });
    expect(r.has("dev.ping")).toBe(true);
    expect(() =>
      r.register({
        name: "dev.ping",
        direction: "internal",
        description: "x",
        schema: z.object({}),
      }),
    ).toThrow(/already registered/);
    expect(() =>
      r.register({
        name: "BadName",
        direction: "internal",
        description: "x",
        schema: z.object({}),
      }),
    ).toThrow(/Invalid nerve name/);
  });
});
