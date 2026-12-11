// The 3D anatomy view: BodyParts3D meshes (CC BY 4.0) drawn as a dark
// holographic x-ray with three.js. Bundled with three by scripts/build-viewer.mjs
// (esbuild) into dist/viewer/body3d.js; app.ts loads it with a dynamic import.
import {
  AdditiveBlending,
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  Color,
  type Material,
  type Mesh,
  MeshPhongMaterial,
  type Object3D,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";

export type Layer = "skeleton" | "nerves" | "vessels" | "brain" | "organs" | "skin";
export const LAYERS: Layer[] = ["skeleton", "nerves", "vessels", "brain", "organs", "skin"];

export interface Part {
  id: string;
  name: string;
  layer: Layer;
  kind?: "artery" | "vein";
  center: [number, number, number];
  size: [number, number, number];
}

export interface Manifest {
  source: { attribution: string; licence: string; licenceUrl: string; url: string };
  parts: Part[];
  groups: { id: string; name: string; parts: string[] }[];
}

export interface LayerLook {
  color: string;
  /** Glow facing the camera. */
  base: number;
  /** Glow at grazing angles (the x-ray rim). */
  rim: number;
  opacity: number;
  visible: boolean;
}

/** Default look per layer. Vessels stay dim so they never read as health colours. */
export const LOOK: Record<Layer, LayerLook> = {
  skeleton: { color: "#d6ebff", base: 0.05, rim: 0.85, opacity: 0.9, visible: true },
  nerves: { color: "#ffc44d", base: 0.45, rim: 0.9, opacity: 1, visible: true },
  vessels: { color: "#d0607a", base: 0.15, rim: 0.9, opacity: 0.6, visible: true },
  brain: { color: "#8fd9ff", base: 0.03, rim: 0.5, opacity: 0.6, visible: true },
  organs: { color: "#7fa6c8", base: 0.04, rim: 0.55, opacity: 0.45, visible: false },
  skin: { color: "#5fd4ff", base: 0.0, rim: 0.35, opacity: 0.35, visible: true },
};
const VEIN = "#5874c8";
const HOVER = new Color("#ffffff");
const SELECT = new Color("#5fd4ff");

export type Mode = "xray" | "points";

export interface Body3DOptions {
  host: HTMLElement;
  glbUrl: string;
  manifest: Manifest;
  reducedMotion: () => boolean;
  onHover?: (part: Part | undefined, x: number, y: number) => void;
  onPick?: (part: Part | undefined) => void;
  onProgress?: (loaded: number, total: number) => void;
  /** Called after every rendered frame (to move HTML labels with the camera). */
  onFrame?: () => void;
}

export interface Body3D {
  parts: Map<string, Part>;
  setLayer(layer: Layer, look: Partial<LayerLook>): void;
  layer(layer: Layer): LayerLook;
  setMode(mode: Mode): void;
  /** Glide to a part or group and outline it. */
  focus(ids: string[]): void;
  /** Mark parts (e.g. a Nervo organ's anchors) with a colour, or clear with undefined. */
  mark(ids: string[], color: string | undefined): void;
  reset(): void;
  orbit(dx: number, dy: number): void;
  zoom(factor: number): void;
  /** Screen position of a world point, for labels; undefined when behind the camera. */
  project(p: [number, number, number]): { x: number; y: number } | undefined;
  render(): void;
  /** Keep the scene centred in the part of the canvas left of `px` pixels on the right (an overlay). */
  setInset(px: number): void;
  fps(): number;
  /** Renders `frames` frames back to back and returns the mean frame time in ms. */
  benchmark(frames: number): Promise<number>;
  /** The canvas, for focus and keyboard handling. */
  canvas: HTMLCanvasElement;
  dispose(): void;
}

/** Fresnel x-ray shading on top of Phong, so BatchedMesh colours and batching still work. */
function xrayMaterial(look: LayerLook): MeshPhongMaterial {
  const m = new MeshPhongMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: look.opacity,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const uniforms = { uBase: { value: look.base }, uRim: { value: look.rim } };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float uBase;\nuniform float uRim;\nvoid main() {")
      .replace(
        "#include <dithering_fragment>",
        `float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
        float glow = uBase + uRim * pow(1.0 - facing, 2.2);
        gl_FragColor = vec4(diffuseColor.rgb * glow, opacity);
        #include <dithering_fragment>`,
      );
  };
  return m;
}

/** World-space float copy of a loaded mesh's geometry (the GLB is quantized per mesh). */
function flatGeometry(mesh: Mesh): BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const src = mesh.geometry;
  const pos = src.getAttribute("position");
  const nrm = src.getAttribute("normal");
  const p = new Float32Array(pos.count * 3);
  const n = new Float32Array(pos.count * 3);
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    p.set([v.x, v.y, v.z], i * 3);
    if (nrm) {
      v.fromBufferAttribute(nrm, i).transformDirection(mesh.matrixWorld);
      n.set([v.x, v.y, v.z], i * 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(p, 3));
  g.setAttribute("normal", new BufferAttribute(n, 3));
  const idx = src.getIndex();
  g.setIndex(new BufferAttribute(idx ? Uint32Array.from(idx.array) : new Uint32Array(0), 1));
  if (!nrm) g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

interface Batch {
  mesh: BatchedMesh;
  material: MeshPhongMaterial;
  ids: string[];
  base: Color[];
  geometries: BufferGeometry[];
  points?: Points;
}

export async function createBody3D(opts: Body3DOptions): Promise<Body3D> {
  const { host, manifest } = opts;
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor("#000000", 1);
  const canvas = renderer.domElement;
  canvas.className = "body3d-canvas";
  host.append(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.01, 50);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.zoomToCursor = true;
  controls.minDistance = 0.08;
  controls.maxDistance = 8;
  controls.screenSpacePanning = true;

  const parts = new Map(manifest.parts.map((p) => [p.id, p]));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(opts.glbUrl, (e) => opts.onProgress?.(e.loaded, e.total));

  // One BatchedMesh per layer: one draw call each, per-part colour and picking.
  const byLayer = new Map<Layer, { id: string; geo: BufferGeometry }[]>();
  gltf.scene.traverse((o: Object3D) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const node = m.parent && !(m.parent as Mesh).isMesh && m.name === "" ? m.parent : m;
    const fma = (node.userData.fma ?? m.userData.fma) as string | undefined;
    const part = fma ? parts.get(fma) : undefined;
    if (!part) return;
    const list = byLayer.get(part.layer) ?? [];
    list.push({ id: part.id, geo: flatGeometry(m) });
    byLayer.set(part.layer, list);
  });

  const batches = new Map<Layer, Batch>();
  const looks = structuredClone(LOOK);
  for (const layer of LAYERS) {
    const list = byLayer.get(layer);
    if (!list || list.length === 0) continue;
    const verts = list.reduce((n, x) => n + x.geo.getAttribute("position").count, 0);
    const indices = list.reduce((n, x) => n + (x.geo.getIndex()?.count ?? 0), 0);
    const material = xrayMaterial(looks[layer]);
    const mesh = new BatchedMesh(list.length, verts, indices, material);
    mesh.frustumCulled = false;
    mesh.sortObjects = false;
    const base: Color[] = [];
    for (const { id, geo } of list) {
      const g = mesh.addGeometry(geo);
      const inst = mesh.addInstance(g);
      const part = parts.get(id);
      const c = new Color(part?.kind === "vein" ? VEIN : looks[layer].color);
      mesh.setColorAt(inst, c);
      base.push(c);
    }
    mesh.visible = looks[layer].visible;
    mesh.renderOrder = layer === "skin" ? 0 : 1;
    scene.add(mesh);
    batches.set(layer, {
      mesh,
      material,
      ids: list.map((x) => x.id),
      base,
      geometries: list.map((x) => x.geo),
    });
  }

  // Home view: the whole body, slightly from the left front.
  const body = new Sphere();
  {
    const skel = batches.get("skeleton") ?? [...batches.values()][0];
    const pts: Vector3[] = [];
    for (const g of skel?.geometries ?? []) {
      const b = g.boundingBox;
      if (b) pts.push(b.min.clone(), b.max.clone());
    }
    body.setFromPoints(pts);
  }
  const home = {
    target: body.center.clone(),
    position: body.center
      .clone()
      .add(new Vector3(0.35, 0.05, 1).normalize().multiplyScalar(body.radius * 3.5)),
  };
  camera.position.copy(home.position);
  controls.target.copy(home.target);

  let mode: Mode = "xray";
  let hovered: { layer: Layer; inst: number } | undefined;
  const marks = new Map<string, Color>();
  let selected = new Set<string>();
  let frame = 0;
  let glideTo:
    | { from: [Vector3, Vector3]; to: [Vector3, Vector3]; start: number; ms: number }
    | undefined;
  const frameTimes: number[] = [];
  let last = performance.now();

  function instanceOf(id: string): { batch: Batch; inst: number } | undefined {
    for (const batch of batches.values()) {
      const inst = batch.ids.indexOf(id);
      if (inst >= 0) return { batch, inst };
    }
    return undefined;
  }

  function paint(batch: Batch, inst: number): void {
    const id = batch.ids[inst] as string;
    const isHover = hovered && batches.get(hovered.layer) === batch && hovered.inst === inst;
    const c = isHover ? HOVER : selected.has(id) ? SELECT : (marks.get(id) ?? batch.base[inst]);
    batch.mesh.setColorAt(inst, c as Color);
  }

  let inset = 0;
  function resize(): void {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    // A wider virtual frustum, shifted, so the centre sits left of the overlay.
    const used = Math.min(inset, w * 0.5);
    camera.aspect = (w + used) / h;
    if (used > 0) camera.setViewOffset(w + used, h, used, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    request();
  }

  function request(): void {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(now: number): void {
    frame = 0;
    frameTimes.push(now - last);
    if (frameTimes.length > 60) frameTimes.shift();
    last = now;
    let moving = controls.update();
    if (glideTo) {
      const t = Math.min(1, (now - glideTo.start) / glideTo.ms);
      const k = 1 - (1 - t) ** 3;
      camera.position.lerpVectors(glideTo.from[0], glideTo.to[0], k);
      controls.target.lerpVectors(glideTo.from[1], glideTo.to[1], k);
      if (t >= 1) glideTo = undefined;
      moving = true;
    }
    renderer.render(scene, camera);
    opts.onFrame?.();
    if (moving) request();
  }

  function glide(position: Vector3, target: Vector3): void {
    if (opts.reducedMotion()) {
      camera.position.copy(position);
      controls.target.copy(target);
      glideTo = undefined;
    } else {
      glideTo = {
        from: [camera.position.clone(), controls.target.clone()],
        to: [position, target],
        start: performance.now(),
        ms: 650,
      };
    }
    request();
  }

  // Picking: nearest hit among visible, pickable layers (skin is never picked).
  const ray = new Raycaster();
  const pointer = new Vector2();
  function pick(x: number, y: number): { layer: Layer; inst: number } | undefined {
    const r = canvas.getBoundingClientRect();
    pointer.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const targets = [...batches.entries()].filter(([l, b]) => l !== "skin" && b.mesh.visible);
    let best: { layer: Layer; inst: number; d: number } | undefined;
    for (const [layer, b] of targets) {
      const hit = ray.intersectObject(b.mesh, false)[0];
      if (hit && hit.batchId !== undefined && (!best || hit.distance < best.d))
        best = { layer, inst: hit.batchId, d: hit.distance };
    }
    return best;
  }

  let hoverQueued: { x: number; y: number } | undefined;
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons !== 0) return;
    const queued = hoverQueued;
    hoverQueued = { x: e.clientX, y: e.clientY };
    if (queued) return;
    requestAnimationFrame(() => {
      const at = hoverQueued;
      hoverQueued = undefined;
      if (!at) return;
      const hit = mode === "xray" ? pick(at.x, at.y) : undefined;
      const prev = hovered;
      hovered = hit;
      if (prev) {
        const b = batches.get(prev.layer);
        if (b) paint(b, prev.inst);
      }
      if (hit) {
        const b = batches.get(hit.layer);
        if (b) paint(b, hit.inst);
      }
      const part = hit ? parts.get(batches.get(hit.layer)?.ids[hit.inst] ?? "") : undefined;
      const r = canvas.getBoundingClientRect();
      opts.onHover?.(part, at.x - r.left, at.y - r.top);
      canvas.style.cursor = part ? "pointer" : "";
      request();
    });
  });
  canvas.addEventListener("pointerleave", () => {
    const prev = hovered;
    hovered = undefined;
    if (prev) {
      const b = batches.get(prev.layer);
      if (b) paint(b, prev.inst);
    }
    opts.onHover?.(undefined, 0, 0);
    request();
  });
  let down: { x: number; y: number } | undefined;
  canvas.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    down = undefined;
    const hit = pick(e.clientX, e.clientY);
    const id = hit ? batches.get(hit.layer)?.ids[hit.inst] : undefined;
    opts.onPick?.(id ? parts.get(id) : undefined);
  });
  controls.addEventListener("change", request);

  // Point-cloud mode: points sampled from the real mesh surfaces, by area.
  const POINTS: Record<Layer, number> = {
    skeleton: 120_000,
    brain: 30_000,
    nerves: 6_000,
    vessels: 40_000,
    organs: 30_000,
    skin: 50_000,
  };
  /** Additive points pile up fast; these keep dense layers from burning out to white. */
  const POINT_GAIN: Record<Layer, number> = {
    skeleton: 0.28,
    brain: 0.16,
    nerves: 0.9,
    vessels: 0.45,
    organs: 0.3,
    skin: 0.35,
  };
  function buildPoints(layer: Layer, batch: Batch): Points {
    const merged: number[] = [];
    const colors: number[] = [];
    const areas = batch.geometries.map((g) => area(g));
    const totalArea = areas.reduce((a, b) => a + b, 0) || 1;
    const tmp = new Vector3();
    batch.geometries.forEach((g, i) => {
      const n = Math.max(4, Math.round((POINTS[layer] * (areas[i] ?? 0)) / totalArea));
      const sampler = new MeshSurfaceSampler({ geometry: g } as unknown as Mesh).build();
      const c = batch.base[i] as Color;
      for (let k = 0; k < n; k++) {
        sampler.sample(tmp);
        merged.push(tmp.x, tmp.y, tmp.z);
        colors.push(c.r, c.g, c.b);
      }
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(merged), 3));
    geo.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
    const look = looks[layer];
    const mat = new PointsMaterial({
      size: layer === "nerves" ? 2 : 1.25,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: look.opacity * POINT_GAIN[layer],
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const pts = new Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  function applyMode(): void {
    for (const [layer, b] of batches) {
      const visible = looks[layer].visible;
      if (mode === "points") {
        if (!b.points) {
          b.points = buildPoints(layer, b);
          scene.add(b.points);
        }
        b.points.visible = visible;
        b.mesh.visible = false;
      } else {
        if (b.points) b.points.visible = false;
        b.mesh.visible = visible;
      }
    }
    request();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  const api: Body3D = {
    parts,
    layer: (layer) => ({ ...looks[layer] }),
    setLayer(layer, look) {
      Object.assign(looks[layer], look);
      const b = batches.get(layer);
      if (!b) return;
      const u = b.material.userData.uniforms as {
        uBase: { value: number };
        uRim: { value: number };
      };
      b.material.opacity = looks[layer].opacity;
      u.uBase.value = looks[layer].base;
      u.uRim.value = looks[layer].rim;
      if (b.points)
        (b.points.material as Material).opacity = looks[layer].opacity * POINT_GAIN[layer];
      applyMode();
    },
    setMode(m) {
      mode = m;
      applyMode();
    },
    focus(ids) {
      const prev = selected;
      selected = new Set(ids);
      for (const id of new Set([...prev, ...ids])) {
        const at = instanceOf(id);
        if (at) paint(at.batch, at.inst);
      }
      const pts: Vector3[] = [];
      for (const id of ids) {
        const p = parts.get(id);
        if (!p) continue;
        const c = new Vector3(...p.center);
        const half = new Vector3(...p.size).multiplyScalar(0.5);
        pts.push(c.clone().sub(half), c.clone().add(half));
      }
      if (pts.length === 0) return;
      const s = new Sphere().setFromPoints(pts);
      const r = Math.max(s.radius, 0.06);
      const dir = camera.position.clone().sub(controls.target).normalize();
      const dist = (r / Math.sin((camera.fov * Math.PI) / 360)) * 1.6;
      glide(s.center.clone().add(dir.multiplyScalar(dist)), s.center.clone());
    },
    mark(ids, color) {
      for (const id of ids) {
        if (color) marks.set(id, new Color(color));
        else marks.delete(id);
        const at = instanceOf(id);
        if (at) paint(at.batch, at.inst);
      }
      request();
    },
    reset() {
      const prev = selected;
      selected = new Set();
      for (const id of prev) {
        const at = instanceOf(id);
        if (at) paint(at.batch, at.inst);
      }
      glide(home.position.clone(), home.target.clone());
    },
    orbit(dx, dy) {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new Vector3(0, 1, 0), dx);
      const right = new Vector3().crossVectors(new Vector3(0, 1, 0), offset).normalize();
      const turned = offset.clone().applyAxisAngle(right, dy);
      if (Math.abs(turned.clone().normalize().y) < 0.98) offset.copy(turned);
      camera.position.copy(controls.target).add(offset);
      request();
    },
    zoom(factor) {
      const offset = camera.position.clone().sub(controls.target).multiplyScalar(factor);
      const len = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length()));
      camera.position.copy(controls.target).add(offset.setLength(len));
      request();
    },
    project(p) {
      const v = new Vector3(...p).project(camera);
      if (v.z > 1) return undefined;
      return { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight };
    },
    render: request,
    canvas,
    setInset(px) {
      inset = Math.max(0, px);
      resize();
    },
    benchmark(frames) {
      return new Promise((done) => {
        let n = 0;
        let t0 = 0;
        const step = (now: number) => {
          if (n === 0) t0 = now;
          renderer.render(scene, camera);
          renderer.getContext().finish();
          if (++n <= frames) requestAnimationFrame(step);
          else done((now - t0) / frames);
        };
        requestAnimationFrame(step);
      });
    },
    fps() {
      const avg = frameTimes.reduce((a, b) => a + b, 0) / (frameTimes.length || 1);
      return avg > 0 ? 1000 / avg : 0;
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
  return api;
}

function area(g: BufferGeometry): number {
  const pos = g.getAttribute("position");
  const idx = g.getIndex();
  if (!idx) return 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let sum = 0;
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i));
    b.fromBufferAttribute(pos, idx.getX(i + 1)).sub(a);
    c.fromBufferAttribute(pos, idx.getX(i + 2)).sub(a);
    sum += b.cross(c).length() / 2;
  }
  return sum;
}
