import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSignal } from "../core/signal.js";
import {
  computeMetrics,
  METRIC_IDS,
  metricsRoutes,
  parseMetricsQuery,
  SignalArchive,
} from "./metrics.js";

const at = (
  iso: string,
  nerve: string,
  payload: Record<string, unknown> = {},
  source = "test.organ",
) => ({
  ts: iso,
  nerve,
  payload,
  source,
});
const DAY = 86_400_000;

describe("metrics", () => {
  const signals = [
    at("2026-12-01T10:00:00.000Z", "cc.session.start"),
    at("2026-12-01T10:05:00.000Z", "lint.summary", { counts: { floor: 1 } }, "reflex.linter"),
    at("2026-12-01T10:05:00.000Z", "lint.finding", { severity: "floor" }, "reflex.linter"),
    at("2026-12-01T10:05:01.000Z", "lint.finding", { severity: "reflex" }, "reflex.linter"),
    at("2026-12-02T09:00:00.000Z", "chat.request"),
    at("2026-12-02T09:00:02.000Z", "chat.done", { tokens: 40, outcome: "ok" }),
    at("2026-12-03T23:30:00.000Z", "mcp.call", { tool: "rules_search", ok: true }),
    at("2026-12-03T23:40:00.000Z", "lint.summary", { counts: { floor: 0 } }, "reflex.linter"),
    // The previous period (the 3 days before 1 Dec).
    at("2026-11-29T12:00:00.000Z", "lint.summary"),
    at("2026-11-30T12:00:00.000Z", "immune.block", { reason: "origin" }),
  ];
  const q = {
    from: Date.parse("2026-12-01T00:00:00Z"),
    to: Date.parse("2026-12-04T00:00:00Z"),
    bucket: "day" as const,
  };

  it("counts real signals per bucket, with totals and the period before", () => {
    const m = computeMetrics(signals, q);
    expect(m.starts).toHaveLength(3);
    expect(m.series.signals).toEqual([4, 2, 2]);
    expect(m.series.lint_runs).toEqual([1, 0, 1]);
    expect(m.totals).toMatchObject({ reflex_findings: 1, polish_findings: 0, clean_runs: 1 });
    expect(m.bySource).toEqual({ "test.organ": 4, "reflex.linter": 4 });
    expect(m.series.floor_findings).toEqual([1, 0, 0]);
    expect(m.series.chat_tokens).toEqual([0, 40, 0]);
    expect(m.totals).toMatchObject({ signals: 8, sessions: 1, mcp_calls: 1, chat_turns: 1 });
    expect(m.previous).toMatchObject({ signals: 2, lint_runs: 1, blocked: 1 });
    expect(m.since).toBe("2026-11-29T12:00:00.000Z");
    for (const id of METRIC_IDS) expect(m.definitions[id].definition.length).toBeGreaterThan(20);
  });

  it("starts days at the viewer's local midnight", () => {
    // India is UTC+5:30 (getTimezoneOffset -330): 23:30 UTC on 3 Dec is 05:00 on 4 Dec there.
    const m = computeMetrics(signals, { ...q, tzOffset: -330 });
    expect(m.from).toBe("2026-11-30T18:30:00.000Z");
    expect(m.series.mcp_calls.at(-1)).toBe(1);
  });

  it("validates the query and refuses ranges with too many buckets", () => {
    const u = (s: string) => new URL(`http://x/api/metrics?${s}`);
    expect(parseMetricsQuery(u("bucket=week"))).toMatch(/bucket/);
    expect(parseMetricsQuery(u("from=2026-12-02&to=2026-12-01"))).toMatch(/before/);
    expect(parseMetricsQuery(u("from=2025-01-01&to=2026-12-01&bucket=hour"))).toMatch(/too many/);
    expect(parseMetricsQuery(u("tz=99999"))).toMatch(/tz/);
    const ok = parseMetricsQuery(u(""), Date.parse("2026-12-10T00:00:00Z"));
    expect(ok).toMatchObject({ bucket: "day", to: Date.parse("2026-12-10T00:00:00Z") });
    expect(typeof ok === "object" && ok.to - ok.from).toBe(7 * DAY);
  });

  it("reads the active log and its rotated copies, re-reading only when they change", () => {
    const root = mkdtempSync(join(tmpdir(), "nervo-metrics-"));
    mkdirSync(join(root, ".nervo"));
    const line = (nerve: string) => `${JSON.stringify(createSignal(nerve, "test.organ", {}))}\n`;
    writeFileSync(join(root, ".nervo", "events.2.jsonl"), line("lint.summary"));
    writeFileSync(join(root, ".nervo", "events.1.jsonl"), line("mcp.call"));
    writeFileSync(join(root, ".nervo", "events.jsonl"), `${line("chat.request")}not json\n`);
    const archive = new SignalArchive(root);
    expect(archive.signals().map((s) => s.nerve)).toEqual([
      "lint.summary",
      "mcp.call",
      "chat.request",
    ]);
    const first = archive.signals();
    expect(archive.signals()).toBe(first);
    writeFileSync(join(root, ".nervo", "events.jsonl"), line("chat.request") + line("cc.stop"));
    expect(archive.signals()).toHaveLength(4);
  });

  it("serves GET /api/metrics, and 400 with a reason for a bad query", async () => {
    const root = mkdtempSync(join(tmpdir(), "nervo-metrics-"));
    const [route] = metricsRoutes(root, () => Date.parse("2026-12-10T00:00:00Z"));
    const reply = (query: string) => {
      let status = 0;
      let body = "";
      const res = {
        writeHead: (s: number) => {
          status = s;
        },
        end: (b: string) => {
          body = b;
        },
      };
      route?.handle({
        req: {} as never,
        res: res as never,
        url: new URL(`http://x/api/metrics${query}`),
        body: undefined,
      });
      return { status, json: JSON.parse(body) };
    };
    const ok = reply("?bucket=hour&from=2026-12-09T00:00:00Z&to=2026-12-10T00:00:00Z");
    expect(ok.status).toBe(200);
    expect(ok.json.starts).toHaveLength(24);
    expect(ok.json.totals.signals).toBe(0);
    expect(reply("?bucket=year").status).toBe(400);
  });
});
