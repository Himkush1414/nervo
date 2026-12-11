// Pure helpers for the BodyParts3D → GLB pipeline (scripts/anatomy/build.mjs).
// No file system access here, so test/anatomy-pipeline.test.ts can cover them.

/**
 * Reads a BodyParts3D element-parts table (tab-separated: concept id, name,
 * element file id; first line is a header) into concept → { name, elements }.
 */
export function parseElementParts(text) {
  const concepts = new Map();
  for (const line of text.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const [id, name, file] = line.split("\t");
    if (!id || !name || !file) continue;
    let c = concepts.get(id);
    if (!c) {
      c = { id, name, elements: new Set() };
      concepts.set(id, c);
    }
    c.elements.add(file);
  }
  return concepts;
}

/**
 * Names each element (mesh file) after the most specific concept that
 * contains it: the one with the fewest elements. Ties go to the first table
 * given (IS-A before PART-OF), then to the lower concept id, so the result
 * is stable.
 */
export function nameElements(...tables) {
  const best = new Map();
  tables.forEach((table, rank) => {
    for (const c of table.values()) {
      for (const el of c.elements) {
        const cur = best.get(el);
        const better =
          !cur ||
          c.elements.size < cur.size ||
          (c.elements.size === cur.size && rank < cur.rank) ||
          (c.elements.size === cur.size && rank === cur.rank && fmaNum(c.id) < fmaNum(cur.id));
        if (better) best.set(el, { id: c.id, name: c.name, size: c.elements.size, rank });
      }
    }
  });
  return best;
}

const fmaNum = (id) => Number(id.replace(/^\D+/, "")) || 0;

/**
 * Sorts elements into viewer layers. `rules` is an ordered list of
 * { layer, concepts: [ids], exclude?: [ids] }; the first rule whose concepts
 * contain the element wins. Elements no rule claims are left out.
 */
export function classifyElements(rules, lookup) {
  const layerOf = new Map();
  for (const rule of rules) {
    const excluded = new Set();
    for (const id of rule.exclude ?? []) for (const el of lookup(id) ?? []) excluded.add(el);
    for (const id of rule.concepts) {
      const els = lookup(id);
      if (!els) throw new Error(`selection: concept ${id} (${rule.layer}) is not in the lists`);
      for (const el of els) if (!layerOf.has(el) && !excluded.has(el)) layerOf.set(el, rule.layer);
    }
  }
  return layerOf;
}

/**
 * Parses the vertex positions and faces of a Wavefront OBJ. Faces with more
 * than three corners are fanned into triangles; texture and normal indices
 * are ignored; negative (relative) indices are resolved.
 */
export function parseObj(text) {
  const pos = [];
  const idx = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("v ")) {
      const p = line.split(/\s+/);
      pos.push(Number(p[1]), Number(p[2]), Number(p[3]));
    } else if (line.startsWith("f ")) {
      const count = pos.length / 3;
      const corners = line
        .split(/\s+/)
        .slice(1)
        .map((t) => {
          const n = Number.parseInt(t, 10);
          return n < 0 ? count + n : n - 1;
        });
      for (let i = 1; i + 1 < corners.length; i++) idx.push(corners[0], corners[i], corners[i + 1]);
    }
  }
  const count = pos.length / 3;
  for (const i of idx)
    if (!(i >= 0 && i < count)) throw new Error(`OBJ face index ${i} out of range`);
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/**
 * BodyParts3D coordinates (mm; x to the body's left, y to the back, z up)
 * to glTF (m; +X left, +Y up, +Z forward, the body facing +Z). This is a
 * proper rotation, so triangle winding is kept.
 */
export function toGltfSpace(positions, offset = [0, 0, 0]) {
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    out[i] = positions[i] * 0.001 - offset[0];
    out[i + 1] = positions[i + 2] * 0.001 - offset[1];
    out[i + 2] = -positions[i + 1] * 0.001 - offset[2];
  }
  return out;
}

/** Axis-aligned bounds of a position array: { min: [x,y,z], max: [x,y,z] }. */
export function bounds(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min, max };
}

/** glTF node name: FMA id, then the English name. */
export function nodeName(concept) {
  return `${concept.id} ${concept.name}`;
}

/** Smooth, area-weighted vertex normals for an indexed triangle mesh. */
export function vertexNormals(positions, indices) {
  const n = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      n[i] += nx;
      n[i + 1] += ny;
      n[i + 2] += nz;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const len = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= len;
    n[i + 1] /= len;
    n[i + 2] /= len;
  }
  return n;
}
