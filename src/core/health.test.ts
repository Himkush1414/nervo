import { describe, expect, it } from "vitest";
import { computeHealth, HealthMonitor, type OrganObservations } from "./health.js";
import { createSignal } from "./signal.js";

const NOW = 1_000_000;
const obs = (o: Partial<OrganObservations> = {}): OrganObservations => ({
  errors: [],
  quarantined: false,
  ...o,
});
const long = { beatIntervalMs: 1000, latencySetPointMs: 200 };

describe("computeHealth", () => {
  it("is gray without any data, never green", () => {
    expect(computeHealth(undefined, NOW).color).toBe("gray");
    expect(computeHealth(obs(), NOW).color).toBe("gray");
    expect(computeHealth(obs({ lastWork: NOW }), NOW, long).color).toBe("gray");
  });

  it("long-lived: green when beating and active, blue when idle", () => {
    expect(computeHealth(obs({ lastBeat: NOW - 500, lastWork: NOW - 1000 }), NOW, long).color).toBe(
      "green",
    );
    expect(computeHealth(obs({ lastBeat: NOW - 500 }), NOW, long).color).toBe("blue");
  });

  it("long-lived: missed beats go amber then red", () => {
    expect(computeHealth(obs({ lastBeat: NOW - 1999 }), NOW, long).color).toBe("blue");
    expect(computeHealth(obs({ lastBeat: NOW - 2000 }), NOW, long)).toEqual({
      color: "amber",
      reason: "1 missed heartbeat",
    });
    expect(computeHealth(obs({ lastBeat: NOW - 3500 }), NOW, long).color).toBe("amber");
    expect(computeHealth(obs({ lastBeat: NOW - 4000 }), NOW, long).color).toBe("red");
  });

  it("reported status degraded/failed maps to amber/red", () => {
    expect(computeHealth(obs({ lastBeat: NOW, beatStatus: "degraded" }), NOW, long).color).toBe(
      "amber",
    );
    expect(computeHealth(obs({ lastBeat: NOW, beatStatus: "failed" }), NOW, long).color).toBe(
      "red",
    );
  });

  it("errors: 1-2 recoverable is amber, 3+ or unrecoverable is red, old ones expire", () => {
    const base = { lastBeat: NOW };
    const err = (ago: number, recoverable = true) => ({ ts: NOW - ago, recoverable });
    expect(computeHealth(obs({ ...base, errors: [err(10)] }), NOW, long).color).toBe("amber");
    expect(computeHealth(obs({ ...base, errors: [err(1), err(2), err(3)] }), NOW, long).color).toBe(
      "red",
    );
    expect(computeHealth(obs({ ...base, errors: [err(1, false)] }), NOW, long).color).toBe("red");
    expect(computeHealth(obs({ ...base, errors: [err(61_000, false)] }), NOW, long).color).toBe(
      "blue",
    );
  });

  it("latency above the set-point is amber", () => {
    expect(computeHealth(obs({ lastBeat: NOW, latencyMs: 350 }), NOW, long)).toEqual({
      color: "amber",
      reason: "latency 350 ms above 200 ms",
    });
  });

  it("quarantine is always red", () => {
    expect(computeHealth(obs({ lastBeat: NOW, quarantined: true }), NOW, long).color).toBe("red");
  });

  it("short-lived: last run decides; recent is green, old is blue", () => {
    expect(computeHealth(obs({ lastRun: { ts: NOW - 5, ok: true } }), NOW).color).toBe("green");
    expect(computeHealth(obs({ lastRun: { ts: NOW - 70_000, ok: true } }), NOW).color).toBe("blue");
    expect(computeHealth(obs({ lastRun: { ts: NOW - 5, ok: false } }), NOW).color).toBe("red");
  });
});

const at = (ms: number) => ({ now: new Date(ms) });

describe("HealthMonitor", () => {
  it("tracks a long-lived organ from beats and reports only changes", () => {
    const m = new HealthMonitor();
    m.configure("runtime.heart", { beatIntervalMs: 1000 });
    expect(m.evaluate(NOW)).toEqual([
      { organ: "runtime.heart", color: "gray", reason: "no data yet", since: NOW },
    ]);
    m.observe(
      createSignal(
        "health.beat",
        "runtime.heart",
        { organ: "runtime.heart", status: "ok" },
        at(NOW),
      ),
    );
    expect(m.evaluate(NOW + 10).map((c) => c.color)).toEqual(["blue"]);
    expect(m.evaluate(NOW + 20)).toEqual([]);
    expect(m.evaluate(NOW + 4500).map((c) => c.color)).toEqual(["red"]);
  });

  it("treats work signals from an unconfigured organ as successful short runs", () => {
    const m = new HealthMonitor();
    const summary = {
      files: 1,
      counts: { floor: 0, reflex: 0, polish: 0, waived: 0 },
      durationMs: 9,
      floorClean: true,
    };
    m.observe(createSignal("lint.summary", "reflex.linter", summary, at(NOW)));
    expect(m.verdict("reflex.linter", NOW + 1).color).toBe("green");
    expect(m.verdict("reflex.linter", NOW + 61_000).color).toBe("blue");
  });

  it("attributes pain and lifecycle signals to the organ named in the payload", () => {
    const m = new HealthMonitor();
    m.observe(
      createSignal(
        "pain.error",
        "core.bus",
        { organ: "reflex.linter", code: "X", message: "x", recoverable: false },
        at(NOW),
      ),
    );
    expect(m.verdict("reflex.linter", NOW).color).toBe("red");
    expect(m.verdict("core.bus", NOW).color).toBe("gray");
    m.observe(
      createSignal(
        "organ.lifecycle",
        "core.runtime",
        { organ: "dev.x", phase: "quarantined" },
        at(NOW),
      ),
    );
    expect(m.verdict("dev.x", NOW).reason).toBe("quarantined");
    m.observe(
      createSignal("organ.lifecycle", "core.runtime", { organ: "dev.x", phase: "start" }, at(NOW)),
    );
    m.observe(
      createSignal("organ.lifecycle", "core.runtime", { organ: "dev.x", phase: "crash" }, at(NOW)),
    );
    expect(m.verdict("dev.x", NOW).reason).toBe("last run failed");
  });

  it("follows immune verdicts and ignores its own health.state signals", () => {
    const m = new HealthMonitor();
    m.observe(
      createSignal(
        "immune.verdict",
        "immune.gate",
        { organ: "dev.y", verdict: "quarantine", reasons: [] },
        at(NOW),
      ),
    );
    expect(m.verdict("dev.y", NOW).color).toBe("red");
    m.observe(
      createSignal(
        "health.state",
        "core.health",
        { organ: "z.z", color: "green", since: new Date(NOW).toISOString(), reason: "x" },
        at(NOW),
      ),
    );
    expect(m.organs()).not.toContain("z.z");
  });
});
