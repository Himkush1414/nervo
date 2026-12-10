/**
 * Procedural anatomy for Nervo: a front-view nervous system with a point-cloud
 * brain, brainstem, spinal cord, plexuses, limb nerves with branches, rib-like
 * intercostal nerves and cranial nerves. Original work: nothing is traced or
 * downloaded. Deterministic for a given seed, so the README hero
 * (scripts/make-hero.mjs) and the nerve map draw the same body.
 *
 * Coordinates: the body's midline is at x = cx; the brain spans y ≈ 32-155,
 * the feet end at y ≈ 650.
 */

export type Pt = [number, number];
export type Dot = [number, number, number];
/** [SVG path data, stroke width, stroke opacity] */
export type Nerve = [string, number, number];

export interface Anatomy {
  cx: number;
  cord: Pt[];
  armL: Pt[];
  armR: Pt[];
  legL: Pt[];
  legR: Pt[];
  nerves: Nerve[];
  dust: Dot[];
  /** Brain points in four brightness bands, dim (deep) to bright (surface). */
  brain: Dot[][];
  /** Brain points drawn in the accent colour. */
  lit: Dot[];
  sulci: string[];
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const round = (v: number): number => Math.round(v * 10) / 10;

/** Catmull-Rom through the points, as a cubic Bézier path. */
export function smooth(pts: Pt[]): string {
  const first = pts[0];
  if (!first) return "";
  let d = `M${round(first[0])} ${round(first[1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i] as Pt;
    const p2 = pts[i + 1] as Pt;
    const p0 = pts[i - 1] ?? p1;
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${round(c1[0] ?? 0)} ${round(c1[1] ?? 0)} ${round(c2[0] ?? 0)} ${round(c2[1] ?? 0)} ${round(p2[0])} ${round(p2[1])}`;
  }
  return d;
}

/** Points sampled along a polyline every `step` px, with their direction. */
function along(pts: Pt[], step: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i] as Pt;
    const [x2, y2] = pts[i + 1] as Pt;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    for (let s = 0; s < len; s += step)
      out.push([x1 + ((x2 - x1) * s) / len, y1 + ((y2 - y1) * s) / len, ang]);
  }
  return out;
}

const mirror = (cx: number, pts: Pt[]): Pt[] => pts.map(([x, y]) => [2 * cx - x, y]);

export function anatomy(seed = 1414, cx = 640): Anatomy {
  const r = rng(seed);
  const CX = cx;
  const cord: Pt[] = [
    [CX, 186],
    [CX + 2, 240],
    [CX - 1, 300],
    [CX + 1, 350],
    [CX, 392],
  ];
  const armL: Pt[] = [
    [CX, 210],
    [CX - 66, 226],
    [CX - 98, 302],
    [CX - 127, 374],
    [CX - 138, 404],
  ];
  const armR = mirror(CX, armL);
  const legL: Pt[] = [
    [CX, 372],
    [CX - 24, 412],
    [CX - 40, 515],
    [CX - 49, 612],
    [CX - 61, 638],
  ];
  const legR = mirror(CX, legL);
  const nerves: Nerve[] = [];
  const dust: Dot[] = [];

  const branch = (
    x: number,
    y: number,
    ang: number,
    len: number,
    depth: number,
    outward: number,
  ): void => {
    const bend = (r() - 0.5) * 0.6;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const mx = x + Math.cos(ang + bend) * len * 0.55;
    const my = y + Math.sin(ang + bend) * len * 0.55;
    nerves.push([
      `M${round(x)} ${round(y)}Q${round(mx)} ${round(my)} ${round(x2)} ${round(y2)}`,
      0.5 + depth * 0.2,
      0.3 + depth * 0.12,
    ]);
    if (depth > 0) {
      const k = 1 + Math.floor(r() * 2);
      for (let i = 0; i < k; i++) {
        branch(
          x2,
          y2,
          ang + (r() - 0.5) * 1.1 + outward * 0.15,
          len * (0.5 + r() * 0.25),
          depth - 1,
          outward,
        );
      }
    }
  };
  const limb = (pts: Pt[], outward: number): void => {
    for (const [x, y, ang] of along(pts.slice(1), 13)) {
      for (const side of [-1, 1]) {
        if (r() < 0.55)
          branch(x, y, ang + side * (0.6 + r() * 0.7), 9 + r() * 18, r() < 0.4 ? 2 : 1, outward);
      }
      if (r() < 0.8) dust.push([x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, 0.5 + r() * 0.6]);
    }
  };
  limb(armL, -1);
  limb(armR, 1);
  limb(legL, -1);
  limb(legR, 1);

  // Plexuses: several roots leave the cord and merge into each limb's nerve.
  for (const s of [-1, 1]) {
    const [sx, sy] = (s < 0 ? armL[1] : armR[1]) as Pt;
    for (const ry of [196, 206, 216, 226]) {
      nerves.push([
        smooth([
          [CX + s, ry],
          [CX + s * 22, ry + 4 + r() * 4],
          [CX + s * 48, sy - 3 + r() * 6],
          [sx, sy],
        ]),
        0.9,
        0.62,
      ]);
    }
    const [hx, hy] = (s < 0 ? legL[1] : legR[1]) as Pt;
    for (const ry of [346, 358, 370, 382]) {
      nerves.push([
        smooth([
          [CX + s, ry],
          [CX + s * 8, ry + 12],
          [hx - s * 6, hy - 10 + r() * 6],
          [hx, hy],
        ]),
        0.9,
        0.62,
      ]);
    }
  }
  // Cauda equina.
  for (let i = 0; i < 7; i++) {
    const x = CX + (i - 3) * 2.2;
    nerves.push([
      `M${CX} 388Q${round(x)} 405 ${round(x + (i - 3) * 1.5)} ${round(424 + r() * 10)}`,
      0.6,
      0.45,
    ]);
  }
  // Fingers and toes.
  for (const [pts, dir] of [
    [armL, -1],
    [armR, 1],
  ] as [Pt[], number][]) {
    const [hx, hy] = pts.at(-1) as Pt;
    for (let i = 0; i < 5; i++)
      branch(hx, hy, Math.PI / 2 + dir * (0.55 - i * 0.24), 18 + r() * 9, 1, dir);
  }
  for (const [pts, dir] of [
    [legL, -1],
    [legR, 1],
  ] as [Pt[], number][]) {
    const [fx, fy] = pts.at(-1) as Pt;
    for (let i = 0; i < 4; i++)
      branch(fx, fy, Math.PI / 2 + dir * (0.9 + i * 0.22), 12 + r() * 7, 0, dir);
  }
  // Intercostal nerves, curving like ribs.
  for (let y = 230; y <= 372; y += 15) {
    for (const s of [-1, 1]) {
      const reach = 74 - (y - 230) * 0.12 + r() * 8;
      nerves.push([
        `M${CX + s * 2} ${y}Q${round(CX + s * reach * 0.7)} ${round(y - 7)} ${round(CX + s * reach)} ${round(y + 13)}`,
        0.7,
        0.26,
      ]);
    }
  }
  // Cranial nerves from the brainstem.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      branch(CX + s * 3, 156 + i * 9, Math.PI / 2 + s * (1.2 - i * 0.18), 16 + r() * 10, 1, s);
  }

  // Brain: a point cloud in two hemispheres, denser at the cortex surface, with
  // folds from a wavy density field and a few faint sulci.
  const BY = 98;
  const inBrain = (x: number, y: number): number => {
    const dx = x - CX;
    const dy = y - BY;
    if (Math.abs(dx) < 2.6 && dy < 34) return -1; // longitudinal fissure
    if (dy > 24 && Math.abs(dx) < 30 - (dy - 24) * 0.2) return -1; // brainstem notch
    const ax = Math.min(Math.abs(dx), 90);
    if (dy < 0) return (dx / 90) ** 2 + (dy / 66) ** 2;
    const low = 34 + 20 * Math.sin((Math.PI * ax) / 90) ** 1.5; // temporal lobes hang lower
    return (dx / 92) ** 2 + (dy / low) ** 2;
  };
  const brain: Dot[][] = [[], [], [], []];
  const lit: Dot[] = [];
  let count = 0;
  let tries = 0;
  while (count < 1900 && tries++ < 80000) {
    const x = CX + (r() * 2 - 1) * 94;
    const y = BY - 66 + r() * 124;
    const e = inBrain(x, y);
    if (e < 0 || e > 1) continue;
    const dx = x - CX;
    const dy = y - BY;
    const fold =
      0.5 +
      0.5 *
        Math.sin(dx * 0.2 + Math.sin(dy * 0.16) * 3.4) *
        Math.cos(dy * 0.18 + Math.sin(dx * 0.12) * 2.6);
    if (r() > 0.12 + 0.55 * fold * fold + 0.6 * e ** 4) continue;
    const rad = 0.45 + r() * 0.95;
    count++;
    if (r() < 0.12) lit.push([x, y, rad + 0.15]);
    else brain[Math.min(3, Math.floor((e + r() * 0.6) * 2.6))]?.push([x, y, rad]);
  }
  const sulci: string[] = [];
  for (let i = 0; i < 26; i++) {
    let x = CX + (r() < 0.5 ? -1 : 1) * (12 + r() * 74);
    let y = BY + (r() * 2 - 1) * 54;
    if (inBrain(x, y) > 0.8 || inBrain(x, y) < 0) continue;
    let a = r() * Math.PI * 2;
    const pts: Pt[] = [[x, y]];
    for (let k = 0; k < 6; k++) {
      a += (r() - 0.5) * 1.6;
      const nx = x + Math.cos(a) * 7;
      const ny = y + Math.sin(a) * 7;
      const e = inBrain(nx, ny);
      if (e < 0 || e > 0.92) break;
      x = nx;
      y = ny;
      pts.push([x, y]);
    }
    if (pts.length > 2) sulci.push(smooth(pts));
  }

  return { cx: CX, cord, armL, armR, legL, legR, nerves, dust, brain, lit, sulci };
}
