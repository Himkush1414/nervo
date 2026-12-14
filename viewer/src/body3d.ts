// The 3D anatomy view: BodyParts3D meshes (CC BY 4.0) drawn as a dark
// holographic x-ray with three.js. Bundled with three by scripts/build-viewer.mjs
// (esbuild) into dist/viewer/body3d.js; app.ts loads it with a dynamic import.
import {
  AdditiveBlending,
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LineSegments,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  type Object3D,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  ShaderMaterial,
  Sphere,
  Sprite,
  SpriteMaterial,
  Mesh as ThreeMesh,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { rigFrom } from "./figure.js";
import { createFigureLayer, type FigureLayer } from "./figure3d.js";
import { APPROXIMATE, buildNerveNet, type Nerve, type NerveNet, type V3 } from "./nerves.js";
import { AdaptiveResolution } from "./quality.js";
import type { RingDef } from "./rings.js";
import { createRingLayer, type OrbSpec, type RingHit, type RingLayer } from "./rings3d.js";

export { type CoreGL, type CoreGLOptions, createCoreGL } from "./core3d.js";
export { APPROXIMATE, type Nerve, type NerveNet } from "./nerves.js";

export type Layer = "skeleton" | "nerves" | "vessels" | "brain" | "organs" | "skin";
export const LAYERS: Layer[] = ["skeleton", "nerves", "vessels", "brain", "organs", "skin"];

export interface Part {
  id: string;
  name: string;
  layer: Layer;
  kind?: "artery" | "vein";
  center: [number, number, number];
  size: [number, number, number];
  /** Set on nerves Nervo generates (not BodyParts3D meshes): approximate paths. */
  generated?: { group: string; side?: string; note: string };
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
  nerves: { color: "#ffb547", base: 0.3, rim: 0.9, opacity: 1, visible: true },
  vessels: { color: "#ff3d5a", base: 0.1, rim: 1, opacity: 0.7, visible: true },
  brain: { color: "#8fd9ff", base: 0.03, rim: 0.5, opacity: 0.6, visible: true },
  organs: { color: "#7fa6c8", base: 0.04, rim: 0.55, opacity: 0.45, visible: false },
  skin: { color: "#5fd4ff", base: 0.0, rim: 0.35, opacity: 0.35, visible: true },
};
const VEIN = "#3e6bff";
/** Pulse colours: towards the brain, away from it, and inside it. */
export const PULSE = { in: "#4fe3ff", out: "#a98bff", internal: "#ff7a1a" } as const;
export type PulseKind = keyof typeof PULSE;
const HOVER = new Color("#ffffff");
const SELECT = new Color("#5fd4ff");

/** figure: the filament body (default); xray: anatomy layers; points: point cloud. */
export type Mode = "xray" | "points" | "figure";

export interface PulseOptions {
  kind: PulseKind;
  /** Real signals per minute on this path; faster and brighter when busy. */
  rate: number;
}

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
  /** Points on the real surfaces of a layer, sampled by area (for the Brain Core). */
  sample(layer: Layer, count: number): V3[];
  /** The generated nerve network (approximate paths). */
  nerves: NerveNet;
  /** Send a pulse along the nerves between two Nervo organs. False when there is no route. */
  pulse(from: string, to: string, opts: PulseOptions): boolean;
  /** Colour the path between two organs (a failing link), or clear it with undefined. */
  alert(from: string, to: string, color: string | undefined): void;
  /** Frame the body between two heights (metres from the feet), turned `turn` radians from the front. */
  frame(fromY: number, toY: number, turn?: number): void;
  /** The mind core's glow in the brain: 0 idle (a faint ember) to 1 busy, from the real signal rate. */
  setMindCore(level: number): void;
  /** Bloom (the glow pass) strength; 0 turns it off. */
  setGlow(strength: number, threshold?: number): void;
  /** Light flowing along the nerves (off for reduced motion or a slow computer). */
  setFlow(on: boolean): void;
  /** Low power: pixel ratio 1 and at most 30 frames a second (the caller also turns glow and flow off). */
  setLowPower(on: boolean): void;
  /** The pixel ratio adaptive resolution is drawing at now. */
  pixelRatio(): number;
  /** Renders `frames` frames back to back and returns the mean frame time in ms. */
  benchmark(frames: number): Promise<number>;
  /**
   * The figure's orbital rings: one per system, crossing the body at `at` (rest pose).
   * Hover and click report them as parts with ids "ring:<id>" and "orb:<id>".
   */
  setRings(rings: { def: RingDef; at: V3 }[], orbs: OrbSpec[]): void;
  /** Pulse these rings for one real signal; `rate` is that system's signals per minute. */
  ringPulse(ids: string[], rate: number): void;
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

/** Light flowing along the nerves: cyan, as in DESIGN.md §3. */
const FLOW = new Color("#4fe3ff");

/**
 * The nerve tubes: the x-ray look with a white-gold core, plus bands of light that
 * travel along each nerve (aU is the distance along it in metres, aPhase its offset).
 */
function nerveMaterial(look: LayerLook, time: { value: number }, flow: { value: number }) {
  const m = xrayMaterial(look);
  const uniforms = m.userData.uniforms as Record<string, { value: unknown }>;
  Object.assign(uniforms, { uTime: time, uFlow: flow, uFlowColor: { value: FLOW } });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace(
      "void main() {",
      "attribute float aU;\nattribute float aPhase;\nvarying float vU;\nvarying float vPhase;\nvoid main() {\n  vU = aU;\n  vPhase = aPhase;",
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        "uniform float uBase;\nuniform float uRim;\nuniform float uTime;\nuniform float uFlow;\nuniform vec3 uFlowColor;\nvarying float vU;\nvarying float vPhase;\nvoid main() {",
      )
      .replace(
        "#include <dithering_fragment>",
        `float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
        float glow = uBase + uRim * pow(1.0 - facing, 2.2);
        vec3 col = mix(diffuseColor.rgb, vec3(1.0, 0.89, 0.66), pow(facing, 3.0) * 0.55);
        float head = fract(vU * 8.0 - uTime * 0.45 + vPhase);
        float flow = pow(head, 12.0) * uFlow;
        gl_FragColor = vec4(col * glow + uFlowColor * flow * 2.6, opacity);
        #include <dithering_fragment>`,
      );
  };
  return m;
}

/** Fine branches: amber fading to faint white-gold at the tips, with quicker light. */
function twigMaterial(look: LayerLook, time: { value: number }, flow: { value: number }) {
  return new ShaderMaterial({
    uniforms: {
      uTime: time,
      uFlow: flow,
      uColor: { value: new Color(look.color) },
      uOpacity: { value: look.opacity * 0.55 },
      uFlowColor: { value: FLOW },
    },
    vertexShader: `
      attribute float aT;
      attribute float aGen;
      attribute float aPhase;
      varying float vT;
      varying float vGen;
      varying float vPhase;
      void main() {
        vT = aT; vGen = aGen; vPhase = aPhase;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime, uFlow, uOpacity;
      uniform vec3 uColor, uFlowColor;
      varying float vT, vGen, vPhase;
      void main() {
        float fade = (1.0 - 0.27 * vGen) * (1.0 - 0.6 * vT);
        vec3 col = mix(uColor, vec3(1.0, 0.9, 0.72), vT * 0.5);
        float head = fract((vGen + vT) * 0.5 - uTime * 0.8 + vPhase);
        float flow = pow(head, 18.0) * uFlow;
        gl_FragColor = vec4((col * fade + uFlowColor * flow) * uOpacity, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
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
  const deviceRatio = Math.min(window.devicePixelRatio || 1, 2);
  const quality = new AdaptiveResolution({ max: deviceRatio });
  let lowPower = false;
  renderer.setPixelRatio(deviceRatio);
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
  // The brain as one target: the box around the real brain parts. In the figure look the
  // head has no pickable mesh, so a click inside this box opens the Brain panel.
  const brainParts = manifest.parts.filter((p) => p.layer === "brain");
  const brainBox =
    brainParts.length > 0
      ? (() => {
          const lo = [0, 1, 2].map((k) =>
            Math.min(...brainParts.map((p) => (p.center[k] ?? 0) - (p.size[k] ?? 0) / 2)),
          );
          const hi = [0, 1, 2].map((k) =>
            Math.max(...brainParts.map((p) => (p.center[k] ?? 0) + (p.size[k] ?? 0) / 2)),
          );
          return { lo, hi };
        })()
      : undefined;
  if (brainBox)
    parts.set("brain:core", {
      id: "brain:core",
      name: "Brain",
      layer: "brain",
      center: brainBox.lo.map((v, k) => (v + (brainBox.hi[k] ?? v)) / 2) as [
        number,
        number,
        number,
      ],
      size: brainBox.lo.map((v, k) => (brainBox.hi[k] ?? v) - v) as [number, number, number],
    });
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

  // The generated nerve network: glowing tubes for nerves, thin lines for twigs.
  const groupCenters: Record<string, V3> = {};
  for (const g of manifest.groups) {
    const ps = g.parts.map((id) => parts.get(id)).filter((p): p is Part => !!p);
    if (ps.length === 0) continue;
    groupCenters[g.id] = [0, 1, 2].map(
      (i) => ps.reduce((a, p) => a + (p.center[i] as number), 0) / ps.length,
    ) as V3;
  }
  const net = buildNerveNet(manifest.parts, groupCenters);
  const nerveColor = new Color(looks.nerves.color);
  const tubeGeo = tubeGeometry(net.nerves, nerveColor);
  const triStart = tubeGeo.userData.triStart as number[];
  const vertStart = tubeGeo.userData.vertStart as number[];
  // Shared clock and switch for the light flowing along nerves and twigs.
  const flowTime = { value: 0 };
  const flowOn = { value: opts.reducedMotion() ? 0 : 1 };
  const tubeMat = nerveMaterial(looks.nerves, flowTime, flowOn);
  tubeMat.vertexColors = true;
  const tubes = new ThreeMesh(tubeGeo, tubeMat);
  tubes.frustumCulled = false;
  tubes.renderOrder = 2;
  scene.add(tubes);
  const twigMat = twigMaterial(looks.nerves, flowTime, flowOn);
  const twigLines = new LineSegments(twigGeometry(net.twigs), twigMat);
  twigLines.frustumCulled = false;
  scene.add(twigLines);
  for (const n of net.nerves) {
    const min: V3 = [Infinity, Infinity, Infinity];
    const max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const p of n.points)
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i] as number, p[i] as number);
        max[i] = Math.max(max[i] as number, p[i] as number);
      }
    parts.set(`nerve:${n.id}`, {
      id: `nerve:${n.id}`,
      name: n.name,
      layer: "nerves",
      center: [0, 1, 2].map((i) => ((min[i] as number) + (max[i] as number)) / 2) as V3,
      size: [0, 1, 2].map((i) => (max[i] as number) - (min[i] as number)) as V3,
      generated: { group: n.group, side: n.side, note: APPROXIMATE },
    });
  }
  function nerveAt(face: number): number {
    let lo = 0;
    let hi = triStart.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((triStart[mid] as number) <= face) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  function paintNerve(i: number): void {
    const attr = tubeGeo.getAttribute("color") as BufferAttribute;
    const id = `nerve:${net.nerves[i]?.id}`;
    const isHover = hovered?.gen === i;
    const c = isHover ? HOVER : selected.has(id) ? SELECT : (marks.get(id) ?? nerveColor);
    for (let v = vertStart[i] as number; v < (vertStart[i + 1] as number); v++)
      attr.setXYZ(v, c.r, c.g, c.b);
    attr.needsUpdate = true;
  }

  // Alerts (failing links) and pulses travel along routes through the network.
  const alerts = new Map<string, ThreeMesh>();
  const alertGroup = new Group();
  scene.add(alertGroup);
  const MAX_PULSES = 48;
  const TRAIL = 10;
  const pulseGeo = new BufferGeometry();
  const pulseCap = MAX_PULSES * TRAIL * 3;
  pulseGeo.setAttribute("position", new BufferAttribute(new Float32Array(pulseCap), 3));
  pulseGeo.setAttribute("color", new BufferAttribute(new Float32Array(pulseCap), 3));
  pulseGeo.setDrawRange(0, 0);
  const pulseMat = new PointsMaterial({
    // Fixed screen size, so a pulse reads the same from the whole body to a fingertip.
    size: 16 * Math.min(window.devicePixelRatio || 1, 2),
    sizeAttenuation: false,
    map: glowSprite(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const pulsePoints = new Points(pulseGeo, pulseMat);
  pulsePoints.frustumCulled = false;
  pulsePoints.renderOrder = 5;
  scene.add(pulsePoints);

  // The mind core: an orange ember in the brain. Its brightness is the real signal rate (setMindCore).
  const cingulate = opts.manifest.parts.find((p) => p.name === "left cingulate gyrus");
  const coreMat = new SpriteMaterial({
    map: glowSprite(),
    color: new Color("#ff8a2a"),
    transparent: true,
    depthWrite: false,
    depthTest: false,
    // Normal blending: added light over the bright brain would wash out to white.
    opacity: 0.45,
  });
  const mindCore = new Sprite(coreMat);
  if (cingulate) mindCore.position.set(0, cingulate.center[1], cingulate.center[2]);
  mindCore.scale.setScalar(0.07);
  mindCore.renderOrder = 4;
  mindCore.visible = !!cingulate;
  scene.add(mindCore);
  interface Live {
    key: string;
    path: V3[];
    cum: number[];
    start: number;
    speed: number;
    color: Color;
    gain: number;
    still: boolean;
  }
  let live: Live[] = [];
  const routeCache = new Map<string, ReturnType<NerveNet["route"]>>();
  function routeOf(from: string, to: string) {
    const key = `${from}>${to}`;
    if (!routeCache.has(key)) routeCache.set(key, net.route(from, to));
    return routeCache.get(key);
  }
  function along(l: Live, d: number): V3 {
    const { path, cum } = l;
    const total = cum[cum.length - 1] as number;
    const x = Math.max(0, Math.min(total, d));
    let i = 1;
    while (i < cum.length - 1 && (cum[i] as number) < x) i++;
    const a = path[i - 1] as V3;
    const b = path[i] as V3;
    const seg = (cum[i] as number) - (cum[i - 1] as number) || 1;
    const t = (x - (cum[i - 1] as number)) / seg;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function updatePulses(now: number): boolean {
    const pos = pulseGeo.getAttribute("position") as BufferAttribute;
    const col = pulseGeo.getAttribute("color") as BufferAttribute;
    let n = 0;
    live = live.filter((l) => {
      const total = l.cum[l.cum.length - 1] as number;
      const t = (now - l.start) / 1000;
      const head = l.still ? total : t * l.speed;
      const life = l.still ? 0.9 : total / l.speed + 0.35;
      if (t > life) return false;
      const fade = l.still ? 1 - t / life : Math.min(1, (life - t) / 0.35);
      for (let k = 0; k < TRAIL && n < MAX_PULSES * TRAIL; k++) {
        // Reduced motion: the whole path glows briefly instead of a moving pulse.
        const d = l.still ? (total * k) / (TRAIL - 1) : head - k * 0.012;
        if (d < 0) break;
        const p = posed(along(l, d));
        const g = l.gain * fade * (l.still ? 0.6 : 1 - k / TRAIL);
        pos.setXYZ(n, p[0], p[1], p[2]);
        col.setXYZ(n, l.color.r * g, l.color.g * g, l.color.b * g);
        n++;
      }
      return true;
    });
    pos.needsUpdate = true;
    col.needsUpdate = true;
    pulseGeo.setDrawRange(0, n);
    return live.length > 0;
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
  let hovered: { layer: Layer; inst: number; gen?: number; id: string } | undefined;
  const marks = new Map<string, Color>();
  let selected = new Set<string>();
  let frame = 0;
  let glideTo:
    | { from: [Vector3, Vector3]; to: [Vector3, Vector3]; start: number; ms: number }
    | undefined;
  const frameTimes: number[] = [];
  let last = performance.now();
  let lastDraw = 0;

  const nerveIndex = new Map(net.nerves.map((n, i) => [`nerve:${n.id}`, i]));
  function repaintId(id: string): void {
    const gen = nerveIndex.get(id);
    if (gen !== undefined) {
      paintNerve(gen);
      return;
    }
    const at = instanceOf(id);
    if (at) paint(at.batch, at.inst);
  }
  function instanceOf(id: string): { batch: Batch; inst: number } | undefined {
    for (const batch of batches.values()) {
      const inst = batch.ids.indexOf(id);
      if (inst >= 0) return { batch, inst };
    }
    return undefined;
  }

  function paint(batch: Batch, inst: number): void {
    const id = batch.ids[inst] as string;
    const isHover =
      hovered &&
      hovered.gen === undefined &&
      batches.get(hovered.layer) === batch &&
      hovered.inst === inst;
    const c = isHover ? HOVER : selected.has(id) ? SELECT : (marks.get(id) ?? batch.base[inst]);
    batch.mesh.setColorAt(inst, c as Color);
  }

  let inset = 0;
  // The host's size, read only on resize: project() runs per label per frame and must not
  // read layout (round 7 B).
  let viewW = host.clientWidth || 1;
  let viewH = host.clientHeight || 1;
  function resize(): void {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    viewW = w;
    viewH = h;
    renderer.setSize(w, h, false);
    for (const c of [composer, bloomComposer]) {
      c.setPixelRatio(renderer.getPixelRatio());
      c.setSize(w, h);
    }
    // A wider virtual frustum, shifted, so the centre sits left of the overlay.
    const used = Math.min(inset, w * 0.5);
    camera.aspect = (w + used) / h;
    if (used > 0) camera.setViewOffset(w + used, h, used, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    figure?.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    ringLayer?.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    request();
  }

  // Selective bloom: only nerves, alerts and pulses glow. Every layer is additive
  // without depth writes, so hiding the others for the bloom pass is exact.
  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(256, 256), 0.42, 0.1, 0);
  bloomComposer.addPass(bloom);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const mix = new ShaderPass(
    new ShaderMaterial({
      uniforms: {
        baseTexture: { value: null },
        bloomTexture: { value: bloomComposer.renderTarget2.texture },
      },
      vertexShader:
        "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "uniform sampler2D baseTexture; uniform sampler2D bloomTexture; varying vec2 vUv; void main() { gl_FragColor = texture2D(baseTexture, vUv) + texture2D(bloomTexture, vUv); }",
    }),
    "baseTexture",
  );
  mix.needsSwap = true;
  composer.addPass(mix);
  composer.addPass(new OutputPass());
  let glow = true;
  function draw(): void {
    if (!glow) {
      renderer.render(scene, camera);
      return;
    }
    const hidden: Object3D[] = [];
    for (const o of [twigLines, ...[...batches.values()].flatMap((b) => [b.mesh, b.points])])
      if (o?.visible) {
        o.visible = false;
        hidden.push(o);
      }
    bloomComposer.render();
    for (const o of hidden) o.visible = true;
    composer.render();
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
    if (updatePulses(now)) moving = true;
    if (mode === "figure" && ringLayer?.update(now)) moving = true;
    // Light flows along the nerves while motion is on: keep drawing (30 fps in low power).
    const flowing = flowOn.value > 0 && tubes.visible && !document.hidden;
    if (flowing) flowTime.value = now / 1000;
    if (lowPower && now - lastDraw < 32) {
      // Not yet: draw on a later frame (this one may carry the only pending change).
      request();
      return;
    }
    const ratio = quality.frame(now - lastDraw, now);
    if (ratio !== undefined) {
      renderer.setPixelRatio(ratio);
      resize();
    }
    lastDraw = now;
    draw();
    opts.onFrame?.();
    if (moving || flowing) request();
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

  // Picking: nearest hit among visible, pickable layers (skin is never picked),
  // including the generated nerves.
  const ray = new Raycaster();
  const pointer = new Vector2();
  type Hit = { layer: Layer; inst: number; gen?: number; id: string };
  function pick(x: number, y: number): Hit | undefined {
    const r = canvas.getBoundingClientRect();
    pointer.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    const targets = [...batches.entries()].filter(([l, b]) => l !== "skin" && b.mesh.visible);
    let best: (Hit & { d: number }) | undefined;
    for (const [layer, b] of targets) {
      const hit = ray.intersectObject(b.mesh, false)[0];
      if (hit && hit.batchId !== undefined && (!best || hit.distance < best.d))
        best = { layer, inst: hit.batchId, d: hit.distance, id: b.ids[hit.batchId] as string };
    }
    if (tubes.visible) {
      const hit = ray.intersectObject(tubes, false)[0];
      // Nerves are thin: prefer them when they are about as near as the best mesh hit.
      if (hit && hit.faceIndex != null && (!best || hit.distance < best.d + 0.01)) {
        const gen = nerveAt(hit.faceIndex);
        const id = `nerve:${net.nerves[gen]?.id}`;
        best = { layer: "nerves", inst: -1, gen, d: hit.distance, id };
      }
    }
    return best;
  }
  function repaint(h: Hit | undefined): void {
    if (!h) return;
    if (h.gen !== undefined) paintNerve(h.gen);
    else {
      const b = batches.get(h.layer);
      if (b) paint(b, h.inst);
    }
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
      repaint(prev);
      repaint(hit);
      const ring = mode === "figure" ? ringAt(at.x, at.y) : undefined;
      const part = ring
        ? parts.get(`${ring.kind}:${ring.id}`)
        : hit
          ? parts.get(hit.id)
          : undefined;
      const r = canvas.getBoundingClientRect();
      opts.onHover?.(part, at.x - r.left, at.y - r.top);
      canvas.style.cursor = part ? "pointer" : "";
      request();
    });
  });
  canvas.addEventListener("pointerleave", () => {
    const prev = hovered;
    hovered = undefined;
    repaint(prev);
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
    if (mode === "figure") {
      // The brain first: rings cross the head and the Cortex node sits on it, but a click on
      // the head opens the Brain (round 5 C). Cortex stays one click away on its ring line.
      if (onBrain(e.clientX, e.clientY)) {
        opts.onPick?.(parts.get("brain:core"));
        return;
      }
      const ring = ringAt(e.clientX, e.clientY);
      opts.onPick?.(ring ? parts.get(`${ring.kind}:${ring.id}`) : undefined);
      return;
    }
    const hit = pick(e.clientX, e.clientY);
    opts.onPick?.(hit ? parts.get(hit.id) : undefined);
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

  // The filament figure, built on first use from the skin and the arm bones.
  let figure: FigureLayer | undefined;
  let figureFailed = false;
  function ensureFigure(): FigureLayer | undefined {
    if (figure || figureFailed) return figure;
    const skin = batches.get("skin");
    const skel = batches.get("skeleton");
    const verts = (id: string) => {
      const i = skel?.ids.indexOf(id) ?? -1;
      return i >= 0
        ? (skel?.geometries[i]?.getAttribute("position").array as Float32Array)
        : undefined;
    };
    const rig = rigFrom(verts);
    const skinGeo = skin?.geometries[0];
    if (!rig || !skinGeo) {
      figureFailed = true;
      return undefined;
    }
    figure = createFigureLayer({
      skin: skinGeo,
      bones: skel?.geometries ?? [],
      rig,
      glow: glowSprite(),
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      detail: lowPower ? 0.6 : 1,
    });
    figure.setLevel(mindLevel);
    figure.setSize(canvas.width, canvas.height);
    scene.add(figure.group);
    buildRings();
    return figure;
  }
  /** Rest-pose point to where it is drawn now (the figure bends the arms). */
  function posed(p: V3): V3 {
    return mode === "figure" && figure ? figure.poser.point(p) : p;
  }
  let ringInput: { rings: { def: RingDef; at: V3 }[]; orbs: OrbSpec[] } | undefined;
  let ringLayer: RingLayer | undefined;
  /** (Re)builds the rings on the posed figure; needs both the figure and the ring list. */
  function buildRings(): void {
    if (!figure || !ringInput) return;
    if (ringLayer) {
      scene.remove(ringLayer.group);
      ringLayer.dispose();
    }
    const fig = figure;
    const rings = ringInput.rings.map((r) => ({ def: r.def, node: fig.poser.point(r.at) }));
    ringLayer = createRingLayer({
      rings,
      orbs: ringInput.orbs,
      centre: [0, fig.core[1] + 0.02, fig.core[2] - 0.07],
      glow: glowSprite(),
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      reducedMotion: opts.reducedMotion,
    });
    for (const id of [...parts.keys()])
      if (id.startsWith("ring:") || id.startsWith("orb:")) parts.delete(id);
    for (const r of rings)
      parts.set(`ring:${r.def.id}`, {
        id: `ring:${r.def.id}`,
        name: r.def.planned
          ? `${r.def.label} (planned: not built yet, never pulses)`
          : `${r.def.label} ring`,
        layer: "organs",
        center: r.node,
        size: [0, 0, 0],
      });
    for (const o of ringInput.orbs)
      parts.set(`orb:${o.id}`, {
        id: `orb:${o.id}`,
        name: `${o.label} (planned: not built yet)`,
        layer: "organs",
        center: ringLayer.orbOf(o.id) ?? [0, 0, 0],
        size: [0, 0, 0],
      });
    ringLayer.group.visible = mode === "figure";
    ringLayer.setSize(canvas.width, canvas.height);
    scene.add(ringLayer.group);
    request();
  }
  /** Is the pointer inside the brain's box as drawn on screen (its eight corners projected)? */
  function onBrain(x: number, y: number): boolean {
    if (!brainBox) return false;
    const r = canvas.getBoundingClientRect();
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const c = [0, 1, 2].map((k) => ((i >> k) & 1 ? brainBox.hi[k] : brainBox.lo[k]) ?? 0);
      const v = new Vector3(c[0], c[1], c[2]).project(camera);
      const sx = r.left + ((v.x + 1) / 2) * r.width;
      const sy = r.top + ((1 - v.y) / 2) * r.height;
      x0 = Math.min(x0, sx);
      y0 = Math.min(y0, sy);
      x1 = Math.max(x1, sx);
      y1 = Math.max(y1, sy);
    }
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }

  function ringAt(x: number, y: number): RingHit | undefined {
    if (!ringLayer) return undefined;
    const r = canvas.getBoundingClientRect();
    return ringLayer.pick(
      (p) => {
        const v = new Vector3(...p).project(camera);
        if (v.z > 1) return undefined;
        return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height };
      },
      x - r.left,
      y - r.top,
    );
  }
  let mindLevel = 0;
  let glowStrength = bloom.strength;
  /** The figure is light itself: it carries more bloom than the anatomy looks. */
  const FIGURE_BLOOM = 1.5;

  function applyMode(): void {
    const fig = mode === "figure" ? ensureFigure() : undefined;
    if (mode === "figure" && !fig) mode = "xray";
    bloom.strength = glowStrength * (mode === "figure" ? FIGURE_BLOOM : 1);
    bloom.radius = mode === "figure" ? 0.45 : 0.1;
    if (ringLayer) ringLayer.group.visible = mode === "figure";
    if (figure) {
      figure.group.visible = mode === "figure";
      figure.setBones(
        mode === "figure" && looks.skeleton.visible,
        Math.min(0.6, looks.skeleton.opacity),
      );
      figure.setBrightness(
        looks.skin.visible ? Math.max(0.15, looks.skin.opacity / LOOK.skin.opacity) : 0,
      );
    }
    if (mode === "figure") {
      for (const b of batches.values()) {
        b.mesh.visible = false;
        if (b.points) b.points.visible = false;
      }
      tubes.visible = false;
      twigLines.visible = false;
      mindCore.visible = false;
      alertGroup.visible = false;
      request();
      return;
    }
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
    tubes.visible = looks.nerves.visible;
    twigLines.visible = looks.nerves.visible;
    mindCore.visible = !!cingulate && looks.brain.visible;
    alertGroup.visible = looks.nerves.visible;
    request();
  }

  /** Head-on, waist to just above the beam, centred on the chest core. */
  function frameFigure(): void {
    if (!figure) return;
    const lo = figure.poser.waist - 0.2;
    const hi = figure.crown[1] + 0.26;
    const target = new Vector3(0, (lo + hi) / 2, figure.core[2] - 0.05);
    const half = (hi - lo) / 2;
    const dist = (half / Math.tan((camera.fov * Math.PI) / 360)) * 1.04;
    glide(target.clone().add(new Vector3(0, 0.02, 1).normalize().multiplyScalar(dist)), target);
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
      if (layer === "nerves") {
        tubeMat.opacity = looks.nerves.opacity;
        (twigMat.uniforms.uOpacity as { value: number }).value = looks.nerves.opacity * 0.55;
        const tu = tubeMat.userData.uniforms as typeof u;
        tu.uBase.value = looks.nerves.base;
        tu.uRim.value = looks.nerves.rim;
      }
      b.material.opacity = looks[layer].opacity;
      u.uBase.value = looks[layer].base;
      u.uRim.value = looks[layer].rim;
      if (b.points)
        (b.points.material as Material).opacity = looks[layer].opacity * POINT_GAIN[layer];
      applyMode();
    },
    setMode(m) {
      const was = mode;
      mode = m;
      applyMode();
      if (mode === "figure" && was !== "figure") frameFigure();
      // The anatomy looks show the whole body: leave the figure's waist-up framing.
      else if (was === "figure" && mode !== "figure")
        glide(home.position.clone(), home.target.clone());
    },
    focus(ids) {
      const prev = selected;
      selected = new Set(ids);
      for (const id of new Set([...prev, ...ids])) repaintId(id);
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
        repaintId(id);
      }
      request();
    },
    reset() {
      const prev = selected;
      selected = new Set();
      for (const id of prev) repaintId(id);
      if (mode === "figure") frameFigure();
      else glide(home.position.clone(), home.target.clone());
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
      const v = new Vector3(...posed(p)).project(camera);
      if (v.z > 1) return undefined;
      return { x: ((v.x + 1) / 2) * viewW, y: ((1 - v.y) / 2) * viewH };
    },
    render: request,
    canvas,
    frame(fromY, toY, turn = 0) {
      const lo = Math.min(fromY, toY);
      const hi = Math.max(fromY, toY);
      const target = new Vector3(body.center.x, (lo + hi) / 2, body.center.z);
      const half = (hi - lo) / 2;
      const dist = (half / Math.tan((camera.fov * Math.PI) / 360)) * 1.08;
      const dir = new Vector3(Math.sin(turn), 0.02, Math.cos(turn)).normalize();
      glide(target.clone().add(dir.multiplyScalar(dist)), target);
    },
    setMindCore(level) {
      const k = Math.min(1, Math.max(0, level));
      mindLevel = k;
      figure?.setLevel(k);
      coreMat.opacity = 0.45 + 0.5 * k;
      mindCore.scale.setScalar(0.07 + 0.05 * k);
      request();
    },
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
          draw();
          renderer.getContext().finish();
          if (++n <= frames) requestAnimationFrame(step);
          else done((now - t0) / frames);
        };
        requestAnimationFrame(step);
      });
    },
    setRings(rings, orbs) {
      ringInput = { rings, orbs };
      buildRings();
    },
    ringPulse(ids, rate) {
      if (mode !== "figure" || !ringLayer) return;
      ringLayer.pulse(ids, rate);
      request();
    },
    nerves: net,
    sample(layer, count) {
      const b = batches.get(layer);
      if (!b) return [];
      const areas = b.geometries.map((g) => area(g));
      const total = areas.reduce((a, x) => a + x, 0) || 1;
      const out: V3[] = [];
      const tmp = new Vector3();
      b.geometries.forEach((g, i) => {
        const n = Math.round((count * (areas[i] ?? 0)) / total);
        if (n === 0) return;
        const sampler = new MeshSurfaceSampler({ geometry: g } as unknown as Mesh).build();
        for (let k = 0; k < n; k++) {
          sampler.sample(tmp);
          out.push([tmp.x, tmp.y, tmp.z]);
        }
      });
      return out;
    },
    pulse(from, to, o) {
      const r = routeOf(from, to);
      if (!r || r.points.length < 2) return false;
      const cum = [0];
      for (let i = 1; i < r.points.length; i++)
        cum.push(
          (cum[i - 1] as number) +
            Math.hypot(
              ...((r.points[i] as V3).map(
                (v, j) => v - ((r.points[i - 1] as V3)[j] as number),
              ) as V3),
            ),
        );
      const busy = Math.min(1, Math.max(0, o.rate) / 20);
      // At most 3 comets on one route at a time: more stack into a white blob, and the
      // rate already shows as speed and brightness.
      const key = `${from}>${to}`;
      if (live.filter((p) => p.key === key).length >= 3) return true;
      if (live.length >= MAX_PULSES) live.shift();
      live.push({
        key,
        path: r.points,
        cum,
        start: performance.now(),
        // 0.8-2.5 s per trip, by length; up to a third quicker when the link is busy.
        speed:
          ((cum[cum.length - 1] as number) /
            Math.min(2.5, Math.max(0.8, (cum[cum.length - 1] as number) / 0.5))) *
          (1 + busy * 0.5),
        color: new Color(PULSE[o.kind]),
        gain: 0.55 + busy * 0.45,
        still: opts.reducedMotion(),
      });
      request();
      return true;
    },
    alert(from, to, color) {
      const key = `${from}>${to}`;
      const old = alerts.get(key);
      if (old) {
        alertGroup.remove(old);
        old.geometry.dispose();
        alerts.delete(key);
      }
      const r = color ? routeOf(from, to) : undefined;
      if (r && color) {
        const geo = tubeGeometry(
          [{ id: key, name: key, group: "brain", points: r.points, radius: 0.0032, keys: [] }],
          new Color(color),
        );
        // Opaque and drawn last, so a failing path reads red even over glowing nerves.
        const mat = new MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
        });
        const m = new ThreeMesh(geo, mat);
        m.renderOrder = 6;
        alerts.set(key, m);
        alertGroup.add(m);
      }
      request();
    },
    setFlow(on) {
      flowOn.value = on ? 1 : 0;
      request();
    },
    setGlow(strength, threshold) {
      glow = strength > 0;
      glowStrength = strength;
      bloom.strength = strength * (mode === "figure" ? FIGURE_BLOOM : 1);
      if (threshold !== undefined) bloom.threshold = threshold;
      request();
    },
    setLowPower(on) {
      lowPower = on;
      renderer.setPixelRatio(quality.setMax(on ? 1 : deviceRatio));
      resize();
    },
    pixelRatio() {
      return renderer.getPixelRatio();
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

/** Tubes along each nerve, merged into one geometry with per-vertex colour. */
function tubeGeometry(nerves: Nerve[], color: Color): BufferGeometry {
  const RADIAL = 6;
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const us: number[] = [];
  const phases: number[] = [];
  const triStart: number[] = [];
  const vertStart: number[] = [];
  const t = new Vector3();
  const n = new Vector3();
  const b = new Vector3();
  const prevN = new Vector3();
  for (const nerve of nerves) {
    triStart.push(idx.length / 3);
    vertStart.push(pos.length / 3);
    const pts = nerve.points;
    if (pts.length < 2) continue;
    const base = pos.length / 3;
    const phase = (nerves.indexOf(nerve) * 0.618) % 1;
    let dist = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) {
        const q = pts[i - 1] as V3;
        const c0 = pts[i] as V3;
        dist += Math.hypot(c0[0] - q[0], c0[1] - q[1], c0[2] - q[2]);
      }
      const a = pts[Math.max(0, i - 1)] as V3;
      const c = pts[Math.min(pts.length - 1, i + 1)] as V3;
      t.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
      // Parallel transport keeps the tube from twisting.
      if (i === 0) {
        n.set(0, 0, 1);
        if (Math.abs(t.z) > 0.9) n.set(1, 0, 0);
        n.sub(t.clone().multiplyScalar(n.dot(t))).normalize();
      } else {
        n.copy(prevN)
          .sub(t.clone().multiplyScalar(prevN.dot(t)))
          .normalize();
      }
      prevN.copy(n);
      b.crossVectors(t, n);
      // Thin, and tapering: full at the root, about half at the far end, and the last
      // few millimetres narrow further so the nerve fades into its twigs.
      const end = Math.min(1, (pts.length - 1 - i) / 4);
      const along = i / Math.max(1, pts.length - 1);
      const r = nerve.radius * 0.78 * (1 - 0.45 * along) * (0.35 + 0.65 * end);
      const p = pts[i] as V3;
      for (let k = 0; k < RADIAL; k++) {
        const ang = (k / RADIAL) * Math.PI * 2;
        const cx = Math.cos(ang);
        const sy = Math.sin(ang);
        const ox = n.x * cx + b.x * sy;
        const oy = n.y * cx + b.y * sy;
        const oz = n.z * cx + b.z * sy;
        pos.push(p[0] + ox * r, p[1] + oy * r, p[2] + oz * r);
        nrm.push(ox, oy, oz);
        us.push(dist);
        phases.push(phase);
      }
      if (i > 0)
        for (let k = 0; k < RADIAL; k++) {
          const a0 = base + (i - 1) * RADIAL + k;
          const a1 = base + (i - 1) * RADIAL + ((k + 1) % RADIAL);
          const b0 = a0 + RADIAL;
          const b1 = a1 + RADIAL;
          idx.push(a0, b0, a1, a1, b0, b1);
        }
    }
  }
  vertStart.push(pos.length / 3);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
  const cols = new Float32Array(pos.length);
  for (let i = 0; i < cols.length; i += 3) {
    cols[i] = color.r;
    cols[i + 1] = color.g;
    cols[i + 2] = color.b;
  }
  g.setAttribute("color", new BufferAttribute(cols, 3));
  g.setAttribute("aU", new BufferAttribute(new Float32Array(us), 1));
  g.setAttribute("aPhase", new BufferAttribute(new Float32Array(phases), 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.userData = { triStart, vertStart };
  return g;
}

/** Fine branches as line segments, with position along the branch, generation and phase. */
function twigGeometry(twigs: { points: V3[]; gen: number }[]): BufferGeometry {
  const pos: number[] = [];
  const ts: number[] = [];
  const gens: number[] = [];
  const phases: number[] = [];
  twigs.forEach((tw, k) => {
    const n = tw.points.length - 1;
    const phase = (k * 0.381966) % 1;
    for (let i = 1; i <= n; i++) {
      const a = tw.points[i - 1] as V3;
      const c = tw.points[i] as V3;
      pos.push(a[0], a[1], a[2], c[0], c[1], c[2]);
      ts.push((i - 1) / n, i / n);
      gens.push(tw.gen, tw.gen);
      phases.push(phase, phase);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("aT", new BufferAttribute(new Float32Array(ts), 1));
  g.setAttribute("aGen", new BufferAttribute(new Float32Array(gens), 1));
  g.setAttribute("aPhase", new BufferAttribute(new Float32Array(phases), 1));
  return g;
}

/** A soft round dot for pulses, drawn once into a small canvas. */
function glowSprite(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}
