import { describe, expect, it } from "vitest";
import {
  buildFigure,
  ends,
  makePoser,
  OPEN_POSE,
  RIG_BONES,
  type Rig,
  rigFrom,
  rng,
  segment,
} from "../viewer/src/figure.js";
import type { V3 } from "../viewer/src/nerves.js";

// A rest-pose rig shaped like the BodyParts3D model (metres, +x = body's left, +z = front).
const arm = (s: number) => ({
  shoulder: [0.17 * s, 1.4, -0.03] as V3,
  elbow: [0.2 * s, 1.12, -0.04] as V3,
  wrist: [0.25 * s, 0.87, 0] as V3,
  tip: [0.27 * s, 0.7, 0.02] as V3,
});
const RIG: Rig = {
  arm: { L: arm(1), R: arm(-1) },
  neck: [0, 1.45, -0.05],
  lumbar: [0, 1.0, -0.05],
};

/** A crude body surface: a torso cylinder, a head sphere and arm tubes along the rig. */
function body(count: number): { points: Float32Array; normals: Float32Array } {
  const r = rng(3);
  const pts: number[] = [];
  const nrm: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const pick = r();
    if (pick < 0.5) {
      const y = 0.9 + r() * 0.55;
      pts.push(Math.cos(a) * 0.14, y, Math.sin(a) * 0.1 - 0.02);
      nrm.push(Math.cos(a), 0, Math.sin(a));
    } else if (pick < 0.65) {
      const u = r() * 2 - 1;
      const s = Math.sqrt(1 - u * u);
      pts.push(Math.cos(a) * s * 0.09, 1.62 + u * 0.11, Math.sin(a) * s * 0.1);
      nrm.push(Math.cos(a) * s, u, Math.sin(a) * s);
    } else {
      const side = r() < 0.5 ? RIG.arm.L : RIG.arm.R;
      const t = r();
      const c =
        t < 0.6
          ? side.shoulder.map((v, k) => v + ((side.wrist[k] as number) - v) * (t / 0.6))
          : side.wrist.map((v, k) => v + ((side.tip[k] as number) - v) * ((t - 0.6) / 0.4));
      const rad = t < 0.6 ? 0.04 : 0.025;
      pts.push(
        (c[0] as number) + Math.cos(a) * rad,
        c[1] as number,
        (c[2] as number) + Math.sin(a) * rad,
      );
      nrm.push(Math.cos(a), 0, Math.sin(a));
    }
  }
  return { points: new Float32Array(pts), normals: new Float32Array(nrm) };
}

describe("figure rig and pose", () => {
  it("measures joint ends from bone vertices", () => {
    const bone = new Float32Array([
      0.2, 1.4, 0, 0.21, 1.39, 0, 0.2, 1.2, 0, 0.19, 1.1, 0, 0.2, 1.11, 0,
    ]);
    const e = ends(bone, 0.02);
    expect(e.top[1]).toBeCloseTo(1.395, 3);
    expect(e.bottom[1]).toBeCloseTo(1.105, 3);
    expect(segment([1, 1, 0], [0, 0, 0], [2, 0, 0])).toEqual({ d: 1, t: 0.5 });
  });

  it("builds a rig only when every bone is there", () => {
    const tube = (a: V3, b: V3) => new Float32Array([...a, ...b]);
    const bones: Record<string, Float32Array> = {
      [RIG_BONES.humerus.L]: tube([0.17, 1.4, 0], [0.2, 1.12, 0]),
      [RIG_BONES.humerus.R]: tube([-0.17, 1.4, 0], [-0.2, 1.12, 0]),
      [RIG_BONES.radius.L]: tube([0.2, 1.11, 0], [0.25, 0.87, 0]),
      [RIG_BONES.radius.R]: tube([-0.2, 1.11, 0], [-0.25, 0.87, 0]),
      [RIG_BONES.metacarpal.L]: tube([0.26, 0.85, 0], [0.26, 0.79, 0]),
      [RIG_BONES.metacarpal.R]: tube([-0.26, 0.85, 0], [-0.26, 0.79, 0]),
      [RIG_BONES.neck]: tube([0, 1.46, 0], [0, 1.44, 0]),
      [RIG_BONES.lumbar]: tube([0, 1.01, 0], [0, 0.99, 0]),
    };
    const rig = rigFrom((id) => bones[id]);
    expect(rig?.arm.L.elbow[1]).toBeCloseTo(1.115, 3);
    expect(rig?.arm.R.shoulder[0]).toBeCloseTo(-0.17, 3);
    expect(rig?.neck[1]).toBeCloseTo(1.45, 3);
    expect(rigFrom((id) => (id === RIG_BONES.lumbar ? undefined : bones[id]))).toBeUndefined();
  });

  it("brings the forearms forward and out with the palms up, and leaves the torso alone", () => {
    const poser = makePoser(RIG, OPEN_POSE);
    for (const [side, s] of [
      ["L", 1],
      ["R", -1],
    ] as const) {
      const wrist = poser.point(RIG.arm[side].wrist);
      const elbow = poser.point(RIG.arm[side].elbow);
      expect(wrist[2] - elbow[2]).toBeGreaterThan(0.08); // forward
      expect((wrist[0] - elbow[0]) * s).toBeGreaterThan(0.1); // outwards
      // Angled down and out, not hanging: the target's open, offering hands.
      expect(elbow[1] - wrist[1]).toBeGreaterThan(0.08);
      expect(elbow[1] - wrist[1]).toBeLessThan(0.2);
      // The palm faced forward at rest; once the elbow bends it faces up and towards the viewer.
      const palm = poser.normal(RIG.arm[side].tip, [0, 0, 1]);
      expect(palm[1]).toBeGreaterThan(0.7);
      expect(palm[2]).toBeGreaterThan(0);
    }
    expect(poser.point([0, 1.2, 0.08])).toEqual([0, 1.2, 0.08]);
    expect(poser.region([0, 0.5, 0]).region).toBe("drop");
    expect(poser.region([0.2, 1.0, -0.02]).region).toBe("arm");
    // Skin by the hip that is too wide for the torso is dropped, not left floating.
    expect(poser.region([0.175, 1.0, 0.06]).region).toBe("drop");
  });

  it("smooths the head onto a faceless ellipsoid", () => {
    const poser = makePoser(RIG);
    const nose = poser.point([0, 1.6, 0.12]);
    const chin = poser.point([0.02, 1.6, 0.1]);
    // Both end on the same smooth surface: no nose sticking out.
    expect(Math.abs(nose[2] - chin[2])).toBeLessThan(0.01);
  });
});

describe("figure filaments", () => {
  const poser = makePoser(RIG);
  const input = { ...body(12_000), threads: 600, steps: 20 };
  const fig = buildFigure(poser, input);

  it("weaves threads, a web and core rays as finite line segments", () => {
    const segments = fig.positions.length / 6;
    expect(segments).toBeGreaterThan(3000);
    expect(fig.normals.length).toBe(fig.positions.length);
    expect(fig.colors.length).toBe(fig.positions.length);
    expect(fig.positions.every(Number.isFinite)).toBe(true);
    expect(fig.nodes.length % 3).toBe(0);
    expect(fig.nodes.length).toBeGreaterThan(0);
  });

  it("keeps nothing below the waist except the arms, and puts the core on the chest", () => {
    let low = Infinity;
    for (let i = 1; i < fig.surface.length; i += 3) low = Math.min(low, fig.surface[i] as number);
    expect(low).toBeGreaterThan(poser.waist - 0.2);
    expect(fig.core[0]).toBeCloseTo(0, 2);
    expect(fig.core[1]).toBeGreaterThan(1.2);
    expect(fig.core[1]).toBeLessThan(1.4);
    expect(fig.crown[1]).toBeGreaterThan(1.65);
  });

  it("is the same on every load (seeded)", () => {
    const again = buildFigure(poser, input);
    expect(again.positions.length).toBe(fig.positions.length);
    expect(again.positions[100]).toBe(fig.positions[100]);
  });
});
