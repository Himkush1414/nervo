import { describe, expect, it } from "vitest";
import type { V3 } from "../viewer/src/nerves.js";
import {
  beads,
  ellipsePoint,
  hash01,
  orbPlaces,
  RINGS,
  ringEllipse,
  ringsFor,
} from "../viewer/src/rings.js";

const centre: V3 = [0, 1.3, 0.02];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("rings", () => {
  it("has one ring per system, with unique ids, and only planned rings without a signal source", () => {
    expect(new Set(RINGS.map((r) => r.id)).size).toBe(RINGS.length);
    for (const r of RINGS) {
      const fed = r.organ || r.all || r.prefixes?.length;
      expect(Boolean(fed) || r.planned, r.id).toBe(true);
      expect(r.organ !== undefined || r.at !== undefined, r.id).toBe(true);
    }
    expect(RINGS.filter((r) => r.planned).map((r) => r.id)).toEqual(["storage", "phone"]);
  });

  it("pulses only the rings a real signal belongs to, never planned ones", () => {
    expect(
      ringsFor({ organ: "reflex.linter", source: "reflex.linter", nerve: "lint.finding" }),
    ).toEqual(["linter", "event-log"]);
    expect(ringsFor({ organ: "hub", source: "brain.ollama", nerve: "chat.tokens" })).toEqual([
      "event-log",
      "chat",
    ]);
    expect(ringsFor({ organ: "x", source: "y", nerve: "z" })).toEqual(["event-log"]);
    const planned = RINGS.filter((r) => r.planned).map((r) => r.id);
    const hit = ringsFor({ organ: "storage", source: "storage", nerve: "storage.x" });
    expect(hit.some((id) => planned.includes(id))).toBe(false);
  });

  it("puts every ring exactly through its node, around the body", () => {
    const nodes: V3[] = [
      [0, 1.62, 0.05],
      [0.3, 1.05, 0.25],
      [-0.35, 1.0, 0.2],
      [0, 1.3, 0.12],
      centre,
    ];
    for (const [i, node] of nodes.entries()) {
      const e = ringEllipse(`r${i}`, node, centre);
      expect(dist(ellipsePoint(e, 0), node)).toBeLessThan(1e-6);
      const span = Math.max(Math.hypot(...e.u), Math.hypot(...e.v));
      expect(span).toBeGreaterThan(0.3);
      expect(span).toBeLessThan(1.4);
      expect(e.center.every(Number.isFinite)).toBe(true);
    }
  });

  it("keeps a ring's shape between loads, and differs between rings", () => {
    const a = ringEllipse("linter", [0, 1.2, 0.1], centre);
    expect(ringEllipse("linter", [0, 1.2, 0.1], centre)).toEqual(a);
    expect(ringEllipse("mcp", [0, 1.2, 0.1], centre)).not.toEqual(a);
    expect(hash01("x")).toBeGreaterThanOrEqual(0);
    expect(hash01("x")).toBeLessThan(1);
  });

  it("beads live rings evenly and dashes planned ones", () => {
    const e = ringEllipse("x", [0.3, 1.3, 0.1], centre);
    const live = beads(e, false);
    const planned = beads(e, true);
    expect(live.length).toBeGreaterThan(100);
    expect(planned.length).toBeLessThan(live.length * 0.4);
    expect(planned.length).toBeGreaterThan(live.length * 0.25);
  });

  it("spreads the planned orbs on both sides of the body", () => {
    const at = orbPlaces(["a", "b", "c", "d"], centre);
    const xs = [...at.values()].map((p) => p[0]);
    expect(xs.filter((x) => x < -0.3)).toHaveLength(2);
    expect(xs.filter((x) => x > 0.3)).toHaveLength(2);
  });
});
