// The figure: a faceless upper body woven from light filaments, built from the
// real BodyParts3D skin and bones (CC BY 4.0). Pure geometry, no three.js, so
// it is testable; body3d.ts renders the result. Coordinates are the model's:
// metres, y up from the feet, +x the body's left, +z the front.
import type { V3 } from "./nerves.js";

export type Side = "L" | "R";
export interface ArmRig {
  shoulder: V3;
  elbow: V3;
  wrist: V3;
  /** Fingertips (approximate: the knuckle line pushed past the third metacarpal). */
  tip: V3;
}
export interface Rig {
  arm: Record<Side, ArmRig>;
  /** Top of the thoracic spine (C7) and the lowest lumbar vertebra (L5). */
  neck: V3;
  lumbar: V3;
}
export interface Pose {
  /** Upper arm away from the body (radians). */
  abduct: number;
  /** Elbow bend (radians): forearms come forward and the palms turn up. */
  flex: number;
  /** Forearms swung outwards about the vertical (radians). */
  swing: number;
}
/** Elbows bent and forearms out, palms up: the open, offering pose. */
export const OPEN_POSE: Pose = { abduct: rad(10), flex: rad(48), swing: rad(55) };

export type Region = "torso" | "head" | "arm" | "hand" | "drop";

function rad(d: number): number {
  return (d * Math.PI) / 180;
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
function smooth(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
/** Distance from p to segment ab, and where along it (0..1) the nearest point is. */
export function segment(p: V3, a: V3, b: V3): { d: number; t: number } {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
  return { d: len(sub(p, add(a, mul(ab, t)))), t };
}

/** Mean of the vertices near the top and the bottom of a bone (its joint ends). */
export function ends(positions: ArrayLike<number>, band = 0.025): { top: V3; bottom: V3 } {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    const y = positions[i] as number;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const top: V3 = [0, 0, 0];
  const bottom: V3 = [0, 0, 0];
  let nt = 0;
  let nb = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1] as number;
    const v: V3 = [positions[i] as number, y, positions[i + 2] as number];
    if (y >= hi - band) {
      for (let k = 0; k < 3; k++) top[k] = (top[k] as number) + (v[k] as number);
      nt++;
    }
    if (y <= lo + band) {
      for (let k = 0; k < 3; k++) bottom[k] = (bottom[k] as number) + (v[k] as number);
      nb++;
    }
  }
  return { top: mul(top, 1 / (nt || 1)), bottom: mul(bottom, 1 / (nb || 1)) };
}

/** FMA ids of the bones the rig is measured from. */
export const RIG_BONES = {
  humerus: { L: "FMA23131", R: "FMA23130" },
  radius: { L: "FMA23465", R: "FMA23464" },
  metacarpal: { L: "FMA24469", R: "FMA24468" },
  neck: "FMA12525",
  lumbar: "FMA13076",
} as const;

/** Measures the rig from bone vertices; undefined if a bone is missing. */
export function rigFrom(verts: (id: string) => ArrayLike<number> | undefined): Rig | undefined {
  const centre = (id: string): V3 | undefined => {
    const v = verts(id);
    if (!v || v.length < 3) return undefined;
    const e = ends(v, 1);
    return lerp(e.top, e.bottom, 0.5);
  };
  const arm = {} as Record<Side, ArmRig>;
  for (const side of ["L", "R"] as Side[]) {
    const h = verts(RIG_BONES.humerus[side]);
    const r = verts(RIG_BONES.radius[side]);
    const m = verts(RIG_BONES.metacarpal[side]);
    if (!h || !r || !m) return undefined;
    const he = ends(h);
    const re = ends(r);
    const me = ends(m);
    const wrist = re.bottom;
    arm[side] = {
      shoulder: he.top,
      elbow: lerp(he.bottom, re.top, 0.5),
      wrist,
      // The fingers are about as long again as the metacarpal from the wrist.
      tip: add(wrist, mul(sub(me.bottom, wrist), 2.3)),
    };
  }
  const neck = centre(RIG_BONES.neck);
  const lumbar = centre(RIG_BONES.lumbar);
  if (!neck || !lumbar) return undefined;
  return { arm, neck, lumbar };
}

/** Rotation of v about the x, y or z axis through `at`. */
function rot(v: V3, at: V3, axis: 0 | 1 | 2, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [x, y, z] = sub(v, at);
  const r: V3 =
    axis === 0
      ? [x, y * c - z * s, y * s + z * c]
      : axis === 1
        ? [x * c + z * s, y, -x * s + z * c]
        : [x * c - y * s, x * s + y * c, z];
  return add(r, at);
}
const rotDir = (v: V3, axis: 0 | 1 | 2, a: number): V3 => rot(v, [0, 0, 0], axis, a);

export interface Poser {
  /** Which part of the figure a point (in the model's rest pose) belongs to. */
  region(p: V3): { region: Region; side: Side; shoulder: number; elbow: number };
  /** Moves a rest-pose point into the figure's pose. */
  point(p: V3): V3;
  /** Moves a rest-pose surface normal (at p) into the figure's pose. */
  normal(p: V3, n: V3): V3;
  /** Height of the waist cut (rest pose): torso fades out below this. */
  waist: number;
  rig: Rig;
}

export function makePoser(rig: Rig, pose: Pose = OPEN_POSE): Poser {
  const waist = rig.lumbar[1] + 0.06;
  const headFrom = rig.neck[1] + 0.07;
  function region(p: V3) {
    const side: Side = p[0] >= 0 ? "L" : "R";
    const a = rig.arm[side];
    const ua = segment(p, a.shoulder, a.elbow);
    const fa = segment(p, a.elbow, a.wrist);
    const hd = segment(p, a.wrist, a.tip);
    // Lateral of the shoulder joint's inner edge, or clearly on the forearm or hand.
    const lateral = Math.abs(p[0]) > Math.abs(a.shoulder[0]) - 0.035;
    const onUpper = ua.d < 0.062 && lateral && ua.t > 0.05;
    const onFore = fa.d < 0.048 && Math.abs(p[0]) > Math.abs(a.elbow[0]) - 0.03;
    const onHand = hd.d < 0.05;
    if (onHand || onFore || onUpper) {
      const up = norm(sub(a.shoulder, a.elbow));
      // Blend the elbow over ±2.5 cm and the shoulder over its top fifth, so skin stays joined.
      const elbow =
        onHand || (onFore && fa.t > 0.15) ? 1 : smooth(0.025, -0.025, dot(sub(p, a.elbow), up));
      const shoulder = onUpper && !onFore && !onHand ? smooth(0.05, 0.3, ua.t) : 1;
      return { region: (onHand ? "hand" : "arm") as Region, side, shoulder, elbow };
    }
    if (p[1] < waist - 0.14) return { region: "drop" as Region, side, shoulder: 0, elbow: 0 };
    // Skin of the hanging arm that missed the tests above (inner forearm by the hip) would
    // stay behind when the arm moves: below the shoulders, the torso is never that wide.
    if (p[1] < a.shoulder[1] - 0.12 && Math.abs(p[0]) > Math.abs(a.elbow[0]) - 0.035)
      return { region: "drop" as Region, side, shoulder: 0, elbow: 0 };
    if (p[1] > headFrom) return { region: "head" as Region, side, shoulder: 0, elbow: 0 };
    return { region: "torso" as Region, side, shoulder: 0, elbow: 0 };
  }
  // Faceless head: an elongated smooth ellipsoid over the skull.
  const head = {
    c: [0, rig.neck[1] + 0.17, rig.neck[2] + 0.06] as V3,
    r: [0.066, 0.122, 0.088] as V3,
  };
  function faceless(p: V3): V3 {
    const k = smooth(headFrom, headFrom + 0.06, p[1]);
    if (k <= 0) return p;
    const d = sub(p, head.c);
    // Egg-shaped: narrower towards the chin, so the head reads as a calm, faceless form.
    const chin = Math.max(0, Math.min(1, -d[1] / head.r[1]));
    const rx = head.r[0] * (1 - 0.32 * chin);
    const rz = head.r[2] * (1 - 0.18 * chin);
    const e = Math.hypot(d[0] / rx, d[1] / head.r[1], d[2] / rz) || 1;
    return lerp(p, add(head.c, mul(d, 1 / e)), k);
  }
  function forearm(v: V3, side: Side, dir: boolean): V3 {
    const a = rig.arm[side];
    const sgn = side === "L" ? 1 : -1;
    // Flex about x (down → forward, palm forward → up), then swing outwards about y.
    if (dir) return rotDir(rotDir(v, 0, -pose.flex), 1, sgn * pose.swing);
    return rot(rot(v, a.elbow, 0, -pose.flex), a.elbow, 1, sgn * pose.swing);
  }
  function upper(v: V3, side: Side, dir: boolean): V3 {
    const sgn = side === "L" ? 1 : -1;
    if (dir) return rotDir(v, 2, sgn * pose.abduct);
    return rot(v, rig.arm[side].shoulder, 2, sgn * pose.abduct);
  }
  return {
    waist,
    rig,
    region,
    point(p) {
      const r = region(p);
      if (r.region === "head" || r.region === "torso" || r.region === "drop") return faceless(p);
      // Open hands read larger in the target: scale them a fifth about the wrist.
      if (r.region === "hand") {
        const w = rig.arm[r.side].wrist;
        p = add(w, mul(sub(p, w), 1.2));
      }
      const f = lerp(p, forearm(p, r.side, false), r.elbow);
      return lerp(f, upper(f, r.side, false), r.shoulder);
    },
    normal(p, n) {
      const r = region(p);
      if (r.region !== "arm" && r.region !== "hand") return n;
      let v = r.elbow > 0.5 ? forearm(n, r.side, true) : n;
      if (r.shoulder > 0.5) v = upper(v, r.side, true);
      return v;
    },
  };
}

/** A small seeded random generator (mulberry32), so the figure is the same on every load. */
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

/** Filament colours: electric blue dominant, with cyan and violet threads. */
export const FIGURE_COLORS = {
  blue: [0.04, 0.15, 1] as V3,
  azure: [0.07, 0.3, 1] as V3,
  cyan: [0.2, 0.78, 1] as V3,
  violet: [0.5, 0.2, 1] as V3,
  core: [0.75, 0.97, 1] as V3,
};

export interface FigureInput {
  /** Rest-pose skin samples and their normals (flat xyz arrays of equal length). */
  points: Float32Array;
  normals: Float32Array;
  seed?: number;
  /** Long threads walked across the surface. */
  threads?: number;
  steps?: number;
}
export interface FigureGeometry {
  /** Line segment pairs (posed): xyz per vertex. */
  positions: Float32Array;
  normals: Float32Array;
  /** Colour times brightness per vertex. */
  colors: Float32Array;
  /** Float offsets in `positions`: [0, threadEnd) threads, [threadEnd, webEnd) the fine web, then core rays. */
  threadEnd: number;
  webEnd: number;
  /** Bright beads along the threads. */
  nodes: Float32Array;
  nodeColors: Float32Array;
  /** The chest core and the crown (posed), for the glow and the beam. */
  core: V3;
  crown: V3;
  /** Kept skin samples (posed), e.g. to place things on the body. */
  surface: Float32Array;
}

/**
 * Weaves the figure: long threads that follow the limbs and run from the
 * chest core, a fine capillary web between neighbours, and rays from the core.
 */
export function buildFigure(poser: Poser, input: FigureInput): FigureGeometry {
  const random = rng(input.seed ?? 7);
  const { rig } = poser;
  // 1. Keep the upper body; classify once.
  const keep: number[] = [];
  const regions: Region[] = [];
  for (let i = 0; i < input.points.length / 3; i++) {
    const p: V3 = [
      input.points[i * 3] as number,
      input.points[i * 3 + 1] as number,
      input.points[i * 3 + 2] as number,
    ];
    const r = poser.region(p).region;
    if (r === "drop") continue;
    keep.push(i);
    regions.push(r);
  }
  const n = keep.length;
  const rest = new Float32Array(n * 3);
  const restN = new Float32Array(n * 3);
  keep.forEach((i, k) => {
    for (let c = 0; c < 3; c++) {
      rest[k * 3 + c] = input.points[i * 3 + c] as number;
      restN[k * 3 + c] = input.normals[i * 3 + c] as number;
    }
  });
  const at = (k: number): V3 => [
    rest[k * 3] as number,
    rest[k * 3 + 1] as number,
    rest[k * 3 + 2] as number,
  ];
  const nAt = (k: number): V3 => [
    restN[k * 3] as number,
    restN[k * 3 + 1] as number,
    restN[k * 3 + 2] as number,
  ];

  // Chest core: on the front of the sternum, a third of the way down the thorax.
  const coreY = rig.neck[1] - (rig.neck[1] - rig.lumbar[1]) * 0.32;
  let front = -Infinity;
  for (let k = 0; k < n; k++) {
    const p = at(k);
    if (regions[k] === "torso" && Math.abs(p[0]) < 0.03 && Math.abs(p[1] - coreY) < 0.03)
      front = Math.max(front, p[2]);
  }
  const coreRest: V3 = [0, coreY, (Number.isFinite(front) ? front : rig.neck[2] + 0.12) - 0.012];
  let top = -Infinity;
  for (let k = 0; k < n; k++) if (regions[k] === "head") top = Math.max(top, poser.point(at(k))[1]);

  // 2. Spatial hash for neighbour queries (rest pose: the surface is continuous there).
  const cell = 0.012;
  const key = (x: number, y: number, z: number) =>
    `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const grid = new Map<string, number[]>();
  for (let k = 0; k < n; k++) {
    const p = at(k);
    const kk = key(p[0], p[1], p[2]);
    const list = grid.get(kk);
    if (list) list.push(k);
    else grid.set(kk, [k]);
  }
  function near(k: number, r: number): number[] {
    const p = at(k);
    const out: number[] = [];
    const cx = Math.floor(p[0] / cell);
    const cy = Math.floor(p[1] / cell);
    const cz = Math.floor(p[2] / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            if (j === k) continue;
            const q = at(j);
            if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < r) out.push(j);
          }
    return out;
  }

  // 3. Brightness: brighter on the arms, shoulders and the front midline; the waist fades out.
  function gain(p: V3, r: Region): number {
    const fade = r === "torso" ? smooth(poser.waist - 0.13, poser.waist + 0.04, p[1]) : 1;
    // Hands are small and dense: a modest gain keeps the fingertips from burning white.
    let g = r === "hand" ? 0.7 : r === "arm" ? 1.15 : r === "head" ? 0.8 : 0.72;
    const shoulderLine = Math.abs(p[1] - (rig.neck[1] - 0.03)) < 0.05 && Math.abs(p[0]) < 0.2;
    if (shoulderLine) g *= 1.3;
    if (r === "torso" && Math.abs(p[0]) < 0.025) g *= 1.25;
    return g * fade;
  }
  // The direction threads prefer: along a limb, out from the core on the chest, else up the body.
  function flow(p: V3, r: Region): V3 {
    if (r === "arm" || r === "hand") {
      const a = rig.arm[p[0] >= 0 ? "L" : "R"];
      return norm(r === "hand" ? sub(a.tip, a.wrist) : sub(a.wrist, a.shoulder));
    }
    const fromCore = sub(p, coreRest);
    if (r === "torso" && len(fromCore) < 0.2) return norm(fromCore);
    return [p[0] * 0.8, 1, 0];
  }

  const segs: number[] = [];
  const segN: number[] = [];
  const cols: number[] = [];
  const nodes: number[] = [];
  const nodeCols: number[] = [];
  const posed = new Map<number, V3>();
  const posedN = new Map<number, V3>();
  const P = (k: number) => {
    let v = posed.get(k);
    if (!v) {
      v = poser.point(at(k));
      posed.set(k, v);
    }
    return v;
  };
  const PN = (k: number) => {
    let v = posedN.get(k);
    if (!v) {
      v = norm(poser.normal(at(k), nAt(k)));
      posedN.set(k, v);
    }
    return v;
  };
  /** Neighbours at rest can be far apart once posed (forearm against hip): never join those. */
  function joined(a: number, b: number): boolean {
    const p = P(a);
    const q = P(b);
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.016;
  }
  function push(a: V3, b: V3, na: V3, nb: V3, c: V3, ga: number, gb: number): void {
    segs.push(...a, ...b);
    segN.push(...na, ...nb);
    cols.push(c[0] * ga, c[1] * ga, c[2] * ga, c[0] * gb, c[1] * gb, c[2] * gb);
  }
  function pickColor(r: Region): V3 {
    const x = random();
    if (r === "hand") return x < 0.7 ? FIGURE_COLORS.violet : FIGURE_COLORS.azure;
    if (x < 0.5) return FIGURE_COLORS.blue;
    if (x < 0.78) return FIGURE_COLORS.azure;
    if (x < 0.9) return FIGURE_COLORS.cyan;
    return FIGURE_COLORS.violet;
  }

  // 4. Long threads: walk across the surface, keeping direction, leaning towards the flow.
  const threads = input.threads ?? 2600;
  const steps = input.steps ?? 34;
  for (let t = 0; t < threads && n > 0; t++) {
    let k = Math.floor(random() * n);
    // Favour the bright parts as starting points.
    if (gain(at(k), regions[k] as Region) < 0.5 * random()) continue;
    const color = pickColor(regions[k] as Region);
    let dir = flow(at(k), regions[k] as Region);
    if (random() < 0.5) dir = mul(dir, -1);
    const seen = new Set<number>([k]);
    // Lift each thread a little off the skin, varying along it, so the body has volume.
    const amp = random() * 0.007;
    const phase = random() * Math.PI * 2;
    const lift = (q: number, s: number): V3 =>
      add(P(q), mul(PN(q), amp * (0.6 + 0.4 * Math.sin(s * 0.3 + phase))));
    for (let s = 0; s < steps; s++) {
      const p = at(k);
      const r = regions[k] as Region;
      const want = norm(
        add(mul(dir, 0.7), mul(flow(p, r), dot(dir, flow(p, r)) >= 0 ? 0.3 : -0.3)),
      );
      let best = -1;
      let bestScore = 0.35;
      for (const j of near(k, 0.011)) {
        if (seen.has(j) || !joined(k, j)) continue;
        const d = sub(at(j), p);
        const l = len(d);
        if (l < 0.003) continue;
        const score = dot(mul(d, 1 / l), want) + (random() - 0.5) * 0.5;
        if (score > bestScore) {
          bestScore = score;
          best = j;
        }
      }
      if (best < 0) break;
      const gA = gain(p, r);
      const gB = gain(at(best), regions[best] as Region);
      if (gA + gB > 0.02) push(lift(k, s), lift(best, s + 1), PN(k), PN(best), color, gA, gB);
      if (random() < 0.012 && gB > 0.4) {
        nodes.push(...lift(best, s + 1));
        nodeCols.push(...mul(color, 1.2 * gB));
      }
      dir = norm(sub(at(best), p));
      seen.add(best);
      k = best;
    }
  }

  const threadEnd = segs.length;
  // 5. A fine capillary web: a few short links between near neighbours, dimmer.
  for (let k = 0; k < n; k += 5) {
    const p = at(k);
    const r = regions[k] as Region;
    const g = gain(p, r) * 0.22;
    if (g < 0.02) continue;
    const ns = near(k, 0.008);
    for (let m = 0; m < Math.min(2, ns.length); m++) {
      const j = ns[Math.floor(random() * ns.length)] as number;
      if (!joined(k, j)) continue;
      push(
        P(k),
        P(j),
        PN(k),
        PN(j),
        r === "hand" ? FIGURE_COLORS.violet : FIGURE_COLORS.blue,
        g,
        g,
      );
    }
  }

  const webEnd = segs.length;
  // 6. Rays from the chest core out over the chest and shoulders.
  const core = poser.point(coreRest);
  // Sideways normals: the rim term lights the rays fully when seen from the front.
  const out: V3 = [1, 0, 0];
  for (let ray = 0; ray < 90 && n > 0; ray++) {
    const k = Math.floor(random() * n);
    const p = at(k);
    const dist = len(sub(p, coreRest));
    if (regions[k] !== "torso" || dist < 0.05 || dist > 0.24 || p[2] < coreRest[2] - 0.09) {
      ray--;
      if (random() < 0.002) break;
      continue;
    }
    const end = P(k);
    const mid = add(lerp(core, end, 0.5), mul(PN(k), 0.012 + random() * 0.012));
    const c = random() < 0.7 ? FIGURE_COLORS.cyan : FIGURE_COLORS.azure;
    const SEG = 10;
    let prev = core;
    for (let s = 1; s <= SEG; s++) {
      const u = s / SEG;
      const q = lerp(lerp(core, mid, u), lerp(mid, end, u), u);
      push(prev, q, out, out, c, 1.7 * (1 - (u - 1 / SEG)) + 0.25, 1.7 * (1 - u) + 0.25);
      prev = q;
    }
  }

  const surface = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) surface.set(P(k), k * 3);
  return {
    positions: new Float32Array(segs),
    threadEnd,
    webEnd,
    normals: new Float32Array(segN),
    colors: new Float32Array(cols),
    nodes: new Float32Array(nodes),
    nodeColors: new Float32Array(nodeCols),
    core,
    crown: [0, Number.isFinite(top) ? top : rig.neck[1] + 0.3, core[2] - 0.08],
    surface,
  };
}
