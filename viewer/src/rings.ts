// Orbital rings around the figure: one per real Nervo system. Each ring passes
// through its organ's place on the body (the node), pulses only when that
// system sends a real signal, and planned systems are dashed rings that never
// pulse. Pure geometry and matching; body3d renders them.
import type { V3 } from "./nerves.js";

export type RingColor = "amber" | "teal" | "violet" | "blue" | "green";
export const RING_RGB: Record<RingColor, V3> = {
  amber: [1, 0.62, 0.16],
  teal: [0.15, 0.9, 0.78],
  violet: [0.62, 0.42, 1],
  blue: [0.25, 0.55, 1],
  green: [0.35, 0.95, 0.45],
};

export interface RingDef {
  id: string;
  label: string;
  color: RingColor;
  /** The organ the ring belongs to (its node and the file it opens). */
  organ?: string;
  /** Where a ring without an organ crosses the body (rest pose). */
  at?: V3;
  /** Not built yet: dashed, faint, never pulses. */
  planned?: boolean;
  /** Signal nerve or source prefixes that pulse it (besides the organ). */
  prefixes?: string[];
  /** Every signal pulses it (the event log records them all). */
  all?: boolean;
  /** What clicking it opens when it has no organ. */
  opens?: "signals" | "chat";
}

/** The systems, in the brief's order. Colours alternate so neighbours differ. */
export const RINGS: RingDef[] = [
  { id: "cortex", label: "Claude Code", color: "amber", organ: "cortex" },
  { id: "mcp", label: "MCP server", color: "teal", organ: "thalamus.mcp" },
  { id: "linter", label: "Linter", color: "violet", organ: "reflex.linter" },
  { id: "hooks", label: "Claude Code hooks", color: "blue", organ: "sense.cc-hooks" },
  {
    id: "event-log",
    label: "Event log",
    color: "teal",
    at: [0, 1.06, 0.09],
    all: true,
    opens: "signals",
  },
  {
    id: "chat",
    label: "Chat brain",
    color: "violet",
    at: [0, 1.6, 0.06],
    prefixes: ["chat.", "brain.", "hub.chat"],
    opens: "chat",
  },
  { id: "storage", label: "Storage", color: "green", at: [0, 1.15, -0.1], planned: true },
  { id: "phone", label: "Phone app", color: "amber", at: [0.3, 1.0, 0.12], planned: true },
  { id: "memory", label: "Rules and patterns", color: "green", organ: "memory.catalog" },
  { id: "note", label: "Note writer", color: "amber", organ: "limb.note" },
  { id: "init", label: "Project setup", color: "blue", organ: "motor.init" },
  { id: "scaffold", label: "Scaffolder", color: "teal", organ: "motor.scaffold" },
  { id: "cli", label: "nervo CLI", color: "violet", organ: "core.cli" },
];

/** The rings a real signal pulses. Planned rings never do. */
export function ringsFor(
  s: { organ?: string; source?: string; nerve?: string },
  defs: RingDef[] = RINGS,
): string[] {
  return defs
    .filter(
      (d) =>
        !d.planned &&
        (d.all ||
          (d.organ !== undefined && (s.organ === d.organ || s.source === d.organ)) ||
          d.prefixes?.some((p) => s.nerve?.startsWith(p) || s.source?.startsWith(p))),
    )
    .map((d) => d.id);
}

export interface Ellipse {
  center: V3;
  /** Semi-axes as vectors: point(t) = center + cos t·u + sin t·v; t = 0 is the node. */
  u: V3;
  v: V3;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A small stable hash of a string to [0, 1), so each ring keeps its tilt between loads. */
export function hash01(s: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * An ellipse around the body that passes exactly through `node` (its organ on
 * the figure). The long axis is wide and mostly level, like orbits; the second
 * axis is whatever reaches the node, kept within sane limits.
 */
export function ringEllipse(id: string, node: V3, centre: V3): Ellipse {
  // Orbit at the node's own height, centred a little behind it and slightly above or
  // below: the node sits on the front arc, and the height offset tilts the orbit.
  const up = hash01(id, 2) < 0.5 ? 1 : -1;
  const c: V3 = [
    centre[0] + (hash01(id, 1) - 0.5) * 0.06,
    node[1] - up * (0.06 + hash01(id, 3) * 0.1),
    Math.min(centre[2], node[2]) - 0.1 - hash01(id, 10) * 0.06,
  ];
  const to = sub(node, c);
  // The long axis is wide and nearly level, with a little roll.
  const yaw = (hash01(id, 4) - 0.5) * 0.5;
  const roll = (hash01(id, 5) - 0.5) * 0.55;
  let e1 = norm([Math.cos(yaw), roll, Math.sin(yaw)]);
  let along = dot(to, e1);
  let rest = sub(to, mul(e1, along));
  // The node can't lie (almost) on the long axis: turn the axis away from it.
  if (Math.hypot(...rest) < 0.02) {
    e1 = norm([e1[0], e1[1] + 0.6, e1[2]]);
    along = dot(to, e1);
    rest = sub(to, mul(e1, along));
  }
  const e2 = norm(rest);
  const y = dot(to, e2);
  let a = 0.46 + hash01(id, 6) * 0.26;
  if (Math.abs(along) > a * 0.92) a = Math.abs(along) / 0.92;
  // (along/a)² + (y/b)² = 1 at the node; flat orbits, as in the target.
  const b = Math.min(0.34, Math.max(0.08, y / Math.sqrt(1 - (along / a) ** 2)));
  // Rebuild u, v so that t = 0 is the node exactly: a phase rotation within the plane.
  const phase = Math.atan2(y / b, along / a);
  const U = mul(e1, a);
  const V = mul(e2, b);
  const cp = Math.cos(phase);
  const sp = Math.sin(phase);
  const u = add(mul(U, cp), mul(V, sp));
  const v = add(mul(U, -sp), mul(V, cp));
  // The node may sit slightly off the rebuilt ellipse when b was clamped: move the centre to it.
  const fix = sub(node, add(c, u));
  return { center: add(c, fix), u, v };
}

export function ellipsePoint(e: Ellipse, t: number): V3 {
  return add(e.center, add(mul(e.u, Math.cos(t)), mul(e.v, Math.sin(t))));
}

/** Bead angles along a ring: even dots, or dashes (groups with gaps) for planned rings. */
export function beads(e: Ellipse, planned: boolean, spacing = 0.011): number[] {
  const n = 240;
  let perimeter = 0;
  let prev = ellipsePoint(e, 0);
  for (let i = 1; i <= n; i++) {
    const p = ellipsePoint(e, (i / n) * Math.PI * 2);
    perimeter += Math.hypot(...sub(p, prev));
    prev = p;
  }
  const count = Math.max(24, Math.round(perimeter / spacing));
  const out: number[] = [];
  for (let i = 0; i < count; i++) if (!planned || i % 9 < 3) out.push((i / count) * Math.PI * 2);
  return out;
}

/** Fixed places for the hollow orbs (planned parts), spread around the upper body. */
export function orbPlaces(ids: string[], centre: V3): Map<string, V3> {
  const out = new Map<string, V3>();
  ids.forEach((id, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const a = (i / Math.max(1, ids.length)) * Math.PI;
    out.set(id, [
      side * (0.36 + 0.16 * hash01(id, 7)),
      centre[1] - 0.15 + Math.sin(a) * 0.45 + (hash01(id, 8) - 0.5) * 0.1,
      centre[2] + (hash01(id, 9) - 0.5) * 0.2,
    ]);
  });
  return out;
}
