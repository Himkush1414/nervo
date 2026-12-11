// The floating Brain Core in WebGL (DESIGN.md §9): the real brain as a point
// cloud with depth fog, filaments between Nervo's parts with light flowing along
// them, orbiting HUD rings, an ember mind core, drifting particles and bloom.
// Bundled with three into body3d.js; core.ts drives it and keeps the HTML nodes,
// and falls back to its 2D canvas when WebGL is missing.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  RingGeometry,
  Scene,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

export type V3 = [number, number, number];

export interface CoreGLOptions {
  host: HTMLElement;
  /** Brain surface points, already centred on the brain. */
  points: V3[];
  /** Half-sizes of the brain: front to back (with left-right mixed in) and top to bottom. */
  spanH: number;
  spanV: number;
  /** The mind core's position (centred). */
  core: V3 | undefined;
  /** Links between nodes (centred positions); planned links are dashed and never flow. */
  links: { a: V3; b: V3; planned: boolean }[];
}

export interface CoreGL {
  canvas: HTMLCanvasElement;
  /** Screen position (CSS px) and depth (-1 near .. 1 far) of a centred point at the current turn. */
  project(p: V3): [number, number, number];
  /** Draw a frame. `turn` is the yaw in radians, `busy` 0..1 from the real signal rate. */
  render(now: number, turn: number, busy: number, still: boolean): void;
  /** A real signal on the link from a to b (centred positions). */
  pulse(a: V3, b: V3, still: boolean): void;
  /** A ripple from the mind core. */
  ripple(): void;
  /** True while pulses or ripples are still moving (the loop must keep drawing). */
  busy(now: number): boolean;
  resize(): void;
  dispose(): void;
}

const EMBER = new Color("#ff7a1a");
const EMBER_HOT = new Color("#ffd2a1");
const CYAN = new Color("#4fe3ff");
const VIOLET = new Color("#a98bff");

/** The bent path of a filament: a quadratic curve that bows away from the brain's centre. */
function arc(a: V3, b: V3, n: number): V3[] {
  const m = new Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const out = m.length() > 1e-6 ? m.clone().normalize() : new Vector3(0, 1, 0);
  const c = m.clone().add(out.multiplyScalar(len * 0.28));
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push([
      u * u * a[0] + 2 * u * t * c.x + t * t * b[0],
      u * u * a[1] + 2 * u * t * c.y + t * t * b[1],
      u * u * a[2] + 2 * u * t * c.z + t * t * b[2],
    ]);
  }
  return pts;
}

function softDot(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.22, "rgba(255,255,255,0.7)");
    g.addColorStop(0.55, "rgba(255,255,255,0.18)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

/** A shader uniform, typed (three's uniforms map is a loose record). */
function uni(m: ShaderMaterial, key: string): { value: number } {
  return m.uniforms[key] as { value: number };
}

export function createCoreGL(opts: CoreGLOptions): CoreGL {
  const { host } = opts;
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor("#000000", 1);
  const canvas = renderer.domElement;
  canvas.className = "core-canvas core-canvas--gl";
  canvas.setAttribute("aria-hidden", "true");

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.005, 10);
  const span = Math.max(opts.spanH, opts.spanV);
  const brain = new Group();
  scene.add(brain);
  const dot = softDot();

  // 1. The brain: real surface points; nearer ones brighter and whiter, far ones fade into fog.
  const n = opts.points.length;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  opts.points.forEach((p, i) => {
    pos.set(p, i * 3);
    seed[i] = Math.random();
  });
  const cloudGeo = new BufferGeometry();
  cloudGeo.setAttribute("position", new BufferAttribute(pos, 3));
  cloudGeo.setAttribute("aSeed", new BufferAttribute(seed, 1));
  const cloudMat = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBreath: { value: 0 },
      uSize: { value: 1.7 * dpr },
      uRef: { value: 1 },
      uSpan: { value: span },
      uNear: { value: new Color("#d9f4ff") },
      uFar: { value: new Color("#1d5b8a") },
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime, uBreath, uSize, uRef, uSpan;
      varying float vNear;
      varying float vTwinkle;
      void main() {
        vec3 p = position * (1.0 + 0.014 * uBreath);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vNear = clamp((uRef + uSpan - d) / (2.0 * uSpan), 0.0, 1.0);
        vTwinkle = 0.75 + 0.25 * sin(uTime * (0.6 + aSeed * 1.4) + aSeed * 40.0);
        gl_PointSize = uSize * (uRef / d) * (0.7 + 0.6 * vNear);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uNear, uFar;
      varying float vNear;
      varying float vTwinkle;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.0, r);
        vec3 col = mix(uFar, uNear, vNear);
        gl_FragColor = vec4(col * a * (0.07 + 0.42 * vNear * vNear) * vTwinkle, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  brain.add(new Points(cloudGeo, cloudMat));

  // 2. Filaments: arcs between nodes. Light flows along connected ones; planned ones are dashed.
  const SEG = 40;
  const fPos: number[] = [];
  const fU: number[] = [];
  const fSeed: number[] = [];
  const fPlan: number[] = [];
  const arcs: { a: V3; b: V3; pts: V3[] }[] = [];
  opts.links.forEach((l, k) => {
    const pts = arc(l.a, l.b, SEG);
    arcs.push({ a: l.a, b: l.b, pts });
    const s = (k * 0.618) % 1;
    for (let i = 1; i < pts.length; i++) {
      for (const j of [i - 1, i]) {
        fPos.push(...(pts[j] as V3));
        fU.push(j / SEG);
        fSeed.push(s);
        fPlan.push(l.planned ? 1 : 0);
      }
    }
  });
  const filGeo = new BufferGeometry();
  filGeo.setAttribute("position", new BufferAttribute(new Float32Array(fPos), 3));
  filGeo.setAttribute("aU", new BufferAttribute(new Float32Array(fU), 1));
  filGeo.setAttribute("aSeed", new BufferAttribute(new Float32Array(fSeed), 1));
  filGeo.setAttribute("aPlanned", new BufferAttribute(new Float32Array(fPlan), 1));
  const filMat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFlow: { value: 1 }, uColor: { value: CYAN.clone() } },
    vertexShader: `
      attribute float aU, aSeed, aPlanned;
      varying float vU, vSeed, vPlanned;
      void main() {
        vU = aU; vSeed = aSeed; vPlanned = aPlanned;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime, uFlow;
      uniform vec3 uColor;
      varying float vU, vSeed, vPlanned;
      void main() {
        if (vPlanned > 0.5) {
          float dash = step(0.5, fract(vU * 14.0));
          gl_FragColor = vec4(vec3(0.55, 0.6, 0.7) * 0.16 * dash, 1.0);
          return;
        }
        float head = fract(vU * 1.5 - uTime * 0.22 + vSeed);
        float flow = pow(head, 10.0) * uFlow;
        gl_FragColor = vec4(uColor * (0.14 + 1.1 * flow), 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  brain.add(new LineSegments(filGeo, filMat));

  // 3. The ember: a white-hot centre, an orange halo and a wide faint glow.
  const ember = new Group();
  const layers = [
    { color: EMBER_HOT, size: 0.11, opacity: 0.95 },
    { color: EMBER, size: 0.32, opacity: 0.7 },
    { color: new Color("#ff5310"), size: 0.85, opacity: 0.16 },
  ].map((l) => {
    const s = new Sprite(
      new SpriteMaterial({
        map: dot,
        color: l.color,
        transparent: true,
        opacity: l.opacity,
        depthWrite: false,
        depthTest: false,
        blending: AdditiveBlending,
      }),
    );
    s.userData = l;
    ember.add(s);
    return s;
  });
  if (opts.core) ember.position.set(...opts.core);
  ember.visible = !!opts.core;
  brain.add(ember);

  // 4. HUD rings around the brain, tilted, turning slowly; ticks every 6° and 30°.
  const rings: { g: Group; speed: number }[] = [];
  const RINGS = [
    { r: 1.04, tiltX: 0.1, tiltZ: 0.4, speed: (Math.PI * 2) / 60, color: EMBER, opacity: 0.42 },
    { r: 1.14, tiltX: -0.22, tiltZ: 0.55, speed: -(Math.PI * 2) / 90, color: CYAN, opacity: 0.26 },
    { r: 1.24, tiltX: 0.28, tiltZ: 0.3, speed: (Math.PI * 2) / 45, color: VIOLET, opacity: 0.22 },
  ];
  for (const def of RINGS) {
    const g = new Group();
    const r = def.r * span;
    const circle: number[] = [];
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      circle.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
    const cg = new BufferGeometry();
    cg.setAttribute("position", new BufferAttribute(new Float32Array(circle), 3));
    const mat = new LineBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: def.opacity,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    g.add(new LineLoop(cg, mat));
    const ticks: number[] = [];
    for (let d = 0; d < 360; d += 6) {
      const a = (d * Math.PI) / 180;
      const len = d % 30 === 0 ? 0.07 : 0.03;
      const r0 = r * (1 - len * 0.5);
      const r1 = r * (1 + len * 0.5);
      ticks.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, 0, Math.sin(a) * r1);
    }
    // A brighter 40° arc: the ring's "reading head".
    for (let d = 0; d < 40; d += 2) {
      const a0 = (d * Math.PI) / 180;
      const a1 = ((d + 2) * Math.PI) / 180;
      ticks.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r);
    }
    const tg = new BufferGeometry();
    tg.setAttribute("position", new BufferAttribute(new Float32Array(ticks), 3));
    g.add(new LineSegments(tg, mat.clone()));
    g.rotation.set(def.tiltX, 0, def.tiltZ);
    scene.add(g);
    rings.push({ g, speed: def.speed });
  }

  // 5. Drifting particles in a shell around the brain.
  const PN = 240;
  const pp = new Float32Array(PN * 3);
  const ps = new Float32Array(PN);
  for (let i = 0; i < PN; i++) {
    const u = Math.random() * 2 - 1;
    const t = Math.random() * Math.PI * 2;
    const rad = span * (0.9 + Math.random() * 0.75);
    const k = Math.sqrt(1 - u * u);
    pp.set([Math.cos(t) * k * rad, u * rad * 0.8, Math.sin(t) * k * rad], i * 3);
    ps[i] = Math.random();
  }
  const partGeo = new BufferGeometry();
  partGeo.setAttribute("position", new BufferAttribute(pp, 3));
  partGeo.setAttribute("aSeed", new BufferAttribute(ps, 1));
  const partMat = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSize: { value: 1.6 * dpr }, uAmp: { value: span * 0.06 } },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime, uSize, uAmp;
      varying float vA;
      void main() {
        vec3 p = position + uAmp * vec3(sin(uTime * 0.21 + aSeed * 31.0), sin(uTime * 0.17 + aSeed * 17.0), cos(uTime * 0.19 + aSeed * 23.0));
        vA = 0.35 + 0.65 * fract(aSeed * 7.0);
        gl_PointSize = uSize;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        gl_FragColor = vec4(vec3(0.6, 0.85, 1.0) * smoothstep(0.5, 0.0, r) * 0.35 * vA, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  scene.add(new Points(partGeo, partMat));

  // 6. Pulses (comets along filaments) and 7. ripples from the ember.
  const pulseMat = () =>
    new SpriteMaterial({
      map: dot,
      color: CYAN,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
    });
  const TRAIL = 6;
  const comets: { pts: V3[]; start: number; still: boolean; sprites: Sprite[] }[] = [];
  const spritePool: Sprite[] = [];
  const takeSprite = () => {
    const s = spritePool.pop() ?? new Sprite(pulseMat());
    s.visible = true;
    brain.add(s);
    return s;
  };
  const ripples: { m: Mesh; start: number }[] = [];
  const rippleGeo = new RingGeometry(0.96, 1, 96);

  // Bloom: only bright things (the ember, pulses, flowing light) pass the threshold.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(256, 256), 1.5, 0.5, 0.55);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let w = 0;
  let h = 0;
  function resize(): void {
    w = host.clientWidth || 300;
    h = host.clientHeight || 200;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    // Fit the rings across and the brain top to bottom.
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const needH = (1.2 * span) / camera.aspect;
    const needV = opts.spanV * 1.4;
    const d = Math.max(needH, needV) / tan;
    camera.position.set(d, span * 0.12, 0);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    uni(cloudMat, "uRef").value = d;
  }
  resize();

  const tmp = new Vector3();
  function along(pts: V3[], t: number): V3 {
    const x = Math.max(0, Math.min(1, t)) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(x));
    const f = x - i;
    const a = pts[i] as V3;
    const b = pts[i + 1] as V3;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }

  return {
    canvas,
    project(p) {
      brain.updateMatrixWorld();
      tmp.set(...p).applyMatrix4(brain.matrixWorld);
      const view = tmp.clone().applyMatrix4(camera.matrixWorldInverse);
      tmp.project(camera);
      const dist = camera.position.length();
      return [((tmp.x + 1) / 2) * w, ((1 - tmp.y) / 2) * h, (-view.z - dist) / span];
    },
    render(now, turn, busy, still) {
      const t = now / 1000;
      brain.rotation.y = turn;
      const breath = still ? 0 : Math.sin((t * Math.PI * 2) / 4.2);
      uni(cloudMat, "uTime").value = still ? 0 : t;
      uni(cloudMat, "uBreath").value = breath;
      uni(filMat, "uTime").value = still ? 0 : t;
      uni(filMat, "uFlow").value = still ? 0 : 0.55 + 0.45 * busy;
      uni(partMat, "uTime").value = still ? 0 : t;
      for (const r of rings) r.g.rotation.y = still ? 0 : t * r.speed;
      const k = 1 + 0.08 * breath + 0.45 * busy;
      for (const s of layers) {
        const l = s.userData as { size: number; opacity: number };
        s.scale.setScalar(l.size * span * k);
        (s.material as SpriteMaterial).opacity = l.opacity * (0.75 + 0.25 * busy);
      }
      // Comets: a head with a short tail; in reduced motion the whole path glows briefly.
      for (let i = comets.length - 1; i >= 0; i--) {
        const c = comets[i] as (typeof comets)[number];
        const age = (now - c.start) / (c.still ? 900 : 750);
        if (age > 1) {
          for (const s of c.sprites) {
            s.visible = false;
            brain.remove(s);
            spritePool.push(s);
          }
          comets.splice(i, 1);
          continue;
        }
        c.sprites.forEach((s, j) => {
          const at = c.still ? j / (c.sprites.length - 1) : age - j * 0.035;
          s.position.set(...along(c.pts, at));
          const fade = c.still ? 1 - age : Math.min(1, (1 - age) * 4) * (1 - j / c.sprites.length);
          (s.material as SpriteMaterial).opacity = at < 0 ? 0 : fade * 0.95;
          s.scale.setScalar(span * (j === 0 ? 0.11 : 0.07));
        });
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i] as (typeof ripples)[number];
        const age = (now - r.start) / 1300;
        if (age > 1) {
          ember.remove(r.m);
          (r.m.material as MeshBasicMaterial).dispose();
          ripples.splice(i, 1);
          continue;
        }
        r.m.quaternion.copy(camera.quaternion);
        r.m.scale.setScalar(span * (0.06 + age * 0.55));
        (r.m.material as MeshBasicMaterial).opacity = (1 - age) * 0.6;
      }
      composer.render();
    },
    pulse(a, b, still) {
      const same = (p: V3, q: V3) => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
      const fwd = arcs.find((x) => same(x.a, a) && same(x.b, b));
      const back = arcs.find((x) => same(x.a, b) && same(x.b, a));
      const pts = fwd ? fwd.pts : back ? [...back.pts].reverse() : arc(a, b, SEG);
      if (comets.length > 30) {
        const old = comets.shift();
        for (const s of old?.sprites ?? []) {
          brain.remove(s);
          spritePool.push(s);
        }
      }
      const sprites = Array.from({ length: still ? 8 : TRAIL }, takeSprite);
      comets.push({ pts, start: performance.now(), still, sprites });
    },
    ripple() {
      if (ripples.length >= 6) return;
      const m = new Mesh(
        rippleGeo,
        new MeshBasicMaterial({
          color: EMBER,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          depthTest: false,
          blending: AdditiveBlending,
        }),
      );
      ember.add(m);
      ripples.push({ m, start: performance.now() });
    },
    busy() {
      return comets.length > 0 || ripples.length > 0;
    },
    resize,
    dispose() {
      composer.dispose();
      renderer.dispose();
      for (const g of [cloudGeo, filGeo, partGeo, rippleGeo]) g.dispose();
      dot.dispose();
      canvas.remove();
    },
  };
}
