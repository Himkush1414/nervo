import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EDGES, ORGANS } from "../src/ui/bodymap.js";
import { buildNerveNet, type Landmark, ORGAN_KEYS, smooth, type V3 } from "../viewer/src/nerves.js";

// Real landmarks (bones, arteries, brain parts) from the anatomy model's manifest.
const fixture = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "anatomy-landmarks.json"), "utf8"),
) as { groupCenters: Record<string, V3>; landmarks: Landmark[] };
const net = buildNerveNet(fixture.landmarks, fixture.groupCenters);
const byId = new Map(net.nerves.map((n) => [n.id, n]));

describe("generated nerve network", () => {
  it("is dense: hundreds of nerves and thousands of fine branches", () => {
    expect(net.nerves.length).toBeGreaterThanOrEqual(300);
    expect(net.twigs.length).toBeGreaterThanOrEqual(15000);
    // Within the draw budget: at most 150,000 fine line segments.
    const segments = net.twigs.reduce((n, t) => n + t.points.length - 1, 0);
    expect(segments).toBeLessThanOrEqual(150_000);
    // Branches split up to two more times, so tips can fade by generation.
    expect(new Set(net.twigs.map((t) => t.gen))).toEqual(new Set([0, 1, 2]));
    for (const id of [
      "cord",
      "brainstem",
      "vagus:left",
      "vagus:right",
      "median:left",
      "ulnar:right",
      "radial:left",
      "sciatic:right",
      "tibial:left",
      "common-fibular:right",
      "femoral:left",
      "phrenic:right",
      "facial:left",
      "intercostal-t6:right",
      "root:left:C5",
      "root:right:S1",
      "digit-1-a:left",
      "toe-0-p:right",
    ])
      expect(byId.has(id), id).toBe(true);
  });

  it("has a spinal nerve on both sides at every level from C1 to S5", () => {
    const levels = [
      ...Array.from({ length: 8 }, (_, i) => `C${i + 1}`),
      ...Array.from({ length: 12 }, (_, i) => `T${i + 1}`),
      ...Array.from({ length: 5 }, (_, i) => `L${i + 1}`),
      ...Array.from({ length: 5 }, (_, i) => `S${i + 1}`),
    ];
    for (const side of ["left", "right"])
      for (const lvl of levels) expect(byId.has(`root:${side}:${lvl}`), lvl).toBe(true);
  });

  it("is the same on every run", () => {
    const again = buildNerveNet(fixture.landmarks, fixture.groupCenters);
    expect(again.twigs.length).toBe(net.twigs.length);
    expect(again.twigs[100]?.points).toEqual(net.twigs[100]?.points);
  });

  it("stays inside the body and mirrors left and right", () => {
    for (const n of net.nerves)
      for (const [x, y, z] of n.points) {
        expect(Math.abs(x)).toBeLessThan(0.36);
        expect(y).toBeGreaterThan(-0.01);
        expect(y).toBeLessThan(1.75);
        expect(Math.abs(z)).toBeLessThan(0.16);
      }
    const l = byId.get("median:left")?.points ?? [];
    const r = byId.get("median:right")?.points ?? [];
    expect(l.length).toBeGreaterThan(50);
    const a = l[Math.floor(l.length / 2)] as V3;
    const b = r[Math.floor(r.length / 2)] as V3;
    expect(a[0]).toBeGreaterThan(0.1); // body left is +x
    expect(Math.abs(a[0] + b[0])).toBeLessThan(0.01);
    expect(Math.abs(a[1] - b[1])).toBeLessThan(0.01);
  });

  it("follows the real bones: the median nerve ends in the palm, digital nerves at fingertips", () => {
    const lm = new Map(fixture.landmarks.map((x) => [x.name, x]));
    const palm = lm.get("left third metacarpal bone")?.center as V3;
    const median = byId.get("median:left")?.points ?? [];
    const end = median[median.length - 1] as V3;
    expect(Math.hypot(end[0] - palm[0], end[1] - palm[1])).toBeLessThan(0.02);
    const tipBone = lm.get("distal phalanx of left index finger") as Landmark;
    const digit = byId.get("digit-1-a:left")?.points ?? [];
    const tip = digit[digit.length - 1] as V3;
    expect(tip[1]).toBeLessThan(tipBone.center[1]);
    expect(Math.abs(tip[0] - tipBone.center[0])).toBeLessThan(0.01);
  });

  it("routes every Nervo link along real nerve paths", () => {
    expect(Object.keys(ORGAN_KEYS).sort()).toEqual(ORGANS.map((o) => o.id).sort());
    for (const [organ, key] of Object.entries(ORGAN_KEYS))
      expect(net.waypoints.has(key), `${organ} → ${key}`).toBe(true);
    for (const e of EDGES) {
      const r = net.route(e.from, e.to);
      expect(r, e.id).toBeDefined();
      const start = r?.points[0] as V3;
      const end = r?.points[(r?.points.length ?? 1) - 1] as V3;
      expect(start).toEqual(net.waypoints.get(ORGAN_KEYS[e.from] as string));
      expect(end).toEqual(net.waypoints.get(ORGAN_KEYS[e.to] as string));
    }
    // Touch (left hand) to the cortex: median nerve, brachial plexus, cord, brainstem.
    expect(net.route("sense.cc-hooks", "cortex")?.nerves).toEqual([
      "median:left",
      "plexus-lateral:left",
      "plexus-c5:left",
      "root:left:C5",
      "cord",
      "brainstem",
      "radiation:left",
    ]);
    // The voice (larynx) reaches the brain through the recurrent laryngeal and vagus nerves.
    expect(net.route("core.cli", "thalamus.mcp")?.nerves.slice(0, 3)).toEqual([
      "recurrent:right",
      "vagus:right",
      "brainstem",
    ]);
    expect(net.route("core.cli", "motor.scaffold")?.nerves).toContain("sciatic:right");
  });

  it("degrades without landmarks instead of failing", () => {
    const empty = buildNerveNet([]);
    expect(empty.nerves).toEqual([]);
    expect(empty.route("cortex", "sense.cc-hooks")).toBeUndefined();
    expect(net.route("cortex", "nowhere")).toBeUndefined();
  });

  it("smooths through every waypoint, ends included", () => {
    const pts: V3[] = [
      [0, 0, 0],
      [0.1, 0, 0],
      [0.1, 0.1, 0],
    ];
    const s = smooth(pts, 0.01);
    expect(s[0]).toEqual(pts[0]);
    expect(s[s.length - 1]).toEqual(pts[2]);
    expect(s.some((p) => Math.hypot(p[0] - 0.1, p[1]) < 1e-9)).toBe(true);
    expect(s.length).toBeGreaterThan(20);
  });
});
