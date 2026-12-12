// A generated peripheral nerve network for the 3D body. BodyParts3D has no
// limb nerves and only a stub of the spinal cord, so Nervo draws them itself:
// every waypoint is placed relative to a real BodyParts3D bone, artery or brain
// part (by name, from the model's manifest), and the paths in between are
// smooth curves. The result is anatomically APPROXIMATE and is labelled so
// wherever it is shown. Pure data: no three.js, so it can be tested directly.

export type V3 = [number, number, number];
export type Side = "left" | "right";
export type NerveGroup =
  | "brain"
  | "cord"
  | "roots"
  | "cranial"
  | "vagus"
  | "cervical"
  | "brachial"
  | "arm"
  | "hand"
  | "thoracic"
  | "lumbar"
  | "sacral"
  | "leg"
  | "foot"
  | "autonomic";

export interface Landmark {
  name: string;
  center: V3;
  size: V3;
}

export interface Nerve {
  id: string;
  name: string;
  group: NerveGroup;
  side?: Side;
  /** Smooth path, sampled about every 4 mm. */
  points: V3[];
  /** Tube radius in metres. */
  radius: number;
  /** Waypoint keys the path runs through (used for routing pulses). */
  keys: string[];
}

export interface Twig {
  /** The nerve this branch grows from. */
  nerve: number;
  points: V3[];
  /** Branching generation: 0 grows from the nerve, 1 and 2 from a branch's end. */
  gen: number;
}

export interface NerveNet {
  nerves: Nerve[];
  /** Fine terminal branches, drawn as thin lines. */
  twigs: Twig[];
  waypoints: Map<string, V3>;
  /** Path between two Nervo organs along the nerves, and the nerves it uses. */
  route(fromOrgan: string, toOrgan: string): { points: V3[]; nerves: string[] } | undefined;
}

/** Where each Nervo organ joins the nerve network. */
export const ORGAN_KEYS: Record<string, string> = {
  cortex: "brain:cortex:left",
  "memory.catalog": "brain:hippocampus:left",
  "thalamus.mcp": "brain:thalamus",
  "sense.cc-hooks": "hand:palm:left",
  "reflex.linter": "cord:T6",
  "motor.init": "hand:palm:right",
  "motor.scaffold": "foot:sole:right",
  "core.cli": "larynx",
  // Limbs live on the forearms; the note writer on the right one, on the median nerve.
  "limb.note": "forearm:median:right",
};

export const APPROXIMATE =
  "Approximate path. BodyParts3D has no peripheral nerves, so Nervo generates this one from real bone, artery and brain landmarks in the model.";

const VERTEBRAE: [string, string][] = [
  ["C1", "atlas"],
  ["C2", "axis"],
  ["C3", "third cervical vertebra"],
  ["C4", "fourth cervical vertebra"],
  ["C5", "fifth cervical vertebra"],
  ["C6", "sixth cervical vertebra"],
  ["C7", "seventh cervical vertebra"],
  ...[
    "first",
    "second",
    "third",
    "fourth",
    "fifth",
    "sixth",
    "seventh",
    "eighth",
    "ninth",
    "tenth",
    "eleventh",
    "twelfth",
  ].map((n, i): [string, string] => [`T${i + 1}`, `${n} thoracic vertebra`]),
  ...["first", "second", "third", "fourth", "fifth"].map((n, i): [string, string] => [
    `L${i + 1}`,
    `${n} lumbar vertebra`,
  ]),
];
const ORDINAL = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
];
const FINGERS = ["thumb", "index finger", "middle finger", "ring finger", "little finger"];
const TOES = ["big toe", "second toe", "third toe", "fourth toe", "little toe"];

// ---------- small vector helpers ----------

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const dist = (a: V3, b: V3): number => len(sub(a, b));
const lerp = (a: V3, b: V3, t: number): V3 => add(a, scale(sub(b, a), t));
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Deterministic random numbers, so the network is the same on every run. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Centripetal Catmull-Rom through the points, sampled about every `step` metres. */
export function smooth(points: V3[], step = 0.004): V3[] {
  const pts = points.filter((p, i) => i === 0 || dist(p, points[i - 1] as V3) > 1e-5);
  if (pts.length < 2) return pts;
  const out: V3[] = [pts[0] as V3];
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i] as V3;
    const p2 = pts[i + 1] as V3;
    const p0 = pts[i - 1] ?? sub(scale(p1, 2), p2);
    const p3 = pts[i + 2] ?? sub(scale(p2, 2), p1);
    const n = Math.max(1, Math.ceil(dist(p1, p2) / step));
    for (let k = 1; k < n; k++) out.push(catmull(p0, p1, p2, p3, k / n));
    out.push(p2);
  }
  return out;
}

function catmull(p0: V3, p1: V3, p2: V3, p3: V3, t: number): V3 {
  const knot = (a: V3, b: V3) => Math.max(Math.sqrt(dist(a, b)), 1e-4);
  const t1 = knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const mix = (a: V3, b: V3, ta: number, tb: number) => lerp(a, b, (u - ta) / (tb - ta || 1e-6));
  const a1 = mix(p0, p1, 0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, 0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

// ---------- the network ----------

interface Def {
  id: string;
  name: string;
  group: NerveGroup;
  side?: Side;
  keys: string[];
  radius: number;
  /** Twig density: expected branches per centimetre. */
  twigs: number;
}

export function buildNerveNet(
  landmarks: Landmark[],
  groupCenters: Record<string, V3> = {},
  seed = 7,
): NerveNet {
  const lm = new Map(landmarks.map((l) => [l.name, l]));
  // Without the model's landmarks there is nothing to anchor a nerve to.
  if (lm.size === 0) return finish([], new Map(), seed);
  const W = new Map<string, V3>();
  const defs: Def[] = [];

  /** A point on a landmark: its centre plus a fraction of its size on each axis. */
  const at = (name: string, f: V3 = [0, 0, 0], d: V3 = [0, 0, 0]): V3 | undefined => {
    const l = lm.get(name);
    if (!l) return undefined;
    return add(add(l.center, [l.size[0] * f[0], l.size[1] * f[1], l.size[2] * f[2]]), d);
  };
  const put = (key: string, p: V3 | undefined): string => {
    if (p) W.set(key, p);
    return key;
  };
  const nerve = (
    id: string,
    name: string,
    group: NerveGroup,
    keys: string[],
    radius: number,
    twigs = 0,
    side?: Side,
  ) => {
    defs.push({ id, name, group, keys, radius, twigs, side });
  };

  // Brain: thalamus at the centre, cortex and hippocampus around it, brainstem below.
  const diencephalon = at("cardinal segment of brain", [0, 0, 0], [0, 0.012, 0]);
  put("brain:thalamus", diencephalon ?? groupCenters.FMA62001);
  put("brain:midbrain", at("segment of hindbrain", [0, 0.5, 0], [0, 0.016, 0.006]));
  put("brain:pons", at("segment of hindbrain", [0, 0.28, 0.2]));
  put("brainstem", at("segment of hindbrain"));
  for (const side of ["left", "right"] as Side[]) {
    const hemi = groupCenters[side === "right" ? "FMA61819" : "FMA67292"];
    put(`brain:cortex:${side}`, hemi ? add(hemi, [0, 0.03, 0.01]) : undefined);
    put(`brain:hippocampus:${side}`, at(`${side} hippocampus`));
    put(`brain:fornix:${side}`, at(`${side} hippocampus`, [0, 1.2, -0.3], [0, 0.012, 0]));
  }
  nerve(
    "brainstem",
    "Brainstem",
    "brain",
    ["cord:C1", "brainstem", "brain:pons", "brain:midbrain", "brain:thalamus"],
    0.0042,
  );
  for (const side of ["left", "right"] as Side[]) {
    nerve(
      `radiation:${side}`,
      `Thalamocortical radiation (${side})`,
      "brain",
      ["brain:thalamus", `brain:cortex:${side}`],
      0.0016,
      0,
      side,
    );
    nerve(
      `fornix:${side}`,
      `Fornix (${side})`,
      "brain",
      ["brain:thalamus", `brain:fornix:${side}`, `brain:hippocampus:${side}`],
      0.0012,
      0,
      side,
    );
  }

  // Spinal canal, from the real vertebrae (the canal sits behind each vertebral body).
  const canal = (name: string): V3 | undefined => {
    const l = lm.get(name);
    return l ? [0, l.center[1], l.center[2] - 0.1 * l.size[2]] : undefined;
  };
  const levelY = new Map<string, number>();
  const canalAt = new Map<string, V3>();
  VERTEBRAE.forEach(([lvl, name], i) => {
    const c = canal(name);
    if (!c) return;
    canalAt.set(lvl, c);
    const next = VERTEBRAE[i + 1];
    const below = next ? canal(next[1]) : at("sacrum", [0, 0.45, 0]);
    // Spinal nerves leave below their vertebra (C8 below C7); C1 leaves above the atlas.
    levelY.set(lvl, below ? (c[1] + below[1]) / 2 : c[1] - 0.012);
  });
  const cordLevels = VERTEBRAE.slice(0, 20).map(([l]) => l); // C1..L1
  for (const lvl of cordLevels) put(`cord:${lvl}`, canalAt.get(lvl));
  const l2 = canalAt.get("L2");
  put("conus", l2 ? add(l2, [0, 0.01, 0]) : undefined);
  nerve("cord", "Spinal cord", "cord", [...cordLevels.map((l) => `cord:${l}`), "conus"], 0.0045, 0);

  // Spinal nerves: C1-C8, T1-T12 from the cord; L1-L5 and S1-S5 from the cauda equina.
  const sacrum = lm.get("sacrum");
  const levels: { lvl: string; y: number; z: number }[] = [];
  for (const [lvl] of VERTEBRAE) {
    const c = canalAt.get(lvl);
    const y = levelY.get(lvl);
    if (!c || y === undefined) continue;
    if (lvl === "C7") levels.push({ lvl: "C7", y: c[1] + 0.006, z: c[2] });
    levels.push({ lvl: lvl === "C7" ? "C8" : lvl, y, z: c[2] });
  }
  if (sacrum)
    for (let s = 1; s <= 5; s++)
      levels.push({
        lvl: `S${s}`,
        y: sacrum.center[1] + sacrum.size[1] * (0.32 - s * 0.11),
        z: sacrum.center[2] + sacrum.size[2] * (0.05 - s * 0.03),
      });

  const cordFor = (lvl: string): string => {
    if (lvl === "C8") return "cord:C7";
    return cordLevels.includes(lvl) && lvl !== "L1" ? `cord:${lvl}` : "conus";
  };
  for (const side of ["left", "right"] as Side[]) {
    const sx = side === "right" ? -1 : 1;
    for (const { lvl, y, z } of levels) {
      const fromCauda = cordFor(lvl) === "conus";
      if (fromCauda) put(`cauda:${side}:${lvl}`, [sx * 0.004, y + 0.012, z]);
      put(`foramen:${side}:${lvl}`, [sx * 0.026, y, z + 0.01]);
      put(`spinal:${side}:${lvl}`, [sx * 0.04, y - 0.004, z + 0.018]);
      const keys = fromCauda
        ? [cordFor(lvl), `cauda:${side}:${lvl}`, `foramen:${side}:${lvl}`, `spinal:${side}:${lvl}`]
        : [cordFor(lvl), `foramen:${side}:${lvl}`, `spinal:${side}:${lvl}`];
      nerve(`root:${side}:${lvl}`, `${lvl} spinal nerve (${side})`, "roots", keys, 0.0011, 0, side);
    }
  }

  for (const side of ["left", "right"] as Side[]) {
    const sx = side === "right" ? -1 : 1;
    const S = (s: string) => `${side} ${s}`;
    const k = (s: string) => `${s}:${side}`;
    const N = (id: string, name: string, group: NerveGroup, keys: string[], r: number, tw = 0) =>
      nerve(`${id}:${side}`, `${name} (${side})`, group, keys, r, tw, side);

    // Cranial nerves the model lacks (the orbit's nerves are real BodyParts3D meshes).
    const temporal = lm.get(S("temporal bone"));
    put(k("trigeminal"), [sx * 0.026, 1.585, -0.012]);
    if (temporal) {
      const t = temporal.center;
      put(k("trigeminal"), [sx * 0.026, t[1] + 0.002, t[2] + 0.012]);
      put(k("v1"), [sx * 0.022, t[1] + 0.014, t[2] + 0.036]);
      put(k("v1:brow"), at("frontal bone", [sx * 0.2, -0.1, 0.5]));
      put(k("v1:forehead"), at("frontal bone", [sx * 0.18, 0.25, 0.55]));
      put(k("v2"), [sx * 0.03, t[1] - 0.004, t[2] + 0.045]);
      put(k("v2:infraorbital"), at(S("maxilla"), [sx * 0.25, 0.2, 0.45]));
      put(k("v2:lip"), at(S("maxilla"), [sx * 0.05, -0.4, 0.55]));
      put(k("v3"), [sx * 0.034, t[1] - 0.024, t[2] + 0.02]);
      put(k("v3:ramus"), at("mandible", [sx * 0.42, 0.05, -0.2]));
      put(k("v3:canal"), at("mandible", [sx * 0.36, -0.28, 0.15]));
      put(k("v3:mental"), at("mandible", [sx * 0.2, -0.3, 0.42]));
      put(k("v3:chin"), at("mandible", [sx * 0.06, -0.38, 0.48]));
      put(k("lingual"), at("mandible", [sx * 0.15, -0.05, 0.25]));
      put(k("facial:canal"), [sx * 0.03, t[1] - 0.004, t[2] - 0.004]);
      put(k("facial:stylo"), [sx * 0.044, t[1] - 0.026, t[2] - 0.004]);
      put(k("facial:parotid"), [sx * 0.05, t[1] - 0.034, t[2] + 0.018]);
      put(k("facial:temporal"), at("frontal bone", [sx * 0.42, 0.1, 0.3]));
      put(k("facial:zygomatic"), at(S("zygomatic bone"), [sx * 0.2, -0.1, 0.4]));
      put(k("facial:buccal"), at(S("maxilla"), [sx * 0.45, -0.35, 0.35]));
      put(k("facial:mandibular"), at("mandible", [sx * 0.3, -0.35, 0.3]));
      put(k("facial:cervical"), at("mandible", [sx * 0.45, -0.6, -0.1]));
      put(k("jugular"), [sx * 0.028, t[1] - 0.031, t[2] - 0.006]);
      put(k("inner-ear"), [sx * 0.04, t[1] - 0.004, t[2]]);
      put(k("hypoglossal:canal"), [sx * 0.018, t[1] - 0.03, t[2] - 0.015]);
      put(k("hypoglossal:loop"), at("hyoid bone", [sx * 0.7, 0.4, 0.1]));
      put(k("tongue"), at("mandible", [sx * 0.08, -0.05, 0.15]));
      put(k("pharynx"), at("hyoid bone", [sx * 0.3, 1.3, -0.6]));
      put(k("accessory:neck"), [sx * 0.06, 1.475, -0.05]);
      put(k("accessory:trapezius"), at(S("scapula"), [sx * -0.1, 0.45, 0.1]));
    }
    N("trigeminal", "Trigeminal nerve root", "cranial", ["brain:pons", k("trigeminal")], 0.0016);
    N(
      "v1",
      "Ophthalmic nerve, forehead branches",
      "cranial",
      [k("trigeminal"), k("v1"), k("v1:brow"), k("v1:forehead")],
      0.0008,
      1.2,
    );
    N(
      "v2",
      "Maxillary nerve and infraorbital branches",
      "cranial",
      [k("trigeminal"), k("v2"), k("v2:infraorbital"), k("v2:lip")],
      0.0009,
      2,
    );
    N(
      "v3",
      "Mandibular nerve and inferior alveolar nerve",
      "cranial",
      [k("trigeminal"), k("v3"), k("v3:ramus"), k("v3:canal"), k("v3:mental"), k("v3:chin")],
      0.0009,
      1.5,
    );
    N("lingual", "Lingual nerve", "cranial", [k("v3"), k("lingual"), k("tongue")], 0.0007, 1);
    N(
      "facial",
      "Facial nerve",
      "cranial",
      ["brain:pons", k("facial:canal"), k("facial:stylo"), k("facial:parotid")],
      0.0012,
    );
    for (const b of ["temporal", "zygomatic", "buccal", "mandibular", "cervical"])
      N(
        `facial-${b}`,
        `Facial nerve, ${b} branch`,
        "cranial",
        [k("facial:parotid"), k(`facial:${b}`)],
        0.0006,
        2,
      );
    N(
      "vestibulocochlear",
      "Vestibulocochlear nerve",
      "cranial",
      ["brain:pons", k("inner-ear")],
      0.0011,
    );
    N(
      "hypoglossal",
      "Hypoglossal nerve",
      "cranial",
      ["brainstem", k("hypoglossal:canal"), k("hypoglossal:loop"), k("tongue")],
      0.0009,
      0.6,
    );
    N(
      "glossopharyngeal",
      "Glossopharyngeal nerve",
      "cranial",
      ["brainstem", k("jugular"), k("pharynx")],
      0.0007,
      0.8,
    );
    N(
      "accessory",
      "Accessory nerve",
      "cranial",
      ["cord:C1", k("jugular"), k("accessory:neck"), k("accessory:trapezius")],
      0.0008,
      0.6,
    );

    // Vagus: down the neck beside the carotid, around the oesophagus, to the stomach.
    const cca = lm.get(S("common carotid artery"));
    const ica = lm.get(S("internal carotid artery"));
    if (ica) put(k("vagus:high"), add(ica.center, [sx * 0.008, -0.03, -0.01]));
    if (cca) put(k("vagus:neck"), add(cca.center, [sx * 0.012, 0.01, -0.01]));
    put(k("vagus:thorax"), [sx * 0.017, 1.385, -0.012]);
    put(k("vagus:hilum"), [sx * 0.022, 1.335, -0.03]);
    put(k("vagus:esoph1"), at("esophagus", [sx * 0.4, -0.12, 0.1]));
    put(k("vagus:esoph2"), at("esophagus", [sx * 0.3, -0.3, 0.2]));
    put(k("vagus:hiatus"), at("esophagus", [sx * 0.1, -0.48, 0.3]));
    put(k("vagus:stomach"), at("stomach", [sx * 0.1, 0.2, sx * 0.3]));
    put(k("vagus:celiac"), [sx * 0.012, 1.13, 0.012]);
    put(k("vagus:gut"), [sx * 0.03, 1.05, 0.05]);
    put(k("vagus:heart"), at("ascending aorta", [sx * 0.6, -0.4, 0.4]));
    N(
      "vagus",
      "Vagus nerve",
      "vagus",
      [
        "brainstem",
        k("jugular"),
        k("vagus:high"),
        k("vagus:neck"),
        k("vagus:thorax"),
        k("vagus:hilum"),
        k("vagus:esoph1"),
        k("vagus:esoph2"),
        k("vagus:hiatus"),
        k("vagus:stomach"),
      ],
      0.0015,
      1.2,
    );
    N(
      "vagus-cardiac",
      "Cardiac branches of the vagus",
      "vagus",
      [k("vagus:neck"), k("vagus:thorax"), k("vagus:heart")],
      0.0006,
      2,
    );
    N(
      "vagus-abdominal",
      "Abdominal branches of the vagus",
      "vagus",
      [k("vagus:hiatus"), k("vagus:celiac"), k("vagus:gut")],
      0.0007,
      3,
    );
    // Recurrent laryngeal: under the right subclavian artery, or the aortic arch on the left.
    const loop =
      side === "right"
        ? at("right subclavian artery", [0.1, -0.6, 0])
        : at("arch of aorta", [0.2, -0.4, 0.1]);
    put(k("recurrent:loop"), loop);
    put(k("recurrent:groove"), [sx * 0.012, 1.43, -0.012]);
    N(
      "recurrent",
      "Recurrent laryngeal nerve",
      "vagus",
      [k("vagus:thorax"), k("recurrent:loop"), k("recurrent:groove"), "larynx"],
      0.0008,
    );

    // Cervical plexus and phrenic nerve.
    if (temporal) {
      put(k("lesser-occipital"), add(temporal.center, [sx * 0.012, -0.004, -0.04]));
      put(k("great-auricular"), add(temporal.center, [sx * 0.016, -0.026, -0.002]));
    }
    put(k("cervical:front"), [sx * 0.02, 1.47, 0.03]);
    put(k("supraclavicular"), at(S("clavicle"), [0, 0.2, 0.2]));
    put(k("phrenic:neck"), [sx * 0.035, 1.455, 0.002]);
    put(k("phrenic:thorax"), [sx * 0.035, 1.39, 0.012]);
    put(k("phrenic:heart"), [sx * 0.055, 1.3, 0.025]);
    put(k("phrenic:diaphragm"), [sx * 0.07, 1.2, 0.0]);
    N(
      "lesser-occipital",
      "Lesser occipital nerve",
      "cervical",
      [`spinal:${side}:C2`, k("lesser-occipital")],
      0.0007,
      1,
    );
    N(
      "great-auricular",
      "Great auricular nerve",
      "cervical",
      [`spinal:${side}:C3`, k("great-auricular")],
      0.0007,
      1,
    );
    N(
      "transverse-cervical",
      "Transverse cervical nerve",
      "cervical",
      [`spinal:${side}:C3`, k("cervical:front")],
      0.0006,
      1.5,
    );
    N(
      "supraclavicular",
      "Supraclavicular nerves",
      "cervical",
      [`spinal:${side}:C4`, k("supraclavicular")],
      0.0007,
      1.5,
    );
    N(
      "phrenic",
      "Phrenic nerve",
      "cervical",
      [
        `spinal:${side}:C4`,
        k("phrenic:neck"),
        k("phrenic:thorax"),
        k("phrenic:heart"),
        k("phrenic:diaphragm"),
      ],
      0.0009,
      0.8,
    );

    // Brachial plexus: roots C5-T1 → trunks → cords around the axillary artery.
    const ax = lm.get(S("axillary artery"));
    put(k("trunk:upper"), [sx * 0.06, 1.445, -0.028]);
    put(k("trunk:middle"), [sx * 0.064, 1.432, -0.031]);
    put(k("trunk:lower"), [sx * 0.064, 1.418, -0.033]);
    if (ax) {
      const a = ax.center;
      put(k("cord:lateral"), add(a, [sx * 0.004, 0.008, 0.01]));
      put(k("cord:posterior"), add(a, [sx * 0.002, 0.0, -0.012]));
      put(k("cord:medial"), add(a, [-sx * 0.006, -0.008, 0.002]));
      put(k("axilla"), add(a, [sx * 0.03, -0.03, 0.004]));
    }
    N(
      "plexus-c5",
      "Brachial plexus, C5 root",
      "brachial",
      [`spinal:${side}:C5`, k("trunk:upper")],
      0.0013,
    );
    N(
      "plexus-c6",
      "Brachial plexus, C6 root",
      "brachial",
      [`spinal:${side}:C6`, k("trunk:upper")],
      0.0013,
    );
    N(
      "plexus-c7",
      "Brachial plexus, C7 root",
      "brachial",
      [`spinal:${side}:C7`, k("trunk:middle")],
      0.0013,
    );
    N(
      "plexus-c8",
      "Brachial plexus, C8 root",
      "brachial",
      [`spinal:${side}:C8`, k("trunk:lower")],
      0.0013,
    );
    N(
      "plexus-t1",
      "Brachial plexus, T1 root",
      "brachial",
      [`spinal:${side}:T1`, k("trunk:lower")],
      0.0013,
    );
    N(
      "plexus-lateral",
      "Brachial plexus, lateral cord",
      "brachial",
      [k("trunk:upper"), k("cord:lateral")],
      0.0016,
    );
    N(
      "plexus-lateral-2",
      "Brachial plexus, lateral cord",
      "brachial",
      [k("trunk:middle"), k("cord:lateral")],
      0.0013,
    );
    N(
      "plexus-posterior",
      "Brachial plexus, posterior cord",
      "brachial",
      [k("trunk:middle"), k("cord:posterior")],
      0.0016,
    );
    N(
      "plexus-posterior-2",
      "Brachial plexus, posterior cord",
      "brachial",
      [k("trunk:upper"), k("cord:posterior")],
      0.0012,
    );
    N(
      "plexus-posterior-3",
      "Brachial plexus, posterior cord",
      "brachial",
      [k("trunk:lower"), k("cord:posterior")],
      0.0011,
    );
    N(
      "plexus-medial",
      "Brachial plexus, medial cord",
      "brachial",
      [k("trunk:lower"), k("cord:medial")],
      0.0016,
    );

    // Arm landmarks: brachial, radial and ulnar arteries, humerus, radius, ulna, hand bones.
    const br = lm.get(S("brachial artery"));
    const hum = lm.get(S("humerus"));
    const rad = lm.get(S("radius"));
    const ra = lm.get(S("radial artery"));
    const ua = lm.get(S("ulnar artery"));
    if (br && hum && rad && ra && ua) {
      const b = br.center;
      const h = hum.center;
      const elbowY = b[1] - br.size[1] * 0.5;
      const wristR =
        at(S("dorsal carpal branch of radial artery")) ?? add(ra.center, [sx * 0.02, -0.11, 0]);
      const wristU = at(S("dorsal carpal branch of ulnar artery")) ?? add(ua.center, [0, -0.11, 0]);
      const tunnel = add(lerp(wristR, wristU, 0.5), [0, 0.006, 0.012]);
      put(k("arm:median"), add(b, [-sx * 0.006, br.size[1] * 0.25, 0.008]));
      put(k("arm:median2"), add(b, [-sx * 0.004, -br.size[1] * 0.2, 0.01]));
      put(k("elbow:front"), [b[0] + sx * 0.022, elbowY, b[2] + 0.022]);
      put(
        k("forearm:median"),
        add(lerp([b[0] + sx * 0.022, elbowY, b[2] + 0.022], tunnel, 0.5), [0, 0, 0.004]),
      );
      put(k("wrist:tunnel"), tunnel);
      put(k("hand:palm"), at(S("third metacarpal bone"), [0, 0.2, 0.6]));
      put(k("arm:ulnar"), add(b, [-sx * 0.018, br.size[1] * 0.1, -0.006]));
      put(k("elbow:medial"), [b[0] - sx * 0.002, elbowY + 0.012, b[2] - 0.022]);
      put(k("forearm:ulnar"), add(ua.center, [-sx * 0.008, 0.02, -0.004]));
      put(k("wrist:ulnar"), add(wristU, [-sx * 0.004, 0.004, 0.008]));
      put(k("palm:ulnar"), at(S("fifth metacarpal bone"), [0, 0.15, 0.6]));
      put(k("arm:radial"), [h[0] - sx * 0.004, h[1] + 0.05, h[2] - 0.03]);
      put(k("arm:radial2"), [h[0] + sx * 0.022, h[1] - 0.05, h[2] - 0.022]);
      put(k("elbow:lateral"), [b[0] + sx * 0.042, elbowY + 0.014, b[2] - 0.002]);
      put(k("forearm:radial"), add(rad.center, [sx * 0.024, 0.03, 0.012]));
      put(k("wrist:radial"), add(wristR, [sx * 0.004, 0.004, -0.008]));
      put(k("hand:dorsum"), at(S("second metacarpal bone"), [0, 0.1, -0.6]));
      put(k("forearm:interosseous"), add(rad.center, [-sx * 0.012, 0.02, -0.022]));
      put(k("wrist:dorsal"), add(lerp(wristR, wristU, 0.5), [0, 0.006, -0.014]));
      put(k("arm:musculo"), [h[0] + sx * 0.008, h[1] + 0.03, h[2] + 0.024]);
      put(k("forearm:lateral"), add(rad.center, [sx * 0.03, 0.06, 0.022]));
      put(k("wrist:lateral"), add(wristR, [sx * 0.006, 0.01, 0.006]));
      put(k("axillary:neck"), [h[0] - sx * 0.01, h[1] + hum.size[1] * 0.32, h[2] - 0.03]);
      put(k("axillary:deltoid"), [h[0] + sx * 0.035, h[1] + hum.size[1] * 0.3, h[2] + 0.005]);
      put(k("arm:medial-cut"), add(b, [-sx * 0.022, 0.0, 0.012]));
      put(k("forearm:medial-cut"), add(ua.center, [-sx * 0.014, 0.03, 0.02]));
    }
    N(
      "median",
      "Median nerve",
      "arm",
      [
        k("cord:lateral"),
        k("axilla"),
        k("arm:median"),
        k("arm:median2"),
        k("elbow:front"),
        k("forearm:median"),
        k("wrist:tunnel"),
        k("hand:palm"),
      ],
      0.0016,
      1.2,
    );
    N(
      "median-medial-root",
      "Median nerve, medial root",
      "arm",
      [k("cord:medial"), k("axilla")],
      0.0012,
    );
    N(
      "ulnar",
      "Ulnar nerve",
      "arm",
      [
        k("cord:medial"),
        k("arm:ulnar"),
        k("elbow:medial"),
        k("forearm:ulnar"),
        k("wrist:ulnar"),
        k("palm:ulnar"),
      ],
      0.0014,
      1,
    );
    N(
      "radial",
      "Radial nerve",
      "arm",
      [
        k("cord:posterior"),
        k("arm:radial"),
        k("arm:radial2"),
        k("elbow:lateral"),
        k("forearm:radial"),
        k("wrist:radial"),
        k("hand:dorsum"),
      ],
      0.0015,
      1,
    );
    N(
      "posterior-interosseous",
      "Posterior interosseous nerve",
      "arm",
      [k("elbow:lateral"), k("forearm:interosseous"), k("wrist:dorsal")],
      0.0008,
      1.2,
    );
    N(
      "musculocutaneous",
      "Musculocutaneous and lateral cutaneous nerve of forearm",
      "arm",
      [
        k("cord:lateral"),
        k("arm:musculo"),
        k("elbow:front"),
        k("forearm:lateral"),
        k("wrist:lateral"),
      ],
      0.0011,
      1.5,
    );
    N(
      "axillary",
      "Axillary nerve",
      "arm",
      [k("cord:posterior"), k("axillary:neck"), k("axillary:deltoid")],
      0.0012,
      2,
    );
    N(
      "medial-cutaneous",
      "Medial cutaneous nerves of arm and forearm",
      "arm",
      [
        k("cord:medial"),
        k("arm:medial-cut"),
        k("elbow:front"),
        k("forearm:medial-cut"),
        k("wrist:ulnar"),
      ],
      0.0008,
      2,
    );

    // Digital nerves: two palmar and one dorsal strand along each finger's real phalanges.
    FINGERS.forEach((finger, i) => {
      const meta = `${S(`${ORDINAL[i]} metacarpal bone`)}`;
      const bones = ["proximal", "middle", "distal"]
        .map((p) => `${p} phalanx of ${S(finger)}`)
        .filter((n) => lm.has(n));
      if (!lm.has(meta) || bones.length === 0) return;
      const tipBone = lm.get(bones[bones.length - 1] as string) as Landmark;
      for (const [strand, fx, fz] of [
        ["a", 0.38, 0.5],
        ["b", -0.38, 0.5],
        ["d", 0, -0.55],
      ] as [string, number, number][]) {
        const keys: string[] = [];
        const dorsal = strand === "d";
        const source = dorsal
          ? i <= 2
            ? k("hand:dorsum")
            : k("wrist:dorsal")
          : i <= 2 || (i === 3 && strand === "a")
            ? k("hand:palm")
            : k("palm:ulnar");
        keys.push(source);
        keys.push(put(`${k(`digit:${i}:${strand}`)}:m`, at(meta, [fx * sx, -0.3, fz])));
        for (const [j, bn] of bones.entries())
          keys.push(put(`${k(`digit:${i}:${strand}`)}:${j}`, at(bn, [fx * sx, 0, fz])));
        keys.push(
          put(
            `${k(`digit:${i}:${strand}`)}:tip`,
            add(tipBone.center, [0, -tipBone.size[1] * 0.45, fz * tipBone.size[2] * 0.4]),
          ),
        );
        N(
          `digit-${i}-${strand}`,
          `${dorsal ? "Dorsal" : "Palmar"} digital nerve of the ${finger}`,
          "hand",
          keys,
          0.0005,
          0.6,
        );
      }
    });

    // Intercostal nerves T1-T11 and the subcostal nerve T12, following each real rib.
    for (let n = 1; n <= 12; n++) {
      const rib = lm.get(S(`${ORDINAL[n - 1]} rib`));
      if (!rib) continue;
      const [cx, cy, cz] = rib.center;
      const [wx, wy, wz] = rib.size;
      const outer = Math.abs(cx) + wx / 2;
      const keys = [`spinal:${side}:T${n}`];
      const steps = [0.12, 0.3, 0.5, 0.7, 0.88];
      steps.forEach((t, j) => {
        const a = t * Math.PI;
        const x = sx * (0.03 + (outer - 0.03) * Math.sin(a));
        const y = cy + wy * 0.3 * Math.cos(a) - 0.008;
        const z = cz - (wz / 2) * Math.cos(a);
        keys.push(put(`${k(`intercostal:T${n}`)}:${j}`, [x, y, z]));
      });
      if (n >= 7) {
        const front = W.get(`${k(`intercostal:T${n}`)}:4`) as V3;
        keys.push(
          put(`${k(`intercostal:T${n}`)}:abd`, [
            sx * 0.03,
            front[1] - 0.04 - (n - 7) * 0.012,
            front[2] + 0.02,
          ]),
        );
      }
      N(
        `intercostal-t${n}`,
        n === 12 ? "Subcostal nerve" : `T${n} intercostal nerve`,
        "thoracic",
        keys,
        0.0008,
        1.2,
      );
    }

    // Lumbar plexus (L1-L4) and sacral plexus (L4-S3).
    const hip = lm.get(S("hip bone"));
    const fa = lm.get(S("femoral artery"));
    const eia = lm.get(S("external iliac artery"));
    const fem = lm.get(S("femur"));
    const pat = lm.get(S("patella"));
    const tib = lm.get(S("tibia"));
    const fib = lm.get(S("fibula"));
    const pa = lm.get(S("popliteal artery"));
    const pta = lm.get(S("posterior tibial artery"));
    const ata = lm.get(S("anterior tibial artery"));
    const talus = lm.get(S("talus"));
    const calc = lm.get(S("calcaneus"));
    if (hip && fa && eia && fem && pat && tib && fib && pa && pta && ata && talus && calc) {
      const hc = hip.center;
      const f = fem.center;
      put(k("psoas"), [sx * 0.045, 1.0, -0.015]);
      put(k("iliacus"), [sx * 0.062, 0.94, 0.002]);
      put(k("inguinal"), add(eia.center, [sx * 0.016, -eia.size[1] * 0.5, 0.02]));
      put(k("thigh:femoral"), add(fa.center, [sx * 0.014, fa.size[1] * 0.3, 0.022]));
      put(k("quad:lateral"), [f[0] + sx * 0.035, 0.66, f[2] + 0.04]);
      put(k("quad:mid"), [f[0] + sx * 0.008, 0.6, f[2] + 0.05]);
      put(k("quad:medial"), [f[0] - sx * 0.02, 0.58, f[2] + 0.04]);
      put(k("knee:above"), add(pat.center, [0, 0.05, 0.005]));
      put(k("saphenous:thigh"), add(fa.center, [-sx * 0.008, -0.05, 0.008]));
      put(k("saphenous:knee"), add(pat.center, [-sx * 0.04, 0.0, -0.025]));
      put(k("saphenous:leg"), add(tib.center, [-sx * 0.025, 0.0, 0.01]));
      put(k("saphenous:ankle"), add(talus.center, [-sx * 0.026, 0.02, 0.01]));
      put(k("saphenous:foot"), at(S("first metatarsal bone"), [-sx * 0.4, 0.1, -0.2]));
      put(k("lfc:asis"), [hc[0] + sx * 0.042, hc[1] + 0.03, hc[2] + 0.062]);
      put(k("lfc:thigh"), [f[0] + sx * 0.045, 0.76, f[2] + 0.025]);
      put(k("lfc:low"), [f[0] + sx * 0.05, 0.6, f[2] + 0.01]);
      put(k("obturator:foramen"), [hc[0] - sx * 0.025, hc[1] - 0.08, hc[2] + 0.03]);
      put(k("obturator:thigh"), [f[0] - sx * 0.05, 0.74, f[2] + 0.005]);
      put(k("obturator:low"), [f[0] - sx * 0.045, 0.6, f[2] - 0.005]);
      put(k("ilio:back"), [sx * 0.07, 1.02, -0.06]);
      put(k("ilio:side"), [sx * 0.12, 0.98, -0.01]);
      put(k("ilio:front"), [sx * 0.07, 0.91, 0.07]);
      put(k("ilio:groin"), [sx * 0.025, 0.87, 0.075]);
      put(k("sciatic:notch"), [sx * 0.07, hc[1] - 0.04, hc[2] - 0.04]);
      put(k("sciatic:gluteal"), [sx * 0.085, hc[1] - 0.09, hc[2] - 0.045]);
      put(k("sciatic:thigh"), [f[0], 0.72, f[2] - 0.042]);
      put(k("sciatic:thigh2"), [f[0] + sx * 0.004, 0.6, f[2] - 0.045]);
      const fork = add(pa.center, [0, pa.size[1] * 0.35, -0.012]);
      put(k("sciatic:fork"), fork);
      put(k("tibial:knee"), add(pa.center, [0, 0, -0.012]));
      put(k("tibial:calf"), add(pta.center, [0, 0.12, -0.008]));
      put(k("tibial:low"), add(pta.center, [-sx * 0.004, -0.03, -0.004]));
      put(k("tibial:ankle"), add(talus.center, [-sx * 0.024, 0.0, -0.018]));
      put(k("foot:sole"), add(calc.center, [-sx * 0.004, -0.012, 0.045]));
      put(k("plantar:lateral"), add(calc.center, [sx * 0.022, -0.014, 0.06]));
      const fibTop = add(fib.center, [0, fib.size[1] * 0.5 - 0.012, 0]);
      put(k("fibular:head"), add(fibTop, [sx * 0.014, 0.004, -0.006]));
      put(k("fibular:neck"), add(fibTop, [sx * 0.004, -0.024, 0.016]));
      put(k("fibular:superficial"), add(fib.center, [sx * 0.012, 0.0, 0.02]));
      put(k("fibular:low"), add(fib.center, [sx * 0.002, -0.14, 0.04]));
      put(k("foot:dorsum"), at(S("third metatarsal bone"), [0, 0.5, -0.1]));
      put(k("fibular:deep"), add(ata.center, [0, 0.06, 0.012]));
      put(k("fibular:deep2"), add(ata.center, [-sx * 0.004, -0.12, 0.012]));
      put(k("fibular:web"), at(S("first metatarsal bone"), [sx * 0.5, 0.5, 0.3]));
      put(k("sural:calf"), add(pta.center, [sx * 0.012, 0.1, -0.035]));
      put(k("sural:ankle"), add(fib.center, [0, -fib.size[1] * 0.44, -0.012]));
      put(k("sural:foot"), at(S("fifth metatarsal bone"), [sx * 0.4, 0.1, 0]));
      put(k("posterior-cutaneous:thigh"), [f[0] - sx * 0.01, 0.7, f[2] - 0.06]);
      put(k("posterior-cutaneous:knee"), add(pa.center, [0, 0.03, -0.035]));
    }
    N("lumbar-l1", "Lumbar plexus, L1 root", "lumbar", [`spinal:${side}:L1`, k("psoas")], 0.0012);
    N("lumbar-l2", "Lumbar plexus, L2 root", "lumbar", [`spinal:${side}:L2`, k("psoas")], 0.0012);
    N("lumbar-l3", "Lumbar plexus, L3 root", "lumbar", [`spinal:${side}:L3`, k("psoas")], 0.0013);
    N("lumbar-l4", "Lumbar plexus, L4 root", "lumbar", [`spinal:${side}:L4`, k("psoas")], 0.0013);
    N(
      "iliohypogastric",
      "Iliohypogastric and ilioinguinal nerves",
      "lumbar",
      [`spinal:${side}:L1`, k("ilio:back"), k("ilio:side"), k("ilio:front"), k("ilio:groin")],
      0.0008,
      1.2,
    );
    N(
      "femoral",
      "Femoral nerve",
      "leg",
      [k("psoas"), k("iliacus"), k("inguinal"), k("thigh:femoral")],
      0.0018,
      0.8,
    );
    for (const q of ["lateral", "mid", "medial"])
      N(
        `femoral-${q}`,
        "Femoral nerve, muscular branch",
        "leg",
        [k("thigh:femoral"), k(`quad:${q}`), k("knee:above")],
        0.0008,
        1.5,
      );
    N(
      "saphenous",
      "Saphenous nerve",
      "leg",
      [
        k("thigh:femoral"),
        k("saphenous:thigh"),
        k("saphenous:knee"),
        k("saphenous:leg"),
        k("saphenous:ankle"),
        k("saphenous:foot"),
      ],
      0.0009,
      1,
    );
    N(
      "lateral-femoral-cutaneous",
      "Lateral femoral cutaneous nerve",
      "leg",
      [k("psoas"), k("lfc:asis"), k("lfc:thigh"), k("lfc:low")],
      0.0008,
      1.5,
    );
    N(
      "obturator",
      "Obturator nerve",
      "leg",
      [k("psoas"), k("obturator:foramen"), k("obturator:thigh"), k("obturator:low")],
      0.0011,
      1.2,
    );
    for (const lvl of ["L4", "L5", "S1", "S2", "S3"])
      N(
        `sacral-${lvl.toLowerCase()}`,
        `Sacral plexus, ${lvl} root`,
        "sacral",
        [`spinal:${side}:${lvl}`, k("sciatic:notch")],
        0.0014,
      );
    N(
      "sciatic",
      "Sciatic nerve",
      "leg",
      [
        k("sciatic:notch"),
        k("sciatic:gluteal"),
        k("sciatic:thigh"),
        k("sciatic:thigh2"),
        k("sciatic:fork"),
      ],
      0.0028,
      0.8,
    );
    N(
      "posterior-cutaneous",
      "Posterior femoral cutaneous nerve",
      "leg",
      [k("sciatic:gluteal"), k("posterior-cutaneous:thigh"), k("posterior-cutaneous:knee")],
      0.0008,
      1.5,
    );
    N(
      "tibial",
      "Tibial nerve",
      "leg",
      [
        k("sciatic:fork"),
        k("tibial:knee"),
        k("tibial:calf"),
        k("tibial:low"),
        k("tibial:ankle"),
        k("foot:sole"),
      ],
      0.002,
      0.8,
    );
    N(
      "lateral-plantar",
      "Lateral plantar nerve",
      "foot",
      [k("foot:sole"), k("plantar:lateral")],
      0.0011,
      1,
    );
    N(
      "common-fibular",
      "Common fibular nerve",
      "leg",
      [k("sciatic:fork"), k("fibular:head"), k("fibular:neck")],
      0.0016,
    );
    N(
      "superficial-fibular",
      "Superficial fibular nerve",
      "leg",
      [k("fibular:neck"), k("fibular:superficial"), k("fibular:low"), k("foot:dorsum")],
      0.001,
      1,
    );
    N(
      "deep-fibular",
      "Deep fibular nerve",
      "leg",
      [k("fibular:neck"), k("fibular:deep"), k("fibular:deep2"), k("fibular:web")],
      0.001,
      0.8,
    );
    N(
      "sural",
      "Sural nerve",
      "leg",
      [k("tibial:knee"), k("sural:calf"), k("sural:ankle"), k("sural:foot")],
      0.0009,
      1,
    );

    // Toe nerves along each toe's real bones: plantar from the sole, dorsal from the dorsum.
    TOES.forEach((toe, i) => {
      const meta = S(`${ORDINAL[i]} metatarsal bone`);
      const bones = ["proximal", "middle", "distal"]
        .map((p) => `${p} phalanx of ${S(toe)}`)
        .filter((n) => lm.has(n));
      if (!lm.has(meta) || bones.length === 0) return;
      const tip = lm.get(bones[bones.length - 1] as string) as Landmark;
      for (const [strand, fy] of [
        ["p", -0.45],
        ["d", 0.45],
      ] as [string, number][]) {
        const id = k(`toe:${i}:${strand}`);
        const src =
          strand === "d" ? k("foot:dorsum") : i >= 3 ? k("plantar:lateral") : k("foot:sole");
        const keys = [src, put(`${id}:m`, at(meta, [0, fy, 0.25]))];
        for (const [j, bn] of bones.entries()) keys.push(put(`${id}:${j}`, at(bn, [0, fy, 0])));
        keys.push(
          put(`${id}:tip`, add(tip.center, [0, fy * tip.size[1] * 0.5, tip.size[2] * 0.45])),
        );
        N(
          `toe-${i}-${strand}`,
          `${strand === "d" ? "Dorsal" : "Plantar"} digital nerve of the ${toe}`,
          "foot",
          keys,
          0.00045,
          0.6,
        );
      }
    });

    // Sympathetic trunk: a chain beside the vertebral bodies, with rami to each nerve.
    const chain: string[] = [];
    for (const { lvl, y, z } of levels) {
      if (lvl.startsWith("S") && lvl !== "S1" && lvl !== "S2") continue;
      const key = put(k(`sympathetic:${lvl}`), [
        sx * 0.02,
        y,
        z + 0.03 + (lvl.startsWith("T") ? 0.01 : 0),
      ]);
      chain.push(key);
      if (lvl.startsWith("T") || lvl.startsWith("L"))
        N(
          `ramus-${lvl.toLowerCase()}`,
          `Communicating ramus, ${lvl}`,
          "autonomic",
          [`spinal:${side}:${lvl}`, key],
          0.0004,
        );
    }
    N("sympathetic", "Sympathetic trunk", "autonomic", chain, 0.0008, 0.4);
    put(k("splanchnic"), [sx * 0.01, 1.14, 0.0]);
    N(
      "splanchnic",
      "Greater splanchnic nerve",
      "autonomic",
      [k("sympathetic:T6"), k("sympathetic:T8"), k("splanchnic"), "celiac"],
      0.0006,
      1,
    );
  }
  put("celiac", [0, 1.125, 0.012]);
  put("larynx", groupCenters.FMA55108 ?? at("hyoid bone", [0, -1.4, 0.2]));

  // Waypoints may be defined after the nerves that use them; drop only those never found.
  const ready = defs
    .map((d) => ({ ...d, keys: d.keys.filter((k) => W.has(k)) }))
    .filter((d) => d.keys.length >= 2);
  return finish(ready, W, seed);
}

function finish(defs: Def[], W: Map<string, V3>, seed: number): NerveNet {
  const random = rng(seed);
  const nerves: Nerve[] = defs.map((d) => ({
    id: d.id,
    name: d.name,
    group: d.group,
    side: d.side,
    radius: d.radius,
    keys: d.keys,
    points: smooth(d.keys.map((k) => W.get(k) as V3)),
  }));

  // Fine branching: twigs along each nerve, splitting again near their ends.
  // DENSITY sets how often a branch leaves a nerve (per metre, times the nerve's twig weight).
  const DENSITY = 190;
  const twigs: Twig[] = [];
  const grow = (from: V3, dir: V3, length: number, depth: number, owner: number, gen = 0) => {
    const pts: V3[] = [from];
    let p = from;
    let d = dir;
    const segs = 4;
    for (let i = 0; i < segs; i++) {
      const jitter: V3 = [random() - 0.5, random() - 0.5, random() - 0.5];
      d = norm(add(d, scale(jitter, 0.7)));
      p = add(p, scale(d, length / segs));
      pts.push(p);
    }
    twigs.push({ nerve: owner, points: smooth(pts, 0.003), gen });
    if (depth > 0) {
      const n = random() < 0.65 ? 2 : 1;
      for (let i = 0; i < n; i++)
        grow(p, d, length * (0.45 + random() * 0.25), depth - 1, owner, gen + 1);
    }
  };
  const perpendicular = (t: V3): V3 => {
    const r: V3 = [random() - 0.5, random() - 0.5, random() - 0.5];
    return norm(cross(t, cross(r, t)));
  };
  defs.forEach((d, i) => {
    const pts = nerves[i]?.points ?? [];
    if (d.twigs > 0) {
      let since = 0;
      for (let j = 1; j < pts.length - 1; j++) {
        since += dist(pts[j] as V3, pts[j - 1] as V3);
        if (since < 0.004) continue;
        if (random() > d.twigs * since * DENSITY) continue;
        since = 0;
        const t = norm(sub(pts[j + 1] as V3, pts[j - 1] as V3));
        const dir = norm(add(scale(t, 0.55 + random() * 0.4), perpendicular(t)));
        grow(pts[j] as V3, dir, 0.006 + random() * 0.02, random() < 0.4 ? 2 : 1, i);
      }
    }
    // Terminal brushes at fingertips, toes and the ends of facial and cutaneous branches.
    if (d.group === "hand" || d.group === "foot" || d.twigs >= 1.5) {
      const end = pts[pts.length - 1];
      const before = pts[Math.max(0, pts.length - 4)];
      if (end && before) {
        const t = norm(sub(end, before));
        const n = d.group === "hand" || d.group === "foot" ? 5 : 3;
        for (let b = 0; b < n; b++)
          grow(end, norm(add(t, scale(perpendicular(t), 0.9))), 0.003 + random() * 0.006, 1, i);
      }
    }
  });

  // Routing: shortest path between waypoints over the nerve graph.
  const graph = new Map<string, Map<string, { w: number; nerve: number }>>();
  defs.forEach((d, i) => {
    for (let j = 1; j < d.keys.length; j++) {
      const a = d.keys[j - 1] as string;
      const b = d.keys[j] as string;
      // Signals travel the main trunks; thin cutaneous branches cost more.
      const w = dist(W.get(a) as V3, W.get(b) as V3) * (d.radius >= 0.0011 ? 1 : 8);
      for (const [x, y] of [
        [a, b],
        [b, a],
      ] as [string, string][]) {
        const m = graph.get(x) ?? new Map();
        if (!m.has(y) || (m.get(y)?.w ?? 0) > w) m.set(y, { w, nerve: i });
        graph.set(x, m);
      }
    }
  });
  const path = (from: string, to: string): string[] | undefined => {
    if (!graph.has(from) || !graph.has(to)) return undefined;
    const best = new Map<string, number>([[from, 0]]);
    const prev = new Map<string, string>();
    const open = new Set([from]);
    while (open.size > 0) {
      let cur = "";
      let cd = Number.POSITIVE_INFINITY;
      for (const k of open) {
        const v = best.get(k) ?? Number.POSITIVE_INFINITY;
        if (v < cd) {
          cd = v;
          cur = k;
        }
      }
      open.delete(cur);
      if (cur === to) break;
      for (const [nb, { w }] of graph.get(cur) ?? []) {
        const nd = cd + w;
        if (nd < (best.get(nb) ?? Number.POSITIVE_INFINITY)) {
          best.set(nb, nd);
          prev.set(nb, cur);
          open.add(nb);
        }
      }
    }
    if (!best.has(to)) return undefined;
    const out = [to];
    while (out[0] !== from) out.unshift(prev.get(out[0] as string) as string);
    return out;
  };

  return {
    nerves,
    twigs,
    waypoints: W,
    route(fromOrgan, toOrgan) {
      const a = ORGAN_KEYS[fromOrgan];
      const b = ORGAN_KEYS[toOrgan];
      if (!a || !b) return undefined;
      const keys = path(a, b);
      if (!keys) return undefined;
      const used: string[] = [];
      for (let i = 1; i < keys.length; i++) {
        const e = graph.get(keys[i - 1] as string)?.get(keys[i] as string);
        const id = e ? nerves[e.nerve]?.id : undefined;
        if (id && used[used.length - 1] !== id) used.push(id);
      }
      return {
        points: smooth(
          keys.map((k) => W.get(k) as V3),
          0.003,
        ),
        nerves: used,
      };
    },
  };
}
