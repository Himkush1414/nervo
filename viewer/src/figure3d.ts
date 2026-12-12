// Renders the filament figure (figure.ts) with three.js: additive threads with
// rim light, bright beads, the chest core and the beam from the crown. Bones
// are optional posed points. Bundled into body3d.js by esbuild.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineSegments,
  type Mesh,
  Points,
  PointsMaterial,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  type Texture,
  Vector3,
} from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { MeshSurfaceSampler } from "three/addons/math/MeshSurfaceSampler.js";
import { buildFigure, FIGURE_COLORS, makePoser, type Poser, type Rig, rng } from "./figure.js";
import type { V3 } from "./nerves.js";

export interface FigureLayer {
  group: Group;
  poser: Poser;
  core: V3;
  crown: V3;
  /** 0 idle to 1 busy, from the real signal rate: the core's glow. */
  setLevel(level: number): void;
  setBones(on: boolean, opacity?: number): void;
  setBrightness(k: number): void;
  /** LineMaterial needs the drawing-buffer size for its screen-space width. */
  setSize(width: number, height: number): void;
  dispose(): void;
}

const lineVertex = `
uniform float uBase;
uniform float uRim;
uniform float uGain;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  float rim = 1.0 - abs(dot(n, normalize(-mv.xyz)));
  vColor = color * (uBase + uRim * rim * rim) * uGain;
  gl_Position = projectionMatrix * mv;
}`;
const lineFragment = `
varying vec3 vColor;
void main() { gl_FragColor = vec4(vColor, 1.0); }`;

function sampleSurface(geo: BufferGeometry, count: number, seed: number) {
  const sampler = new MeshSurfaceSampler({ geometry: geo } as unknown as Mesh);
  (sampler as unknown as { setRandomGenerator(r: () => number): void }).setRandomGenerator(
    rng(seed),
  );
  sampler.build();
  const points = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const p = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < count; i++) {
    sampler.sample(p, n);
    points.set([p.x, p.y, p.z], i * 3);
    normals.set([n.x, n.y, n.z], i * 3);
  }
  return { points, normals };
}

export function createFigureLayer(opts: {
  skin: BufferGeometry;
  bones: BufferGeometry[];
  rig: Rig;
  glow: Texture;
  pixelRatio: number;
  /** Fewer threads on slow computers. */
  detail?: number;
}): FigureLayer {
  const detail = opts.detail ?? 1;
  const poser = makePoser(opts.rig);
  const skin = sampleSurface(opts.skin, Math.round(120_000 * detail), 11);
  const fig = buildFigure(poser, {
    ...skin,
    threads: Math.round(1500 * detail),
    steps: 64,
  });
  const group = new Group();

  // Threads and core rays: screen-space wide lines, rim light baked for a front view.
  const thick = [
    [0, fig.threadEnd],
    [fig.webEnd, fig.positions.length],
  ] as const;
  const tPos: number[] = [];
  const tCol: number[] = [];
  for (const [from, to] of thick)
    for (let i = from; i < to; i += 3) {
      tPos.push(
        fig.positions[i] as number,
        fig.positions[i + 1] as number,
        fig.positions[i + 2] as number,
      );
      const rim = 1 - Math.abs(fig.normals[i + 2] as number);
      const k = 0.22 + 1.45 * rim * rim;
      tCol.push(
        (fig.colors[i] as number) * k,
        (fig.colors[i + 1] as number) * k,
        (fig.colors[i + 2] as number) * k,
      );
    }
  const fatGeo = new LineSegmentsGeometry();
  fatGeo.setPositions(tPos);
  fatGeo.setColors(tCol);
  const fatMat = new LineMaterial({
    vertexColors: true,
    linewidth: 1.3 * opts.pixelRatio,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const fat = new LineSegments2(fatGeo, fatMat);
  fat.frustumCulled = false;
  group.add(fat);

  // The fine web stays hairline, with live rim light.
  const geo = new BufferGeometry();
  const web = (a: Float32Array) => a.slice(fig.threadEnd, fig.webEnd);
  geo.setAttribute("position", new BufferAttribute(web(fig.positions), 3));
  geo.setAttribute("normal", new BufferAttribute(web(fig.normals), 3));
  geo.setAttribute("color", new BufferAttribute(web(fig.colors), 3));
  const lineMat = new ShaderMaterial({
    uniforms: { uBase: { value: 0.14 }, uRim: { value: 1.7 }, uGain: { value: 0.6 } },
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const lines = new LineSegments(geo, lineMat);
  lines.frustumCulled = false;
  group.add(lines);

  // Beads: bright points along the threads.
  const nodeGeo = new BufferGeometry();
  nodeGeo.setAttribute("position", new BufferAttribute(fig.nodes, 3));
  nodeGeo.setAttribute("color", new BufferAttribute(fig.nodeColors, 3));
  const nodeMat = new PointsMaterial({
    size: 5 * opts.pixelRatio,
    sizeAttenuation: false,
    map: opts.glow,
    vertexColors: true,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const nodes = new Points(nodeGeo, nodeMat);
  nodes.frustumCulled = false;
  group.add(nodes);

  // The chest core: a wide soft halo and a hot centre.
  const halo = new Sprite(
    new SpriteMaterial({
      map: opts.glow,
      color: new Color(...FIGURE_COLORS.cyan),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    }),
  );
  halo.position.set(...fig.core);
  halo.scale.setScalar(0.16);
  const hot = new Sprite(
    new SpriteMaterial({
      map: opts.glow,
      color: new Color(...FIGURE_COLORS.core),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    }),
  );
  hot.position.set(...fig.core);
  hot.scale.setScalar(0.045);
  group.add(halo, hot);

  // A narrow beam rising from the crown, fading upwards.
  const beamPos: number[] = [];
  const beamCol: number[] = [];
  const SEG = 24;
  const [cx, cy, cz] = fig.crown;
  for (let i = 0; i < SEG; i++) {
    const a = i / SEG;
    const b = (i + 1) / SEG;
    beamPos.push(cx, cy + a * 0.42, cz, cx, cy + b * 0.42, cz);
    for (const t of [a, b]) {
      const k = (1 - t) ** 1.6;
      beamCol.push(0.55 * k, 0.85 * k, 1 * k);
    }
  }
  const beamGeo = new BufferGeometry();
  beamGeo.setAttribute("position", new BufferAttribute(new Float32Array(beamPos), 3));
  beamGeo.setAttribute("color", new BufferAttribute(new Float32Array(beamCol), 3));
  const beam = new LineSegments(
    beamGeo,
    new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    }),
  );
  beam.frustumCulled = false;
  const crownGlow = new Sprite(
    new SpriteMaterial({
      map: opts.glow,
      color: new Color(0.6, 0.85, 1),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    }),
  );
  crownGlow.position.set(...fig.crown);
  crownGlow.scale.setScalar(0.035);
  group.add(beam, crownGlow);

  // Optional bones: posed points from the real skeleton above the waist cut.
  let bones: Points | undefined;
  function buildBones(): Points {
    const pos: number[] = [];
    const random = rng(5);
    for (const g of opts.bones) {
      const box = g.boundingBox;
      if (!box || box.max.y < poser.waist - 0.12) continue;
      const a = g.getAttribute("position");
      const step = Math.max(1, Math.floor(a.count / 400));
      for (let i = Math.floor(random() * step); i < a.count; i += step) {
        const p: V3 = [a.getX(i), a.getY(i), a.getZ(i)];
        if (poser.region(p).region === "drop") continue;
        pos.push(...poser.point(p));
      }
    }
    const bg = new BufferGeometry();
    bg.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    const pts = new Points(
      bg,
      new PointsMaterial({
        color: new Color(0.75, 0.85, 1),
        size: 1.4 * opts.pixelRatio,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    pts.frustumCulled = false;
    group.add(pts);
    return pts;
  }

  return {
    group,
    poser,
    core: fig.core,
    crown: fig.crown,
    setLevel(level) {
      const k = Math.min(1, Math.max(0, level));
      (halo.material as SpriteMaterial).opacity = 0.45 + 0.4 * k;
      halo.scale.setScalar(0.15 + 0.06 * k);
      hot.scale.setScalar(0.042 + 0.014 * k);
    },
    setBones(on, opacity = 0.35) {
      if (on && !bones) bones = buildBones();
      if (bones) {
        bones.visible = on;
        (bones.material as PointsMaterial).opacity = opacity;
      }
    },
    setBrightness(k) {
      (lineMat.uniforms.uGain as { value: number }).value = 0.6 * k;
      fatMat.opacity = 0.38 * k;
      nodeMat.opacity = Math.min(1, 0.8 * k);
    },
    setSize(width, height) {
      fatMat.resolution.set(width, height);
    },
    dispose() {
      for (const o of [geo, fatGeo, nodeGeo, beamGeo, bones?.geometry]) o?.dispose();
      lineMat.dispose();
      fatMat.dispose();
      nodeMat.dispose();
    },
  };
}
