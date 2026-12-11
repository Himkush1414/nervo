// Builds Nervo's anatomy model from BodyParts3D 4.0 (CC BY 4.0, © DBCLS).
//
//   node scripts/anatomy/build.mjs <lists-dir> <obj-dir> <out-dir>
//
// <lists-dir> holds isa_element_parts.txt and partof_element_parts.txt,
// <obj-dir> the FJ*.obj files from isa_BP3D_4.0_obj_99.zip. Writes, per level
// of detail, body-<lod>.glb (one node per part, named "<FMA id> <name>",
// extras { fma, layer, kind }), plus manifest.json and SHA256SUMS.
// The model is a release asset (anatomy-v1), never committed or packaged.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { meshopt, prune, simplifyPrimitive, weldPrimitive } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import {
  bounds,
  classifyElements,
  nameElements,
  parseElementParts,
  parseObj,
  toGltfSpace,
  vertexNormals,
} from "./lib.mjs";
import { ARTERIAL, GROUPS, LAYERS, RULES } from "./selection.mjs";

/**
 * Levels of detail: the share of triangles kept per layer, and the largest
 * allowed shape error (relative to each part's size). Thin parts (vessels,
 * nerves) keep more, so they don't break into gaps.
 */
const LODS = {
  default: {
    error: 0.004,
    ratio: { skeleton: 0.35, brain: 0.4, nerves: 1, vessels: 0.5, organs: 0.3, skin: 0.25 },
  },
  low: {
    error: 0.02,
    ratio: { skeleton: 0.12, brain: 0.15, nerves: 0.6, vessels: 0.2, organs: 0.1, skin: 0.08 },
  },
};

const [listsDir, objDir, outDir] = process.argv.slice(2);
if (!listsDir || !objDir || !outDir) {
  console.error("usage: node scripts/anatomy/build.mjs <lists-dir> <obj-dir> <out-dir>");
  process.exit(2);
}

const isa = parseElementParts(readFileSync(join(listsDir, "isa_element_parts.txt"), "utf8"));
const partof = parseElementParts(readFileSync(join(listsDir, "partof_element_parts.txt"), "utf8"));
const lookup = (id) => (isa.get(id) ?? partof.get(id))?.elements;
const names = nameElements(isa, partof);
const layerOf = classifyElements(RULES, lookup);
const arterial = new Set(ARTERIAL.flatMap((id) => [...(lookup(id) ?? [])]));

// Elements that share their most specific concept form one part.
const objFiles = new Map(
  readdirSync(objDir)
    .filter((f) => f.endsWith(".obj"))
    .map((f) => [f.slice(0, -4), join(objDir, f)]),
);
const parts = new Map();
const missing = [];
for (const [el, layer] of layerOf) {
  if (!objFiles.has(el)) {
    missing.push(el);
    continue;
  }
  const concept = names.get(el);
  let p = parts.get(concept.id);
  if (!p) {
    p = { id: concept.id, name: concept.name, layer, elements: [], arterial: 0 };
    parts.set(concept.id, p);
  }
  p.elements.push(el);
  if (arterial.has(el)) p.arterial++;
}
if (missing.length > 0) console.warn(`build: ${missing.length} selected elements have no OBJ`);

// Read and convert every part once (mm, z up → m, y up).
const raw = [];
for (const p of [...parts.values()].sort((a, b) => a.id.localeCompare(b.id))) {
  const meshes = p.elements.sort().map((el) => parseObj(readFileSync(objFiles.get(el), "utf8")));
  const count = meshes.reduce((n, m) => n + m.positions.length, 0);
  const positions = new Float32Array(count);
  const indices = new Uint32Array(meshes.reduce((n, m) => n + m.indices.length, 0));
  let vo = 0;
  let io = 0;
  for (const m of meshes) {
    positions.set(m.positions, vo);
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + vo / 3;
    vo += m.positions.length;
    io += m.indices.length;
  }
  raw.push({ ...p, positions: toGltfSpace(positions), indices });
}

// Feet on y = 0, midline at x = 0, centred front to back (skeleton bounds).
const skel = raw.filter((p) => p.layer === "skeleton");
const all = bounds(
  Float32Array.from(skel.flatMap((p) => [...bounds(p.positions).min, ...bounds(p.positions).max])),
);
const offset = [(all.min[0] + all.max[0]) / 2, all.min[1], (all.min[2] + all.max[2]) / 2];
for (const p of raw) {
  for (let i = 0; i < p.positions.length; i += 3) {
    p.positions[i] -= offset[0];
    p.positions[i + 1] -= offset[1];
    p.positions[i + 2] -= offset[2];
  }
}

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
mkdirSync(outDir, { recursive: true });
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

const manifest = {
  format: "nervo-anatomy",
  version: 1,
  source: {
    name: "BodyParts3D 4.0",
    url: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/",
    attribution:
      "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International",
    licence: "CC BY 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
  },
  units: "m",
  axes: "+Y up, +Z anterior (the body faces +Z), +X the body's left",
  layers: LAYERS,
  lods: {},
  parts: [],
};

for (const [lod, opts] of Object.entries(LODS)) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene("BodyParts3D");
  const groups = Object.fromEntries(
    LAYERS.map((l) => {
      const n = doc.createNode(l);
      scene.addChild(n);
      return [l, n];
    }),
  );
  const material = Object.fromEntries(
    LAYERS.map((l) => [l, doc.createMaterial(l).setDoubleSided(false)]),
  );
  const tris = {};
  for (const p of raw) {
    const prim = doc
      .createPrimitive()
      .setMaterial(material[p.layer])
      .setAttribute(
        "POSITION",
        doc.createAccessor().setType("VEC3").setArray(p.positions.slice()).setBuffer(buffer),
      )
      .setIndices(
        doc.createAccessor().setType("SCALAR").setArray(p.indices.slice()).setBuffer(buffer),
      );
    weldPrimitive(prim);
    const ratio = opts.ratio[p.layer];
    if (ratio < 1)
      simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error: opts.error });
    // Smooth normals on the indexed mesh (gltf-transform's normals() un-welds into flat ones).
    const normalArray = vertexNormals(
      prim.getAttribute("POSITION").getArray(),
      prim.getIndices().getArray(),
    );
    prim.setAttribute(
      "NORMAL",
      doc.createAccessor().setType("VEC3").setArray(normalArray).setBuffer(buffer),
    );
    const kind =
      p.layer === "vessels" ? (p.arterial * 2 >= p.elements.length ? "artery" : "vein") : undefined;
    const node = doc
      .createNode(`${p.id} ${p.name}`)
      .setMesh(doc.createMesh(p.name).addPrimitive(prim))
      .setExtras({ fma: p.id, layer: p.layer, ...(kind ? { kind } : {}) });
    groups[p.layer].addChild(node);
    const t = prim.getIndices().getCount() / 3;
    tris[p.layer] = (tris[p.layer] ?? 0) + t;
    if (lod === "default") {
      const b = bounds(prim.getAttribute("POSITION").getArray());
      manifest.parts.push({
        id: p.id,
        name: p.name,
        layer: p.layer,
        ...(kind ? { kind } : {}),
        elements: p.elements,
        center: b.min.map((v, k) => round((v + b.max[k]) / 2)),
        size: b.min.map((v, k) => round(b.max[k] - v)),
      });
    }
  }
  await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const file = `body-${lod}.glb`;
  writeFileSync(join(outDir, file), await io.writeBinary(doc));
  manifest.lods[lod] = {
    file,
    triangles: Math.round(Object.values(tris).reduce((a, b) => a + b, 0)),
    byLayer: tris,
  };
  console.log(`${file}: ${(statSync(join(outDir, file)).size / 1e6).toFixed(2)} MB`, tris);
}

function round(v) {
  return Math.round(v * 10000) / 10000;
}

// Groups: which parts each named region contains.
const partOfElement = new Map();
for (const p of parts.values()) for (const el of p.elements) partOfElement.set(el, p.id);
manifest.groups = GROUPS.map((id) => {
  const c = isa.get(id) ?? partof.get(id);
  if (!c) throw new Error(`selection: group ${id} is not in the lists`);
  const ids = new Set();
  for (const el of c.elements) if (partOfElement.has(el)) ids.add(partOfElement.get(el));
  return { id, name: c.name, parts: [...ids].sort() };
});

const counts = {};
for (const p of manifest.parts) counts[p.layer] = (counts[p.layer] ?? 0) + 1;
manifest.counts = counts;
writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
const sums = ["manifest.json", ...Object.values(manifest.lods).map((l) => l.file)]
  .filter((f) => existsSync(join(outDir, f)))
  .map(
    (f) =>
      `${createHash("sha256")
        .update(readFileSync(join(outDir, f)))
        .digest("hex")}  ${f}`,
  );
writeFileSync(join(outDir, "SHA256SUMS"), `${sums.join("\n")}\n`);
console.log(`parts: ${manifest.parts.length}`, counts);
