import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  EventLogTail,
  EventLogWriter,
  eventLogPath,
  parseLines,
  readEventLog,
  readLastSignals,
} from "./eventlog.js";
import { createSignal } from "./signal.js";

function tmpProject(): string {
  const root = mkdtempSync(join(tmpdir(), "nervo-log-"));
  writeFileSync(join(root, "package.json"), "{}");
  return root;
}

function permissionsSupported(dir: string): boolean {
  const probe = join(dir, ".perm-probe");
  writeFileSync(probe, "", { mode: 0o600 });
  return (statSync(probe).mode & 0o777) === 0o600;
}

const beat = () =>
  createSignal("health.beat", "runtime.heart", { organ: "runtime.heart", status: "ok" });

describe("EventLogWriter", () => {
  it("creates .nervo/events.jsonl and appends one line per signal", () => {
    const root = tmpProject();
    const path = eventLogPath(root);
    const w = new EventLogWriter(path);
    const a = beat();
    const b = beat();
    w.append(a);
    w.append(b);
    expect(path).toMatch(/\.nervo\/events\.jsonl$/);
    const { signals, skipped } = readEventLog(path);
    expect(signals.map((s) => s.id)).toEqual([a.id, b.id]);
    expect(skipped).toBe(0);
    // Some mounts (e.g. Windows drives under WSL) ignore permissions; only check where chmod works.
    if (permissionsSupported(root)) expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it("rotates past maxBytes and keeps only `keep` old files", () => {
    const root = tmpProject();
    const path = eventLogPath(root);
    const w = new EventLogWriter(path, { maxBytes: 600, keep: 2 });
    for (let i = 0; i < 30; i++) w.append(beat());
    expect(statSync(path).size).toBeLessThanOrEqual(600);
    expect(existsSync(path.replace(".jsonl", ".1.jsonl"))).toBe(true);
    expect(existsSync(path.replace(".jsonl", ".2.jsonl"))).toBe(true);
    expect(existsSync(path.replace(".jsonl", ".3.jsonl"))).toBe(false);
  });
});

describe("reading", () => {
  it("skips corrupt and non-signal lines", () => {
    const good = JSON.stringify(beat());
    const out = parseLines(`${good}\n{not json\n{"v":2}\n\n${good}\n`);
    expect(out.signals).toHaveLength(2);
    expect(out.skipped).toBe(2);
  });

  it("returns nothing for a missing log", () => {
    expect(readEventLog("/nonexistent/events.jsonl")).toEqual({ signals: [], skipped: 0 });
  });

  it("readLastSignals returns the newest n", () => {
    const path = eventLogPath(tmpProject());
    const w = new EventLogWriter(path);
    const ids = Array.from({ length: 5 }, () => {
      const s = beat();
      w.append(s);
      return s.id;
    });
    expect(readLastSignals(path, 2).map((s) => s.id)).toEqual(ids.slice(3));
  });
});

describe("EventLogTail", () => {
  it("returns only new signals on each poll", () => {
    const path = eventLogPath(tmpProject());
    const w = new EventLogWriter(path);
    const tail = new EventLogTail(path);
    expect(tail.poll()).toEqual([]);
    w.append(beat());
    expect(tail.poll()).toHaveLength(1);
    expect(tail.poll()).toHaveLength(0);
    w.append(beat());
    w.append(beat());
    expect(tail.poll()).toHaveLength(2);
  });

  it("can start from the end and ignore history", () => {
    const path = eventLogPath(tmpProject());
    const w = new EventLogWriter(path);
    w.append(beat());
    const tail = new EventLogTail(path, true);
    expect(tail.poll()).toHaveLength(0);
    w.append(beat());
    expect(tail.poll()).toHaveLength(1);
  });

  it("holds back a half-written line until it is complete", () => {
    const path = eventLogPath(tmpProject());
    new EventLogWriter(path).append(beat());
    const tail = new EventLogTail(path);
    tail.poll();
    const line = JSON.stringify(beat());
    appendFileSync(path, line.slice(0, 20));
    expect(tail.poll()).toHaveLength(0);
    appendFileSync(path, `${line.slice(20)}\n`);
    expect(tail.poll()).toHaveLength(1);
  });

  it("restarts from the beginning after rotation", () => {
    const path = eventLogPath(tmpProject());
    const w = new EventLogWriter(path, { maxBytes: 600, keep: 1 });
    const tail = new EventLogTail(path);
    for (let i = 0; i < 3; i++) w.append(beat());
    tail.poll();
    for (let i = 0; i < 10; i++) w.append(beat());
    const got = tail.poll();
    expect(got.length).toBeGreaterThan(0);
    expect(readFileSync(path, "utf8").split("\n").filter(Boolean).length).toBe(got.length);
  });
});
