// Draws the orbital rings (rings.ts) with three.js: beaded light along each
// ring, a node where it crosses the body, a pulse that runs the ring only on a
// real signal, dashed faint rings for planned systems and hollow orbs for
// planned parts. Bundled into body3d.js by esbuild.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  type Texture,
} from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { V3 } from "./nerves.js";
import {
  beads,
  type Ellipse,
  ellipsePoint,
  orbPlaces,
  RING_RGB,
  type RingDef,
  ringEllipse,
} from "./rings.js";

export interface RingSpec {
  def: RingDef;
  /** Where the ring crosses the figure (already posed). */
  node: V3;
}
export interface OrbSpec {
  id: string;
  label: string;
}
export type RingHit = { kind: "ring" | "orb"; id: string };

export interface RingLayer {
  group: Group;
  /** A pulse along each ring for one real signal; `rate` is that system's signals per minute. */
  pulse(ids: string[], rate: number): void;
  /** Advances pulses; true while something is still moving. */
  update(now: number): boolean;
  pick(
    project: (p: V3) => { x: number; y: number } | undefined,
    x: number,
    y: number,
  ): RingHit | undefined;
  /** Positions for labels and picking. */
  nodeOf(id: string): V3 | undefined;
  orbOf(id: string): V3 | undefined;
  /** Wide lines need the drawing-buffer size. */
  setSize(width: number, height: number): void;
  dispose(): void;
}

const TRAIL = 18;
const MAX_PULSES = 40;
/** One trip round a ring takes this long. */
const TRIP_MS = 2600;

function ringTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(32, 32, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,1)";
    ctx.beginPath();
    ctx.arc(32, 32, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  return new CanvasTexture(c);
}

export function createRingLayer(opts: {
  rings: RingSpec[];
  orbs: OrbSpec[];
  centre: V3;
  glow: Texture;
  pixelRatio: number;
  reducedMotion: () => boolean;
}): RingLayer {
  const group = new Group();
  const dpr = opts.pixelRatio;
  interface Ring {
    spec: RingSpec;
    e: Ellipse;
    angles: number[];
    /** Offsets of this ring's beads in the front and back bead buffers. */
    front: [number, number];
    back: [number, number];
    level: number;
    flashUntil: number;
  }
  const rings: Ring[] = [];
  const frontPos: number[] = [];
  const backPos: number[] = [];
  const zMid = opts.centre[2];
  for (const spec of opts.rings) {
    const e = ringEllipse(spec.def.id, spec.node, opts.centre);
    const angles = beads(e, !!spec.def.planned);
    const f0 = frontPos.length / 3;
    const b0 = backPos.length / 3;
    for (const t of angles) {
      const p = ellipsePoint(e, t);
      // Beads behind the body are the far side of the orbit: smaller and dimmer (depth of field).
      (p[2] >= zMid ? frontPos : backPos).push(...p);
    }
    rings.push({
      spec,
      e,
      angles,
      front: [f0, frontPos.length / 3],
      back: [b0, backPos.length / 3],
      level: 0,
      flashUntil: 0,
    });
  }
  function beadPoints(pos: number[], size: number): Points {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(pos.length), 3));
    const p = new Points(
      g,
      new PointsMaterial({
        size: size * dpr,
        sizeAttenuation: false,
        map: opts.glow,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: AdditiveBlending,
      }),
    );
    p.frustumCulled = false;
    group.add(p);
    return p;
  }
  const front = beadPoints(frontPos, 5.2);
  const back = beadPoints(backPos, 3);

  // A faint continuous thread under the beads of live rings.
  const linePos: number[] = [];
  const lineCol: number[] = [];
  const SEG = 160;
  for (const r of rings) {
    if (r.spec.def.planned) continue;
    const c = RING_RGB[r.spec.def.color];
    for (let i = 0; i < SEG; i++) {
      const a = ellipsePoint(r.e, (i / SEG) * Math.PI * 2);
      const b = ellipsePoint(r.e, ((i + 1) / SEG) * Math.PI * 2);
      linePos.push(...a, ...b);
      const k = (a[2] >= zMid ? 0.42 : 0.12) as number;
      lineCol.push(c[0] * k, c[1] * k, c[2] * k, c[0] * k, c[1] * k, c[2] * k);
    }
  }
  const lineGeo = new LineSegmentsGeometry();
  lineGeo.setPositions(linePos);
  lineGeo.setColors(lineCol);
  const lineMat = new LineMaterial({
    vertexColors: true,
    linewidth: 1.6 * dpr,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const lines = new LineSegments2(lineGeo, lineMat);
  lines.frustumCulled = false;
  group.add(lines);

  // Nodes: where each ring crosses the body (the organ).
  const nodePos = rings.flatMap((r) => r.spec.node);
  const nodeCol = rings.flatMap((r) => {
    const k = r.spec.def.planned ? 0.35 : 1;
    return RING_RGB[r.spec.def.color].map((v) => v * k);
  });
  const nodeGeo = new BufferGeometry();
  nodeGeo.setAttribute("position", new BufferAttribute(new Float32Array(nodePos), 3));
  nodeGeo.setAttribute("color", new BufferAttribute(new Float32Array(nodeCol), 3));
  const nodes = new Points(
    nodeGeo,
    new PointsMaterial({
      size: 16 * dpr,
      sizeAttenuation: false,
      map: opts.glow,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    }),
  );
  nodes.frustumCulled = false;
  group.add(nodes);

  // Hollow orbs: planned parts, floating near the body. They never pulse.
  const orbTex = ringTexture();
  const orbAt = orbPlaces(
    opts.orbs.map((o) => o.id),
    opts.centre,
  );
  const orbSprites: Sprite[] = [];
  for (const o of opts.orbs) {
    const s = new Sprite(
      new SpriteMaterial({
        map: orbTex,
        color: new Color(0.55, 0.5, 1),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        depthTest: false,
        blending: AdditiveBlending,
      }),
    );
    s.position.set(...(orbAt.get(o.id) as V3));
    s.scale.setScalar(0.05);
    orbSprites.push(s);
    group.add(s);
  }

  /** Bead brightness: planned rings faint, live rings brighter with their real rate. */
  function paint(now: number): void {
    for (const [buf, side] of [
      [front, "front"],
      [back, "back"],
    ] as const) {
      const col = buf.geometry.getAttribute("color") as BufferAttribute;
      for (const r of rings) {
        const [a, b] = r[side];
        const c = RING_RGB[r.spec.def.color];
        const flash = now < r.flashUntil ? 0.6 : 0;
        const k =
          (r.spec.def.planned ? 0.38 : 1.25 + 0.6 * r.level + flash) * (side === "back" ? 0.4 : 1);
        for (let i = a; i < b; i++) col.setXYZ(i, c[0] * k, c[1] * k, c[2] * k);
      }
      col.needsUpdate = true;
    }
  }
  paint(0);

  // Pulses: a bright bead and its trail running once round the ring from the node.
  interface Live {
    ring: Ring;
    start: number;
    dir: 1 | -1;
  }
  let live: Live[] = [];
  const pulseGeo = new BufferGeometry();
  pulseGeo.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(MAX_PULSES * TRAIL * 3), 3),
  );
  pulseGeo.setAttribute("color", new BufferAttribute(new Float32Array(MAX_PULSES * TRAIL * 3), 3));
  pulseGeo.setDrawRange(0, 0);
  const pulses = new Points(
    pulseGeo,
    new PointsMaterial({
      size: 15 * dpr,
      sizeAttenuation: false,
      map: opts.glow,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    }),
  );
  pulses.frustumCulled = false;
  group.add(pulses);
  let flashing = 0;

  const byId = new Map(rings.map((r) => [r.spec.def.id, r]));
  return {
    group,
    pulse(ids, rate) {
      const now = performance.now();
      for (const id of ids) {
        const r = byId.get(id);
        if (!r || r.spec.def.planned) continue;
        r.level = Math.min(1, rate / 12);
        if (opts.reducedMotion()) {
          // Reduced motion: the ring brightens briefly instead of a moving pulse.
          r.flashUntil = now + 900;
          flashing = Math.max(flashing, r.flashUntil);
          continue;
        }
        if (live.length >= MAX_PULSES) live.shift();
        live.push({ ring: r, start: now, dir: live.length % 2 === 0 ? 1 : -1 });
      }
      paint(now);
    },
    update(now) {
      const pos = pulseGeo.getAttribute("position") as BufferAttribute;
      const col = pulseGeo.getAttribute("color") as BufferAttribute;
      let n = 0;
      live = live.filter((l) => {
        const u = (now - l.start) / TRIP_MS;
        if (u > 1) return false;
        const c = RING_RGB[l.ring.spec.def.color];
        for (let k = 0; k < TRAIL; k++) {
          const t = l.dir * (u - k * 0.009) * Math.PI * 2;
          if (u - k * 0.009 < 0) break;
          const p = ellipsePoint(l.ring.e, t);
          const g =
            (1 - k / TRAIL) ** 1.5 * Math.min(1, (1 - u) / 0.15) * (p[2] >= zMid ? 1.6 : 1.15);
          pos.setXYZ(n, p[0], p[1], p[2]);
          // A white-hot head that cools to the ring's colour along the trail.
          const w = k < 2 ? 0.7 : 0.15;
          col.setXYZ(n, (c[0] + w) * g, (c[1] + w) * g, (c[2] + w) * g);
          n++;
        }
        return true;
      });
      pos.needsUpdate = true;
      col.needsUpdate = true;
      pulseGeo.setDrawRange(0, n);
      if (flashing && now >= flashing) {
        flashing = 0;
        paint(now);
      }
      return live.length > 0 || flashing > 0;
    },
    pick(project, x, y) {
      const found: { best?: RingHit & { d: number } } = {};
      const consider = (hit: RingHit, p: V3, limit: number) => {
        const s = project(p);
        if (!s) return;
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < limit && (!found.best || d < found.best.d)) found.best = { ...hit, d };
      };
      // Nodes and orbs first (bigger targets), then any point along a ring.
      for (const r of rings) consider({ kind: "ring", id: r.spec.def.id }, r.spec.node, 14);
      for (const o of opts.orbs) consider({ kind: "orb", id: o.id }, orbAt.get(o.id) as V3, 16);
      if (!found.best)
        for (const r of rings)
          for (let i = 0; i < 96; i++)
            consider(
              { kind: "ring", id: r.spec.def.id },
              ellipsePoint(r.e, (i / 96) * Math.PI * 2),
              7,
            );
      const b = found.best;
      return b ? { kind: b.kind, id: b.id } : undefined;
    },
    nodeOf: (id) => byId.get(id)?.spec.node,
    orbOf: (id) => orbAt.get(id),
    setSize(width, height) {
      lineMat.resolution.set(width, height);
    },
    dispose() {
      for (const o of [front, back, nodes, pulses]) o.geometry.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      orbTex.dispose();
    },
  };
}
