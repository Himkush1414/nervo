import { describe, expect, it } from "vitest";
import { createSignal } from "../core/signal.js";
import { EDGES, ORGANS, SignalRouter } from "./bodymap.js";

const sig = (nerve: string, source: string, payload: unknown, traceId?: string) =>
  createSignal(nerve, source, payload, traceId ? { traceId } : {});

describe("body map", () => {
  it("has unique organs inside the view box and edges between known organs", () => {
    const ids = ORGANS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const o of ORGANS) {
      expect(o.x).toBeGreaterThan(0);
      expect(o.x).toBeLessThan(1000);
      expect(o.y).toBeGreaterThan(0);
      expect(o.y).toBeLessThan(720);
    }
    for (const e of EDGES) {
      expect(ids).toContain(e.from);
      expect(ids).toContain(e.to);
      expect(e.id).toBe(`${e.from}>${e.to}`);
    }
  });

  it("routes every nerve on the body, from the sending organ to the receiving one", () => {
    const at = new Map(ORGANS.map((o) => [o.id, [o.x, o.y]]));
    for (const e of EDGES) {
      expect(e.via.length, e.id).toBeGreaterThanOrEqual(3);
      expect(e.via[0], e.id).toEqual(at.get(e.from));
      expect(e.via.at(-1), e.id).toEqual(at.get(e.to));
      for (const [x, y] of e.via) {
        expect(x > 0 && x < 1000 && y > 0 && y < 720, `${e.id} ${x},${y}`).toBe(true);
      }
    }
    for (const o of ORGANS) {
      expect([-1, 1]).toContain(o.side);
      expect(o.ly > 20 && o.ly < 700).toBe(true);
    }
  });
});

describe("SignalRouter", () => {
  const edgeIds = new Set(EDGES.map((e) => e.id));

  it("routes Claude Code and MCP signals from the cortex", () => {
    const r = new SignalRouter();
    expect(
      r.route(sig("cc.file.written", "sense.cc-hooks", { path: "a.html", tool: "Write" })),
    ).toMatchObject({
      edges: ["cortex>sense.cc-hooks"],
      organ: "sense.cc-hooks",
      summary: "Write a.html",
    });
    expect(
      r.route(sig("mcp.call", "thalamus.mcp", { tool: "rule_get", durationMs: 1, ok: true })).edges,
    ).toEqual(["cortex>thalamus.mcp", "thalamus.mcp>memory.catalog"]);
    expect(
      r.route(sig("mcp.call", "thalamus.mcp", { tool: "lint", durationMs: 1, ok: true })).edges,
    ).toEqual(["cortex>thalamus.mcp"]);
  });

  it("sends lint results back to whoever asked, by trace id", () => {
    const r = new SignalRouter();
    const req = sig("lint.request", "reflex.linter", { files: ["a.html"], trigger: "hook" });
    expect(r.route(req).edges).toEqual(["sense.cc-hooks>reflex.linter"]);
    const finding = sig(
      "lint.finding",
      "reflex.linter",
      { ruleId: "a11y-img-alt", severity: "floor", file: "a.html", line: 3, message: "x" },
      req.traceId,
    );
    expect(r.route(finding)).toMatchObject({
      edges: ["reflex.linter>sense.cc-hooks"],
      summary: "floor a11y-img-alt in a.html:3",
    });
    const mcpReq = sig("lint.request", "reflex.linter", { files: [], trigger: "mcp" });
    r.route(mcpReq);
    const summary = sig(
      "lint.summary",
      "reflex.linter",
      {
        files: 1,
        counts: { floor: 0, reflex: 1, polish: 0, waived: 0 },
        durationMs: 3,
        floorClean: true,
      },
      mcpReq.traceId,
    );
    expect(r.route(summary).edges).toEqual(["reflex.linter>thalamus.mcp"]);
    // Unknown trace: assume the CLI.
    expect(
      r.route(
        sig("lint.summary", "reflex.linter", {
          files: 0,
          counts: {},
          durationMs: 0,
          floorClean: true,
        }),
      ).edges,
    ).toEqual(["reflex.linter>core.cli"]);
  });

  it("lights the organ a pain signal is about, without an edge", () => {
    const r = new SignalRouter().route(
      sig("pain.error", "core.cli", {
        organ: "reflex.linter",
        code: "CHECK_FAILED",
        message: "boom",
        recoverable: true,
      }),
    );
    expect(r).toMatchObject({ organ: "reflex.linter", edges: [], summary: "CHECK_FAILED: boom" });
  });

  it("only ever animates edges that exist", () => {
    const r = new SignalRouter();
    const samples = [
      sig("cc.session.start", "sense.cc-hooks", {}),
      sig("cc.stop", "sense.cc-hooks", {}),
      sig("init.done", "motor.init", { created: [], skipped: [] }),
      sig("scaffold.done", "motor.scaffold", { template: "next-app", files: [], durationMs: 1 }),
      ...["hook", "mcp", "cli", "watch"].map((trigger) =>
        sig("lint.request", "reflex.linter", { files: [], trigger }),
      ),
    ];
    for (const s of samples) for (const e of r.route(s).edges) expect(edgeIds).toContain(e);
  });
});
