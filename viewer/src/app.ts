import type { Body3D, Layer, LayerLook, Manifest, Part } from "./body3d.js";
import { type LineChart, lineChart } from "./charts.js";
import { type Adapter, type ChatPanel, createChat, sessionToken } from "./chat.js";
import { type Action, parseCommand, targetScore } from "./command.js";
import {
  type BrainCore,
  type CoreNode,
  createBrainCore,
  STATUS_WORD as NODE_WORD,
  NODES,
  nodeFor,
  REGIONS,
  setNodeStatus,
} from "./core.js";
import { createOverview, type Overview } from "./overview.js";
import { type Floating, makeFloating, perFrame } from "./panels.js";
import { RINGS, ringsFor } from "./rings.js";
import { Ring } from "./scheduler.js";

type Direction = "afferent" | "efferent" | "internal";
type Color = "green" | "blue" | "amber" | "red" | "gray";
type View = "map" | "overview" | "organs" | "signals";

interface Organ {
  id: string;
  biology: string;
  label: string;
  purpose: string;
  anatomy: string[];
  site: string;
}
interface Edge {
  id: string;
  from: string;
  to: string;
  direction: Direction;
  nerves: string[];
}
interface BodyMap {
  organs: Organ[];
  edges: Edge[];
  project?: string;
  /** The local account name, for the avatar's initials. */
  user?: string;
}
interface Routed {
  id: string;
  ts: string;
  nerve: string;
  source: string;
  organ: string;
  edges: string[];
  summary: string;
  payload?: Record<string, unknown>;
}
interface Verdict {
  color: Color;
  reason: string;
}

const SVG = "http://www.w3.org/2000/svg";
const STATUS_WORD: Record<Color, string> = {
  green: "active",
  blue: "idle",
  amber: "warning",
  red: "failing",
  gray: "no data",
};
const STATUS_GLYPH: Record<Color, string> = {
  green: "●",
  blue: "●",
  amber: "◐",
  red: "✕",
  gray: "○",
};
const MINUTE = 60_000;
const ALERT = "#ff4d5e";
const STRIP_MINUTES = 30;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; text?: string } = {},
  ...children: (Node | string)[]
) {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  el.append(...children);
  return el;
}

const state = {
  map: undefined as BodyMap | undefined,
  health: {} as Record<string, Verdict>,
  selected: undefined as string | undefined,
  returnFocus: undefined as HTMLElement | SVGElement | undefined,
  view: "map" as View,
  nerveFilter: undefined as string | undefined,
  paused: false,
  signals: new Ring<Routed>(5000),
  count: 0,
  connected: false,
  motion: !reducedMotion.matches,
  part: undefined as Part | undefined,
  coreNode: undefined as string | undefined,
};

/** The 3D body, once the model has loaded; undefined before that or without WebGL. */
let body: Body3D | undefined;
let manifest: Manifest | undefined;
/** Organ id → the model parts it lives in, and part id → organ id (most specific wins). */
const organParts = new Map<string, string[]>();
const partOrgan = new Map<string, string>();
const anchors = new Map<string, [number, number, number]>();

// ---------- helpers over real data ----------

function organById(id: string): Organ | undefined {
  return state.map?.organs.find((o) => o.id === id);
}
function verdict(id: string): Verdict {
  if (!state.connected) return { color: "gray", reason: "disconnected" };
  return state.health[id] ?? { color: "gray", reason: "no data yet" };
}
function organName(o: Organ): string {
  return `${o.biology}, ${o.label}`;
}
function allSignals(filter?: (s: Routed) => boolean): Routed[] {
  return state.signals.newest(state.signals.size, filter);
}
function within(ms: number): (s: Routed) => boolean {
  const since = Date.now() - ms;
  return (s) => Date.parse(s.ts) >= since;
}
function time(ts: string): string {
  return new Date(ts).toLocaleTimeString([], { hour12: false });
}
function ago(ts: string): string {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(ts)) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `at ${time(ts)}`;
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------- body map ----------

function glyph(color: Color): SVGElement {
  const g = svgEl("g", { class: "organ-glyph", "aria-hidden": "true" });
  const fill = `var(--health-${color})`;
  if (color === "red") {
    g.append(
      svgEl("line", { x1: -9, y1: -9, x2: 9, y2: 9, stroke: fill, "stroke-width": 4 }),
      svgEl("line", { x1: 9, y1: -9, x2: -9, y2: 9, stroke: fill, "stroke-width": 4 }),
    );
  } else if (color === "amber") {
    g.append(
      svgEl("circle", { r: 10, fill: "none", stroke: fill, "stroke-width": 3 }),
      svgEl("path", { d: "M 0 -10 A 10 10 0 0 0 0 10 Z", fill }),
    );
  } else if (color === "gray") {
    g.append(svgEl("circle", { r: 10, fill: "none", stroke: fill, "stroke-width": 3 }));
  } else if (color === "blue") {
    // Idle: a small dot, so it differs from active by shape as well as colour.
    g.append(svgEl("circle", { r: 5, fill }));
  } else {
    g.append(svgEl("circle", { r: 10, fill }));
  }
  return g;
}

// ---------- 3D anatomy stage ----------

const LAYER_NAMES: Record<Layer, string> = {
  skeleton: "Skeleton",
  nerves: "Nerves",
  vessels: "Vessels",
  brain: "Brain",
  organs: "Organs",
  skin: "Skin",
};
/** Health tints on the anatomy. Idle and no-data keep the normal look; the label glyph still says it. */
const TINT: Partial<Record<Color, string>> = {
  green: "#4be08a",
  amber: "#ffb547",
  red: "#ff5c5c",
};

let keysReturn: HTMLElement | undefined;

function stageMessage(text: string, opts: { progress?: number; retry?: boolean } = {}): void {
  $<HTMLElement>("loader").hidden = false;
  const pct = opts.progress === undefined ? "" : ` (${Math.round(opts.progress * 100)}%)`;
  $<HTMLElement>("loader-text").textContent = text + pct;
  const bar = $<HTMLProgressElement>("loader-bar");
  bar.hidden = opts.progress === undefined;
  if (opts.progress !== undefined) bar.value = opts.progress;
  $<HTMLElement>("loader-retry").hidden = !opts.retry;
  $<HTMLElement>("loader-organs").hidden = !opts.retry;
}

const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

/** Tick a start-up step in the loader with what really happened (no fake progress). */
function bootStep(step: string, text: string): void {
  const li = document.querySelector<HTMLElement>(`#boot [data-step="${step}"]`);
  if (!li || li.classList.contains("is-done")) return;
  li.classList.add("is-done");
  li.textContent = text;
}

/** Polls the server until the model is downloaded and verified, then loads it. */
async function loadAnatomy(): Promise<void> {
  const probe = document.createElement("canvas");
  if (!probe.getContext("webgl2") && !probe.getContext("webgl")) {
    stageMessage(
      "The 3D body needs WebGL, which this browser has turned off or doesn't support. The Organs and Signals views still work.",
      { retry: false },
    );
    $<HTMLElement>("loader-organs").hidden = false;
    return;
  }
  for (;;) {
    let s: {
      state: string;
      received?: number;
      total?: number;
      error?: string;
      retryable?: boolean;
    };
    try {
      s = (await (await fetch("/api/anatomy")).json()) as typeof s;
    } catch {
      stageMessage("Can't reach nervo view. Retrying…");
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    if (s.state === "ready") {
      bootStep("model", "Anatomy model ready (BodyParts3D, checksum verified on download)");
      break;
    }
    if (s.state === "error") {
      stageMessage(`The anatomy model isn't available: ${s.error ?? "unknown error"}`, {
        retry: s.retryable === true,
      });
      return;
    }
    if (s.state === "downloading" && s.total) {
      stageMessage(
        `Downloading the anatomy model (first run only): ${mb(s.received ?? 0)} of ${mb(s.total)}`,
        { progress: (s.received ?? 0) / s.total },
      );
    } else stageMessage("Checking the anatomy model…");
    await new Promise((r) => setTimeout(r, 400));
  }
  stageMessage("Loading the anatomy model…", { progress: 0 });
  try {
    manifest = (await (await fetch("/anatomy/manifest.json")).json()) as Manifest;
    resolveOrgans(manifest);
    // ?lod=low forces the light model; ?lod=default forces full quality (no speed check).
    const lod = new URLSearchParams(location.search).get("lod");
    await showBody(lod === "low" ? "low" : "default", lod === "default");
  } catch (e) {
    stageMessage(
      `The 3D body couldn't start: ${e instanceof Error ? e.message : String(e)}. The Organs and Signals views still work.`,
      { retry: true },
    );
  }
}

async function showBody(lod: "default" | "low", forced = false): Promise<void> {
  if (!manifest) return;
  const mod = (await import("./body3d.js")) as typeof import("./body3d.js");
  const { createBody3D } = mod;
  coreGL = mod.createCoreGL;
  body?.dispose();
  body = await createBody3D({
    host: $<HTMLElement>("body3d"),
    glbUrl: `/anatomy/body-${lod}.glb`,
    manifest,
    reducedMotion: () => !state.motion,
    onProgress: (loaded, total) => {
      if (total > 0)
        stageMessage(`Loading the anatomy model: ${mb(loaded)} of ${mb(total)}`, {
          progress: loaded / total,
        });
    },
    onHover: hoverPart,
    onPick: (part) => {
      if (part) openPart(part);
    },
    onFrame: placeLabels,
  });
  if (lod === "default" && !forced) {
    const ms = await body.benchmark(20);
    if (ms > 40) {
      stageMessage("This computer draws the full model slowly, so the lighter model is loading…");
      await showBody("low");
      return;
    }
  }
  // Still slow on the light model: drop the glow pass and the flowing light, keep everything else.
  slowMachine = lod === "low" && !forced && (await body.benchmark(10)) > 40;
  applyPower();
  const loaded = body;
  defaults = Object.fromEntries(
    (Object.keys(LAYER_NAMES) as Layer[]).map((l) => [l, loaded.layer(l)]),
  );
  alerted.clear();
  bootStep("body", `Body built: ${manifest.parts.length.toLocaleString()} parts`);
  bootStep(
    "nerves",
    `Nerve network: ${body.nerves.nerves.length} paths, ${body.nerves.twigs.length.toLocaleString()} branches (approximate)`,
  );
  $<HTMLElement>("loader").hidden = true;
  $<HTMLFieldSetElement>("layers").disabled = false;
  body.canvas.tabIndex = 0;
  body.canvas.setAttribute("role", "img");
  body.canvas.setAttribute(
    "aria-label",
    "3D anatomy. Arrow keys turn it, plus and minus zoom, 0 resets. Search (Ctrl K) jumps to any part.",
  );
  body.canvas.addEventListener("keydown", stageKeys);
  const lensOpen = !$<HTMLElement>("lens").hidden;
  body.setInset(lensOpen ? 312 : 0);
  $<HTMLElement>("stage3d").classList.toggle("has-lens", lensOpen);
  renderLayers();
  renderLabels();
  renderHealth();
  applyRings();
  showCore();
  const hero = new URLSearchParams(location.hash.slice(1)).get("preset") === "hero";
  if (!hero) setLook(look);
  if (state.selected) focusOrgan(state.selected);
  else if (hero) heroPreset();
}

function resolveOrgans(m: Manifest): void {
  const groups = new Map(m.groups.map((g) => [g.id, g.parts]));
  const known = new Set(m.parts.map((p) => p.id));
  organParts.clear();
  partOrgan.clear();
  anchors.clear();
  for (const o of state.map?.organs ?? []) {
    const ids = [...new Set(o.anatomy.flatMap((a) => groups.get(a) ?? (known.has(a) ? [a] : [])))];
    organParts.set(o.id, ids);
  }
  // Bigger regions first, so a part inside a smaller one (hippocampus in a hemisphere) goes to the smaller.
  const order = [...organParts.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [organ, ids] of order) for (const id of ids) partOrgan.set(id, organ);
  const byId = new Map(m.parts.map((p) => [p.id, p]));
  for (const [organ, ids] of organParts) {
    const mine = ids.filter((id) => partOrgan.get(id) === organ);
    const pts = mine.map((id) => byId.get(id)?.center).filter((c) => c !== undefined);
    if (pts.length === 0) continue;
    const avg = [0, 1, 2].map((k) => pts.reduce((n, p) => n + (p[k] ?? 0), 0) / pts.length);
    anchors.set(organ, avg as [number, number, number]);
  }
}

function renderLayers(): void {
  const rows = $<HTMLElement>("layer-rows");
  rows.replaceChildren();
  const b = body;
  if (!b) return;
  // The figure draws two layers: its filaments (from the skin) and, optionally, the bones.
  const shown = look === "figure" ? FIGURE_LAYERS : (Object.keys(LAYER_NAMES) as Layer[]);
  for (const layer of shown) {
    const name =
      look === "figure" ? (FIGURE_LAYER_NAMES[layer] ?? LAYER_NAMES[layer]) : LAYER_NAMES[layer];
    const current = b.layer(layer);
    const box = h("input");
    box.id = `layer-${layer}`;
    box.type = "checkbox";
    box.checked = current.visible;
    const range = h("input", { class: "layer-range" });
    range.id = `opacity-${layer}`;
    range.type = "range";
    range.min = "0";
    range.max = "100";
    range.value = String(Math.round(current.opacity * 100));
    range.setAttribute(
      "aria-label",
      `${name} ${look === "figure" && layer === "skin" ? "brightness" : "opacity"}`,
    );
    box.addEventListener("change", () => b.setLayer(layer, { visible: box.checked }));
    range.addEventListener("input", () =>
      b.setLayer(layer, { opacity: Number(range.value) / 100, visible: true }),
    );
    range.addEventListener("change", () => {
      box.checked = true;
    });
    const label = h("label", { class: "check" }, box, ` ${name}`);
    rows.append(h("div", { class: "layer-row" }, label, range));
  }
  if (look === "figure")
    rows.append(
      h("p", {
        class: "lens-hint",
        text: "Nerves, vessels, brain and organs are in the Anatomy X-ray and Nerve focus looks.",
      }),
    );
}
const FIGURE_LAYERS: Layer[] = ["skin", "skeleton"];
const FIGURE_LAYER_NAMES: Partial<Record<Layer, string>> = { skin: "Filaments", skeleton: "Bones" };

// ---------- looks: x-ray, nerve focus, point cloud ----------

type Look = "figure" | "xray" | "nerves" | "points";
/** The figure is the default look (round 4 brief); the anatomy looks are optional modes. */
let look: Look = "figure";
let defaults: Partial<Record<Layer, LayerLook>> = {};
/** Nerve focus: bones and skin very dim, nerves and vessels bright. */
const NERVE_FOCUS: Partial<Record<Layer, Partial<LayerLook>>> = {
  skeleton: { opacity: 0.12, rim: 0.35, visible: true },
  skin: { opacity: 0.12, visible: true },
  brain: { opacity: 0.45, visible: true },
  vessels: { opacity: 0.55, base: 0.2, rim: 1, visible: true },
  nerves: { opacity: 1, visible: true },
  organs: { visible: false },
};
/** Figure: bones off by default (a toggle in the lens); the other layers are not drawn. */
const FIGURE: Partial<Record<Layer, Partial<LayerLook>>> = {
  skeleton: { visible: false },
};
/** The README hero: head to waist, bones faint, nerves, vessels and brain glowing. */
const HERO: Partial<Record<Layer, Partial<LayerLook>>> = {
  skeleton: { opacity: 0.06, rim: 0.25, visible: true },
  skin: { opacity: 0.08, visible: true },
  brain: { opacity: 0.75, rim: 1, visible: true },
  vessels: { opacity: 1, base: 0.3, rim: 1, visible: true },
  nerves: { opacity: 1, visible: true },
  organs: { visible: false },
};

/** #preset=hero: the camera preset used for the README screenshots. */
function heroPreset(): void {
  const b = body;
  if (!b) return;
  setLens(false);
  for (const layer of Object.keys(LAYER_NAMES) as Layer[]) {
    const base = defaults[layer];
    if (base) b.setLayer(layer, { ...base, ...HERO[layer] });
  }
  renderLayers();
  b.frame(0.98, 1.76, 0.32);
}

function setLook(next: Look): void {
  look = next;
  const b = body;
  if (!b) return;
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-look]"))
    btn.setAttribute("aria-pressed", String(btn.dataset.look === look));
  const extra = look === "nerves" ? NERVE_FOCUS : look === "figure" ? FIGURE : {};
  for (const layer of Object.keys(LAYER_NAMES) as Layer[]) {
    const base = defaults[layer];
    if (base) b.setLayer(layer, { ...base, ...extra[layer] });
  }
  b.setMode(look === "points" ? "points" : look === "figure" ? "figure" : "xray");
  renderLayers();
  // Labels change layout with the look (one column in the figure): place them now.
  placeLabels();
}

function labelText(o: Organ): string {
  return `${organName(o)}: ${STATUS_WORD[verdict(o.id).color]}, ${verdict(o.id).reason}. Open organ file.`;
}

/** Organ labels: real buttons over the body, so they work with keyboard and screen readers. */
function renderLabels(): void {
  const layer = $<HTMLElement>("organ-labels");
  layer.replaceChildren();
  for (const o of state.map?.organs ?? []) {
    if (!anchors.has(o.id)) continue;
    const btn = h("button", { class: "organ" });
    btn.dataset.id = o.id;
    btn.type = "button";
    const icon = svgEl("svg", {
      class: "organ-icon",
      viewBox: "-12 -12 24 24",
      "aria-hidden": "true",
    });
    btn.append(
      icon,
      h("span", { class: "organ-label", text: o.biology }),
      h("span", { class: "organ-sub", text: o.label }),
    );
    btn.addEventListener("click", () => openOrgan(o.id, btn));
    // The figure look draws a label's leader only while it is hovered or focused.
    const hot = (on: boolean) => {
      hotLabel = on ? o.id : hotLabel === o.id ? undefined : hotLabel;
      placeLabels();
    };
    btn.addEventListener("pointerenter", () => hot(true));
    btn.addEventListener("pointerleave", () => hot(false));
    btn.addEventListener("focus", () => hot(true));
    btn.addEventListener("blur", () => hot(false));
    const ring = RINGS.find((r) => r.organ === o.id);
    if (ring) {
      const dot = h("span", { class: "organ-ring" });
      dot.setAttribute("aria-hidden", "true");
      dot.style.setProperty("--ring", `var(--ring-${ring.color})`);
      btn.querySelector(".organ-label")?.append(dot);
    }
    layer.append(btn);
  }
  placeLabels();
}

/**
 * Labels sit in two columns beside the body, each tied to its place on the
 * anatomy by a leader line, and are pushed apart so they never overlap.
 */
let hotLabel: string | undefined;
// placeLabels runs every drawn frame, so it reads no layout (round 7 B): the stage's size
// comes from a ResizeObserver, each label's width is measured once, and every write is
// skipped when nothing changed.
const stageBox = { w: 0, h: 0, watched: false };
const labelWidth = new WeakMap<HTMLElement, number>();
const labelAt = new WeakMap<HTMLElement, string>();
let leadersKey = "";
function watchStage(stage: HTMLElement): void {
  if (stageBox.watched) return;
  stageBox.watched = true;
  const read = () => {
    stageBox.w = stage.clientWidth;
    stageBox.h = stage.clientHeight;
  };
  read();
  if ("ResizeObserver" in window)
    new ResizeObserver(() => {
      read();
      placeLabels();
    }).observe(stage);
  // Web fonts change label widths once, when they arrive.
  void document.fonts?.ready.then(() => {
    for (const el of document.querySelectorAll<HTMLElement>("#organ-labels .organ"))
      labelWidth.delete(el);
    placeLabels();
  });
}
function widthOf(el: HTMLElement): number {
  let w = labelWidth.get(el);
  if (w === undefined) {
    w = el.offsetWidth;
    if (w > 0) labelWidth.set(el, w);
  }
  return w;
}
function placeLabels(): void {
  if (!body) return;
  const figureLook = look === "figure";
  const stage = $<HTMLElement>("stage3d");
  if (stage.classList.contains("is-figure") !== figureLook)
    stage.classList.toggle("is-figure", figureLook);
  watchStage(stage);
  const w = stageBox.w;
  const h = stageBox.h;
  const lensOpen = !$<HTMLElement>("lens").hidden && w > 900;
  const right = lensOpen ? w - 312 : w;
  const items: { el: HTMLElement; x: number; y: number; side: -1 | 1; ly: number }[] = [];
  const centre = body.project([0, 1, 0])?.x ?? right / 2;
  for (const el of document.querySelectorAll<HTMLElement>("#organ-labels .organ")) {
    const at = anchors.get(el.dataset.id ?? "");
    const p = at ? body.project(at) : undefined;
    const inside = !!p && p.x >= 0 && p.x <= right && p.y >= 0 && p.y <= h;
    if (el.hidden === inside) el.hidden = !inside;
    if (p && inside) items.push({ el, x: p.x, y: p.y, side: p.x < centre ? -1 : 1, ly: p.y });
  }
  const gap = 46;
  const top = 72; // below the notch
  const bottom = () => h - 120; // above the bottom bar
  const fits = () => Math.floor((bottom() - top) / gap) + 1;
  const lefts = items.filter((i) => i.side < 0);
  // The figure: one column on the right (ring nodes mark the organs on the body), so no
  // label sits across the open arms.
  if ((figureLook || lefts.length > fits()) && items.length <= fits())
    for (const i of lefts) i.side = 1;
  for (const side of [-1, 1] as const) {
    const col = items.filter((i) => i.side === side).sort((a, b) => a.y - b.y);
    let next = top;
    for (const i of col) {
      i.ly = Math.max(i.y, next);
      next = i.ly + gap;
    }
    // If the column ran off the bottom, push it back up.
    let limit = bottom();
    for (const i of col.reverse()) {
      i.ly = Math.min(i.ly, limit);
      limit = i.ly - gap;
    }
  }
  // Columns start clear of the outermost anchor on each side.
  const leftEdge = Math.min(centre - 120, ...items.filter((i) => i.side < 0).map((i) => i.x));
  const rightEdge = Math.max(centre + 120, ...items.filter((i) => i.side > 0).map((i) => i.x));
  const lines: string[] = [];
  for (const i of items) {
    const iw = widthOf(i.el);
    const lx =
      i.side < 0 ? Math.max(12, leftEdge - 48 - iw) : Math.min(right - iw - 12, rightEdge + 48);
    const t = `translate(${lx.toFixed(1)}px, ${i.ly.toFixed(1)}px)`;
    if (labelAt.get(i.el) !== t) {
      labelAt.set(i.el, t);
      i.el.style.transform = t;
    }
    const left = i.side < 0;
    if (i.el.classList.contains("organ--left") !== left) i.el.classList.toggle("organ--left", left);
    if (figureLook && i.el.dataset.id !== hotLabel) continue;
    const ex = left ? lx + iw + 4 : lx - 4;
    lines.push(`${i.x.toFixed(1)},${i.y.toFixed(1)} ${ex.toFixed(1)},${i.ly.toFixed(1)}`);
  }
  // Leaders change only when one is shown or moves: no DOM work otherwise.
  const key = lines.join("|");
  if (key === leadersKey) return;
  leadersKey = key;
  $<SVGSVGElement>("organ-leaders").replaceChildren(
    ...lines.flatMap((pts) => {
      const [x, y] = (pts.split(" ")[0] ?? "0,0").split(",");
      return [
        svgEl("polyline", { class: "organ-leader", points: pts }),
        svgEl("circle", { class: "organ-dot", cx: x ?? "0", cy: y ?? "0", r: 3 }),
      ];
    }),
  );
}

/**
 * Writes text only when it changed: replacing a text node, even with the same words,
 * makes the browser lay the page out again (round 7 B, seen in traces).
 */
function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/** Sets an attribute only when it changed (each write restyles the element). */
function setAttr(el: Element, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function hoverPart(part: Part | undefined, x: number, y: number): void {
  const tip = $<HTMLElement>("hover-label");
  if (!part) {
    if (!tip.hidden) tip.hidden = true;
    return;
  }
  const organ = organById(partOrgan.get(part.id) ?? "");
  setText(
    tip,
    organ
      ? `${part.name} · ${organ.biology}, ${organ.label}`
      : part.generated
        ? `${part.name} · approximate path`
        : part.name,
  );
  tip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
  if (tip.hidden) tip.hidden = false;
}

function stageKeys(ev: KeyboardEvent): void {
  if (!body) return;
  const step = ev.shiftKey ? 0.35 : 0.12;
  const keys: Record<string, () => void> = {
    ArrowLeft: () => body?.orbit(-step, 0),
    ArrowRight: () => body?.orbit(step, 0),
    ArrowUp: () => body?.orbit(0, -step),
    ArrowDown: () => body?.orbit(0, step),
    "+": () => body?.zoom(0.8),
    "=": () => body?.zoom(0.8),
    "-": () => body?.zoom(1.25),
    "0": () => body?.reset(),
    Home: () => body?.reset(),
  };
  const run = keys[ev.key];
  if (!run) return;
  ev.preventDefault();
  ev.stopPropagation();
  run();
}

function focusOrgan(id: string): void {
  const ids = organParts.get(id) ?? [];
  if (body && ids.length > 0) body.focus(ids.filter((p) => partOrgan.get(p) === id));
}

/** A picked or searched part: its organ's file when it maps to one, otherwise a part file. */
function openPart(part: Part, from?: HTMLElement): void {
  // The brain on the figure opens the Brain panel (round 5 C).
  if (part.id === "brain:core") {
    const btn = $<HTMLButtonElement>("brain-open");
    if ($<HTMLElement>("core").hidden) togglePop(btn, $<HTMLElement>("core"), true);
    return;
  }
  // Rings and orbs on the figure: a ring opens its organ (or the page it stands for).
  if (part.id.startsWith("ring:") || part.id.startsWith("orb:")) {
    const def = RINGS.find((r) => `ring:${r.id}` === part.id);
    if (def?.organ) openOrgan(def.organ, from);
    else if (def?.opens === "signals") setView("signals");
    else if (def?.opens === "chat") chat?.open($<HTMLElement>("chat-open"));
    // Planned rings and orbs open nothing: the hover label already says they aren't built yet.
    return;
  }
  const organ = partOrgan.get(part.id);
  state.part = part;
  state.coreNode = undefined;
  if (organ) {
    openOrgan(organ, from, false);
  } else {
    state.selected = undefined;
    state.returnFocus = from;
    for (const g of document.querySelectorAll(".organ")) g.classList.remove("is-selected");
    chat?.close();
    $<HTMLElement>("drawer").hidden = false;
    renderDrawer();
    $<HTMLElement>("drawer-title").focus();
  }
  body?.focus([part.id]);
}

/** Nervo links whose pulses travel along a generated nerve. */
function linksOn(nerveId: string): Edge[] {
  const b = body;
  if (!b || !state.map) return [];
  return state.map.edges.filter((e) =>
    b.nerves.route(e.from, e.to)?.nerves.includes(nerveId.replace(/^nerve:/, "")),
  );
}

function renderNerveDrawer(part: Part): void {
  const g = part.generated;
  $<HTMLElement>("drawer-title").textContent = part.name;
  $<HTMLElement>("drawer-sub").textContent =
    `Nerve · approximate path${g?.side ? ` · ${g.side}` : ""}`;
  const links = linksOn(part.id);
  const ids = new Set(links.map((e) => e.id));
  const recent = state.signals.newest(8, (s) => s.edges.some((id) => ids.has(id)));
  const body: Node[] = [h("h3", { text: "In Nervo" })];
  if (links.length === 0) {
    body.push(h("p", { text: "No Nervo link travels this nerve. It is drawn for anatomy only." }));
  } else {
    body.push(
      h("p", { text: "Pulses on these links travel along this nerve:" }),
      h(
        "ul",
        { class: "plain" },
        ...links.map((e) => {
          const a = organById(e.from);
          const b = organById(e.to);
          return h("li", {
            text: `${a?.biology ?? e.from} ↔ ${b?.biology ?? e.to} (${e.nerves.join(", ")})`,
          });
        }),
      ),
      h("h3", { text: "Recent signals on it" }),
      recent.length === 0
        ? h("p", { class: "muted", text: "None yet." })
        : h("ol", { class: "feed-list" }, ...recent.map(signalItem)),
    );
  }
  body.push(
    h("h3", { text: "Source" }),
    h("p", { class: "muted", text: g?.note ?? "" }),
    h("p", {
      class: "muted",
      text: "Landmarks: BodyParts3D, © The Database Center for Life Science, CC BY 4.0.",
    }),
  );
  $<HTMLElement>("drawer-body").replaceChildren(...body);
}

function renderPartDrawer(part: Part): void {
  if (part.generated) {
    renderNerveDrawer(part);
    return;
  }
  $<HTMLElement>("drawer-title").textContent = part.name;
  $<HTMLElement>("drawer-sub").textContent =
    `${part.id} · ${LAYER_NAMES[part.layer]}${part.kind ? ` (${part.kind})` : ""}`;
  $<HTMLElement>("drawer-body").replaceChildren(
    h("h3", { text: "In Nervo" }),
    h("p", {
      text: "Not mapped to a Nervo component. Only the parts named in the Organs list carry live data.",
    }),
    h("h3", { text: "Source" }),
    h("p", {
      class: "muted",
      text: "BodyParts3D, © The Database Center for Life Science, CC BY 4.0. Mesh simplified for the viewer.",
    }),
  );
}

// ---------- brain core ----------

let core: BrainCore | undefined;
/** The light model was still slow: no glow pass and no flowing light. */
let slowMachine = false;
/** The WebGL Brain Core renderer, from the 3D bundle once it has loaded. */
let coreGL: Parameters<typeof createBrainCore>[0]["gl"];

/** Chat adapter → its Brain Core node. */
const ADAPTER_NODES: Record<string, string> = { ollama: "local-llm", echo: "echo-brain" };

/**
 * Asks the hub which chat brains are ready, so their nodes show the truth
 * (CONNECTED, SIMULATED or OFFLINE). Without an answer the nodes keep their
 * defaults: echo simulated, the local model offline.
 */
async function loadBrainStatus(): Promise<void> {
  try {
    const res = await fetch("/api/chat/adapters", {
      headers: { Authorization: `Bearer ${sessionToken()}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { adapters: Adapter[] };
    for (const a of data.adapters) {
      const id = ADAPTER_NODES[a.id];
      if (!id) continue;
      setNodeStatus(id, !a.ready ? "offline" : a.simulated ? "simulated" : "connected", a.detail);
    }
  } catch {
    // The hub is older or busy: keep the defaults.
  }
  try {
    // Limbs exist only when the project has .nervo/ (the audit log lives there).
    const res = await fetch("/api/actions/limbs", {
      headers: { Authorization: `Bearer ${sessionToken()}` },
      signal: AbortSignal.timeout(3000),
    });
    const data = res.ok
      ? ((await res.json()) as { limbs: { id: string }[]; stopped: boolean })
      : undefined;
    const on = data?.limbs.some((l) => l.id === "limb.note") === true && !data.stopped;
    setNodeStatus(
      "notes",
      on ? "connected" : "offline",
      on
        ? "Limbs are on: cards are confirmed by you and logged in .nervo/audit."
        : "Limbs are off here: this project has no .nervo/ folder for the audit log (run nervo init).",
    );
  } catch {
    // Keep it offline.
  }
}

/** The Brain Core panel: the real brain's points, Nervo's parts and planned parts. */
function showCore(): void {
  const b = body;
  if (!b || !manifest) return;
  core?.dispose();
  const anchorsByName = new Map(manifest.parts.map((p) => [p.name, p.center]));
  core = createBrainCore({
    host: $<HTMLElement>("core-stage"),
    points: b.sample("brain", coreGL ? 7000 : 2600),
    gl: coreGL,
    anchors: anchorsByName,
    plannedList: $<HTMLElement>("core-planned"),
    reducedMotion: () => !state.motion,
    onPick: openCoreNode,
  });
  // Built, but closed: the Brain panel opens from the dock (or the brain on the figure).
  bootStep("core", `Brain Core online (${core.renderer === "webgl" ? "WebGL" : "2D"})`);
  // The planned list starts open only where the stage has room for it.
  // In the figure look the planned parts already float as orbs: keep the list folded there.
  $<HTMLDetailsElement>("core-more").open =
    $<HTMLElement>("stage3d").clientHeight >= 700 && look !== "figure";
  renderCoreActivity();
  placeLabels();
}

function renderCoreActivity(): void {
  const perMinute = allSignals(within(MINUTE)).length;
  core?.setActivity(perMinute);
  body?.setMindCore(perMinute / 30);
  setText(
    $<HTMLElement>("core-caption"),
    state.connected
      ? state.signals.newest(1).length === 0
        ? "Idle: no signals yet. Run nervo lint here to send one."
        : perMinute === 0
          ? "Idle: no signals in the last minute."
          : `Working: ${plural(perMinute, "signal")} in the last minute.`
      : "Not connected.",
  );
}

/** Pulses in the Brain Core for a real signal: along its links, and into the event log. */
function pulseCore(s: Routed): void {
  if (!core || !state.map) return;
  for (const id of s.edges) {
    const e = state.map.edges.find((x) => x.id === id);
    const from = e && nodeFor(e.from);
    const to = e && nodeFor(e.to);
    if (from && to && from !== to) core.pulse(from, to);
  }
  const own = nodeFor(s.organ);
  if (own) core.pulse(own, "event-log");
}

function openCoreNode(node: CoreNode, from: HTMLElement): void {
  state.selected = undefined;
  state.part = undefined;
  state.coreNode = node.id;
  state.returnFocus = from;
  for (const g of document.querySelectorAll(".organ")) g.classList.remove("is-selected");
  chat?.close();
  $<HTMLElement>("drawer").hidden = false;
  renderDrawer();
  $<HTMLElement>("drawer-title").focus();
}

function renderCoreDrawer(node: CoreNode): void {
  const region = REGIONS[node.region];
  const planned = node.status === "planned";
  $<HTMLElement>("drawer-title").textContent = node.label;
  $<HTMLElement>("drawer-sub").textContent =
    `Brain core · ${region.shape} ${region.name} · ${NODE_WORD[node.status]}${planned && node.rating ? ` (${node.rating})` : ""}`;
  const mine = (s: Routed) =>
    node.id === "event-log" || node.id === "mind" || node.organs.includes(s.organ);
  const recent = planned ? [] : state.signals.newest(10, mine);
  const statusText: Record<CoreNode["status"], string> = {
    planned: "Planned: not built yet. It is drawn dashed and dim, and it never pulses.",
    connected: "Connected: a real part of Nervo that sends real signals.",
    simulated:
      "Simulated: it runs and sends real signals when used, but it stands in for a real part. Its hatched glyph and every reply say so.",
    offline:
      "Offline: built into Nervo, but not running on this computer, so it never pulses. Reload the page after starting it.",
  };
  $<HTMLElement>("drawer-body").replaceChildren(
    itemGraph(node.label, planned ? () => false : mine),
    h("h3", { text: "What it is" }),
    h("p", { text: node.what }),
    h("h3", { text: "Status" }),
    h("p", { text: statusText[node.status] }),
    ...(node.live ? [h("p", { class: "muted", text: `The hub says: ${node.live}` })] : []),
    h("h3", { text: planned ? "How it will connect" : "How it connects" }),
    h("p", { text: node.how }),
    h("h3", { text: "Licence" }),
    h("p", { text: node.licence }),
    h("h3", { text: "Cost" }),
    h("p", { text: node.cost }),
    h("h3", { text: "Real events" }),
    planned
      ? h("p", { class: "muted", text: "None: it does not exist yet." })
      : recent.length === 0
        ? h("p", { class: "muted", text: "None yet." })
        : h("ol", { class: "feed-list" }, ...recent.map(signalItem)),
  );
}

// ---------- health everywhere ----------

/** Links touching a failing organ turn red along their nerve path. */
const alerted = new Set<string>();
function renderAlerts(): void {
  const b = body;
  if (!b || !state.map) return;
  for (const e of state.map.edges) {
    const red = verdict(e.from).color === "red" || verdict(e.to).color === "red";
    if (red === alerted.has(e.id)) continue;
    b.alert(e.from, e.to, red ? ALERT : undefined);
    if (red) alerted.add(e.id);
    else alerted.delete(e.id);
  }
}

function renderHealth(): void {
  const map = state.map;
  if (!map) return;
  const rows: HTMLTableRowElement[] = [];
  for (const o of map.organs) {
    const v = verdict(o.id);
    const label = document.querySelector<HTMLElement>(`#organ-labels .organ[data-id="${o.id}"]`);
    if (label) {
      label.querySelector(".organ-icon")?.replaceChildren(glyph(v.color));
      label.dataset.health = v.color;
      label.setAttribute("aria-label", labelText(o));
    }
    const mine = (organParts.get(o.id) ?? []).filter((id) => partOrgan.get(id) === o.id);
    body?.mark(mine, TINT[v.color]);
    const btn = h("button", { class: "control", text: o.biology });
    btn.type = "button";
    btn.addEventListener("click", () => openOrgan(o.id, btn));
    rows.push(
      h(
        "tr",
        {},
        h("td", {}, btn),
        h("td", { text: o.label }),
        h("td", {
          class: `health health--${v.color}`,
          text: `${STATUS_GLYPH[v.color]} ${STATUS_WORD[v.color]} (${v.reason})`,
        }),
      ),
    );
  }
  $<HTMLTableSectionElement>("organ-rows").replaceChildren(...rows);
  renderAlerts();
  renderCoreActivity();
  if (state.selected) renderDrawer();
}

// ---------- signals list, counts, time strip ----------

function signalItem(s: Routed): HTMLLIElement {
  return h(
    "li",
    { class: "feed-item" },
    h("span", { class: "feed-time", text: `${time(s.ts)} ` }),
    h("span", { class: "feed-nerve", text: s.nerve }),
    ` · ${s.summary || s.source}`,
  );
}

/** The notch's Activity: the five newest real signals, newest first. */
function renderActivity(): void {
  const items = state.signals.newest(5);
  $<HTMLElement>("activity-empty").hidden = items.length > 0;
  $<HTMLOListElement>("activity-list").replaceChildren(
    ...items.map((s) =>
      h(
        "li",
        { class: "notch-item" },
        h("span", { class: "notch-nerve", text: s.nerve }),
        h("span", { class: "notch-sum", text: s.summary || s.source }),
        h("span", { class: "notch-time", text: ago(s.ts) }),
      ),
    ),
  );
}

function renderSignals(): void {
  renderActivity();
  const f = state.nerveFilter;
  const items = state.signals.newest(100, f ? (s) => s.nerve === f : undefined);
  $<HTMLElement>("feed-empty").hidden = items.length > 0;
  $<HTMLOListElement>("feed-list").replaceChildren(...items.map(signalItem));
  $<HTMLElement>("signals-filter").hidden = !f;
  $<HTMLElement>("signals-filter-text").textContent = f ? `Showing only ${f}` : "";
}

function renderCounts(): void {
  const all = allSignals();
  const by = (nerve: string) => all.filter((s) => s.nerve === nerve);
  const findings = by("lint.finding");
  const sev = (k: string) => findings.filter((s) => s.payload?.severity === k).length;
  const rows: [string, number][] = [
    ["Signals", all.length],
    ["Sessions", by("cc.session.start").length],
    ["Files written", by("cc.file.written").length],
    ["Lint runs", by("lint.summary").length],
    ["Floor findings", sev("floor")],
    ["Reflex findings", sev("reflex")],
    ["MCP calls", by("mcp.call").length],
  ];
  $<HTMLTableSectionElement>("counts-rows").replaceChildren(
    ...rows.map(([k, n]) =>
      h("tr", {}, h("th", { text: k }), h("td", { text: n.toLocaleString() })),
    ),
  );
}

function renderStrip(): void {
  const now = Date.now();
  const buckets = new Array<number>(STRIP_MINUTES).fill(0);
  for (const s of allSignals(within(STRIP_MINUTES * MINUTE))) {
    const i = STRIP_MINUTES - 1 - Math.floor((now - Date.parse(s.ts)) / MINUTE);
    if (i >= 0 && i < STRIP_MINUTES) buckets[i] = (buckets[i] ?? 0) + 1;
  }
  const max = Math.max(1, ...buckets);
  const w = 600 / STRIP_MINUTES;
  const svg = $<SVGSVGElement>("strip");
  svg.replaceChildren(svgEl("line", { class: "strip-axis", x1: 0, y1: 39.5, x2: 600, y2: 39.5 }));
  buckets.forEach((n, i) => {
    if (n === 0) return;
    const bh = Math.max(2, (n / max) * 36);
    svg.append(
      svgEl("rect", {
        class: `strip-bar${i === STRIP_MINUTES - 1 ? " is-recent" : ""}`,
        x: i * w + 2,
        y: 39 - bh,
        width: w - 4,
        height: bh,
      }),
    );
  });
  const total = buckets.reduce((a, b) => a + b, 0);
  const peak = buckets.indexOf(max);
  $<HTMLElement>("strip-summary").textContent =
    total === 0
      ? "No signals in the last 30 minutes."
      : `${plural(total, "signal")} in the last 30 minutes. Busiest minute: ${STRIP_MINUTES - 1 - peak} min ago, with ${max}.`;
}

// ---------- organ file drawer ----------

function openOrgan(id: string, from?: HTMLElement | SVGElement, glideTo = true): void {
  if (glideTo) state.part = undefined;
  state.coreNode = undefined;
  state.selected = id;
  state.returnFocus = from;
  for (const g of document.querySelectorAll(".organ"))
    g.classList.toggle("is-selected", g.getAttribute("data-id") === id);
  chat?.close();
  $<HTMLElement>("drawer").hidden = false;
  renderDrawer();
  if (glideTo && state.view === "map") focusOrgan(id);
  $<HTMLElement>("drawer-title").focus();
}

function closeOrgan(): void {
  if (!state.selected && !state.part && !state.coreNode) return;
  state.selected = undefined;
  state.part = undefined;
  state.coreNode = undefined;
  for (const g of document.querySelectorAll(".organ")) g.classList.remove("is-selected");
  $<HTMLElement>("drawer").hidden = true;
  $<HTMLElement>("stage3d").classList.remove("has-file");
  body?.reset();
  state.returnFocus?.focus();
  // A label can be hidden (its place is off screen); then focus the stage instead.
  if (state.returnFocus && document.activeElement !== state.returnFocus)
    $<HTMLElement>("main").focus();
}

const GRAPH_MINUTES = 30;
let drawerChart: LineChart | undefined;

/**
 * The clicked item's own graph (round 5 C): its real signals per minute over the last
 * 30 minutes. With none, the empty frame stays (axes, grid, a flat line) with a calm
 * "No data yet"; no number is ever invented.
 */
function itemGraph(title: string, match: (s: Routed) => boolean): HTMLElement {
  drawerChart?.destroy();
  const start = Date.now() - GRAPH_MINUTES * MINUTE;
  const values = new Array<number>(GRAPH_MINUTES).fill(0);
  for (const s of allSignals((x) => match(x) && within(GRAPH_MINUTES * MINUTE)(x))) {
    const i = Math.floor((Date.parse(s.ts) - start) / MINUTE);
    if (i >= 0 && i < GRAPH_MINUTES) values[i] = (values[i] ?? 0) + 1;
  }
  const total = values.reduce((a, b) => a + b, 0);
  drawerChart = lineChart({
    starts: values.map((_, i) => new Date(start + i * MINUTE).toISOString()),
    series: [{ id: "signals", label: "Signals per minute", values }],
    formatX: (iso) => time(iso),
    label:
      total === 0
        ? `${title}: no real signals in the last ${GRAPH_MINUTES} minutes`
        : `${title}: ${plural(total, "real signal")} in the last ${GRAPH_MINUTES} minutes, per minute`,
    height: 140,
  });
  return h(
    "section",
    { class: "item-graph" },
    h("h3", { text: `Last ${GRAPH_MINUTES} minutes` }),
    drawerChart.element,
    ...(total === 0 ? [h("p", { class: "item-graph-empty", text: "No data yet" })] : []),
  );
}

function renderDrawer(): void {
  // While a file is open the camera is close in: the Brain Core steps back.
  $<HTMLElement>("stage3d").classList.add("has-file");
  const node = NODES.find((n) => n.id === state.coreNode);
  if (node) {
    renderCoreDrawer(node);
    return;
  }
  const map = state.map;
  const o = state.selected ? organById(state.selected) : undefined;
  if (!o && state.part) {
    renderPartDrawer(state.part);
    return;
  }
  if (!o || !map) return;
  const v = verdict(o.id);
  $<HTMLElement>("drawer-title").textContent = o.biology;
  $<HTMLElement>("drawer-sub").textContent = o.label;
  const nerves = (dir: "in" | "out") => {
    const list = map.edges
      .filter((e) => (dir === "in" ? e.to : e.from) === o.id)
      .flatMap((e) => e.nerves);
    return [...new Set(list)].join(", ") || "none";
  };
  const mine = (s: Routed) => s.organ === o.id || s.source === o.id;
  const recent = state.signals.newest(12, mine);
  const lastHour = allSignals((s) => mine(s) && within(60 * MINUTE)(s)).length;
  const list = h("ol", { class: "feed-list" }, ...recent.map(signalItem));
  const picked = state.part;
  $<HTMLElement>("drawer-body").replaceChildren(
    itemGraph(o.label, mine),
    ...(picked
      ? [h("p", { class: "picked", text: `You picked: ${picked.name} (${picked.id})` })]
      : []),
    h("h3", { text: "Where it lives" }),
    h("p", { text: o.site }),
    h("h3", { text: "What it does" }),
    h("p", { text: o.purpose }),
    h("h3", { text: "Health" }),
    h("p", {
      class: `health health--${v.color}`,
      text: `${STATUS_GLYPH[v.color]} ${STATUS_WORD[v.color]}: ${v.reason}`,
    }),
    h("h3", { text: "Nerves" }),
    h("p", { text: `Receives: ${nerves("in")}` }),
    h("p", { text: `Sends: ${nerves("out")}` }),
    h("h3", { text: "Recent events" }),
    h("p", { class: "muted", text: `${plural(lastHour, "signal")} in the last hour.` }),
    recent.length > 0 ? list : h("p", { class: "muted", text: "None yet." }),
  );
}

// ---------- Nervo Lens: questions answered from real data ----------

const QUESTIONS: [string, () => string][] = [
  [
    "What needs attention?",
    () => {
      if (!state.connected)
        return "Not connected to nervo view, so there's nothing reliable to report.";
      const bad = (state.map?.organs ?? []).filter((o) =>
        ["red", "amber"].includes(verdict(o.id).color),
      );
      if (bad.length === 0) return "Nothing: no organ is warning or failing.";
      const lines = bad.map(
        (o) => `${o.biology} is ${STATUS_WORD[verdict(o.id).color]} (${verdict(o.id).reason})`,
      );
      return `${lines.join(". ")}.`;
    },
  ],
  [
    "Which organ is busiest?",
    () => {
      const recent = allSignals(within(STRIP_MINUTES * MINUTE));
      if (recent.length === 0) return "No signals in the last 30 minutes.";
      const tally = new Map<string, number>();
      for (const s of recent) tally.set(s.organ, (tally.get(s.organ) ?? 0) + 1);
      const [id, n] = [...tally].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
      const o = organById(id);
      return `${o ? organName(o) : id}: ${n} of ${plural(recent.length, "signal")} in the last 30 minutes.`;
    },
  ],
  [
    "Latest finding?",
    () => {
      const [f] = state.signals.newest(1, (s) => s.nerve === "lint.finding");
      if (!f?.payload) return "No lint findings in view.";
      const p = f.payload;
      const where = `${String(p.file ?? "")}${p.line ? `:${String(p.line)}` : ""}`;
      return `${String(p.severity)} ${String(p.ruleId)} in ${where}, ${ago(f.ts)}.`;
    },
  ],
  [
    "Is the floor clean?",
    () => {
      const [s] = state.signals.newest(1, (x) => x.nerve === "lint.summary");
      const counts = s?.payload?.counts as Record<string, number> | undefined;
      if (!s || !counts) return "No lint runs in view yet.";
      return counts.floor === 0
        ? `Yes: the last lint run (${ago(s.ts)}) found no floor issues.`
        : `No: the last lint run (${ago(s.ts)}) found ${plural(counts.floor ?? 0, "floor issue")}.`;
    },
  ],
];

function renderQuestions(): void {
  $<HTMLElement>("questions").replaceChildren(
    ...QUESTIONS.map(([q, answer]) => {
      const b = h("button", { class: "chip", text: q });
      b.type = "button";
      b.addEventListener("click", () => {
        $<HTMLElement>("answer").textContent = answer();
      });
      return b;
    }),
  );
}

// ---------- motion ----------

function flash(organ: string): void {
  const g = document.querySelector(`#organ-labels .organ[data-id="${organ}"]`);
  if (!g) return;
  g.classList.add("is-flash");
  window.setTimeout(() => g.classList.remove("is-flash"), 150);
}

/** Real signals per minute on a link, over the minute before `at`. */
function edgeRate(id: string, at = Date.now()): number {
  return state.signals.newest(state.signals.size, (s) => {
    const t = Date.parse(s.ts);
    return t <= at && t > at - MINUTE && s.edges.includes(id);
  }).length;
}

/** A pulse along each link the signal travels, in the direction its data flows. */
function firePulses(s: Routed, at?: number): void {
  const b = body;
  if (!b || !state.map) return;
  for (const id of s.edges) {
    const e = state.map.edges.find((x) => x.id === id);
    if (!e) continue;
    // A link's id runs the way its data flows: from → to.
    const kind =
      e.direction === "afferent" ? "in" : e.direction === "efferent" ? "out" : "internal";
    b.pulse(e.from, e.to, { kind, rate: edgeRate(id, at) });
  }
}

function play(s: Routed): void {
  if (state.paused || replay) return;
  flash(s.organ);
  firePulses(s);
  pulseRings(s);
  pulseCore(s);
}

/** The figure's rings this real signal belongs to; brighter with that organ's real rate. */
function pulseRings(s: Routed, at = Date.now()): void {
  const b = body;
  if (!b) return;
  const ids = ringsFor(s);
  if (ids.length === 0) return;
  const rate = state.signals.newest(state.signals.size, (x) => {
    const t = Date.parse(x.ts);
    return t <= at && t > at - MINUTE && x.organ === s.organ;
  }).length;
  b.ringPulse(ids, rate);
}

/** One ring per system, crossing the figure at its organ; planned Brain Core parts float as orbs. */
function applyRings(): void {
  const b = body;
  if (!b) return;
  const rings = RINGS.flatMap((def) => {
    const at = def.organ ? anchors.get(def.organ) : def.at;
    return at ? [{ def, at }] : [];
  });
  const orbs = NODES.filter((n) => n.status === "planned").map((n) => ({
    id: n.id,
    label: n.label,
  }));
  b.setRings(rings, orbs);
}

// ---------- replay: real history from the time strip, compressed ----------

let replay: { timers: number[]; until: number } | undefined;
const REPLAY_SECONDS = 20;
function startReplay(minutes = STRIP_MINUTES): void {
  stopReplay();
  const past = allSignals(within(minutes * MINUTE)).reverse();
  const status = $<HTMLElement>("replay-status");
  if (past.length === 0) {
    status.textContent = `Nothing to replay: no signals in the last ${plural(minutes, "minute")}.`;
    return;
  }
  const t0 = Date.parse((past[0] as Routed).ts);
  const t1 = Date.parse((past[past.length - 1] as Routed).ts);
  const k = Math.max(1, (t1 - t0) / (REPLAY_SECONDS * 1000));
  const timers = past.map((s) =>
    window.setTimeout(
      () => {
        flash(s.organ);
        firePulses(s, Date.parse(s.ts));
        pulseRings(s, Date.parse(s.ts));
        pulseCore(s);
      },
      (Date.parse(s.ts) - t0) / k,
    ),
  );
  const ms = (t1 - t0) / k + 400;
  timers.push(window.setTimeout(stopReplay, ms));
  replay = { timers, until: Date.now() + ms };
  status.textContent = `Replaying ${plural(past.length, "real signal")} from ${time((past[0] as Routed).ts)} to ${time((past[past.length - 1] as Routed).ts)}, ${k > 1 ? `${Math.round(k)} times faster` : "at real speed"}.`;
  const btn = $<HTMLButtonElement>("replay");
  btn.textContent = "Stop replay";
  btn.setAttribute("aria-pressed", "true");
}
function stopReplay(): void {
  if (!replay) return;
  for (const t of replay.timers) window.clearTimeout(t);
  replay = undefined;
  $<HTMLElement>("replay-status").textContent = "Replay finished. Live signals are showing again.";
  const btn = $<HTMLButtonElement>("replay");
  btn.textContent = "Replay";
  btn.setAttribute("aria-pressed", "false");
}

// ---------- status, connection ----------

function renderStatus(): void {
  const paused = state.paused ? " · paused" : "";
  const el = $<HTMLElement>("status");
  setText(el, state.connected ? `Live · ${plural(state.count, "signal")}${paused}` : "Connecting…");
  const mode = !state.connected ? "connecting" : state.paused ? "paused" : "live";
  if (el.dataset.state !== mode) el.dataset.state = mode;
}

const WAVE_SECONDS = 120;
const WAVE_BUCKET = 2;

/**
 * The activity waveform in the top bar: real signals per 2 seconds over the last
 * two minutes, mirrored about a centre line. A flat line and "IDLE" when nothing happens.
 */
function renderWave(): void {
  const canvas = document.getElementById("wave-canvas") as HTMLCanvasElement | null;
  if (!canvas) return;
  const n = WAVE_SECONDS / WAVE_BUCKET;
  const buckets = new Array<number>(n).fill(0);
  const now = Date.now();
  const recent = allSignals(within(WAVE_SECONDS * 1000));
  for (const s of recent) {
    const i = n - 1 - Math.floor((now - Date.parse(s.ts)) / (WAVE_BUCKET * 1000));
    if (i >= 0 && i < n) buckets[i] = (buckets[i] ?? 0) + 1;
  }
  const perMinute = allSignals(within(MINUTE)).length;
  setText($<HTMLElement>("wave-label"), recent.length === 0 ? "IDLE" : `${perMinute}/MIN`);
  setAttr(
    $<HTMLElement>("wave"),
    "aria-label",
    recent.length === 0
      ? "Activity: idle, no signals in the last 2 minutes"
      : `Activity: ${plural(recent.length, "signal")} in the last 2 minutes`,
  );
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = 132;
  const hgt = 28;
  if (canvas.width !== w * dpr) {
    canvas.width = w * dpr;
    canvas.height = hgt * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, hgt);
  const mid = hgt / 2;
  ctx.fillStyle = "rgba(94, 107, 126, 0.9)";
  ctx.fillRect(0, mid - 0.5, w, 1);
  const max = Math.max(4, ...buckets);
  const step = w / n;
  buckets.forEach((v, i) => {
    if (v === 0) return;
    const a = Math.max(1.5, (v / max) * (mid - 1));
    // Newer bars are brighter: the right edge is "now".
    const k = 0.35 + 0.65 * (i / (n - 1));
    ctx.fillStyle = `rgba(255, ${Math.round(122 + 80 * k)}, ${Math.round(26 + 100 * k)}, ${k.toFixed(2)})`;
    ctx.fillRect(i * step + 0.4, mid - a, Math.max(1, step - 0.8), a * 2);
  });
}

function renderData(): void {
  renderWave();
  renderSignals();
  renderCounts();
  renderStrip();
  if (state.selected) renderDrawer();
  renderStatus();
}

let staleTimer: number | undefined;
let source: EventSource | undefined;
function connect(): void {
  source = new EventSource("/api/events");
  source.addEventListener("open", () => {
    state.connected = true;
    bootStep("link", "Linked to the event stream");
    $<HTMLElement>("banner").hidden = true;
    $<HTMLElement>("stage3d").classList.remove("is-stale");
    window.clearTimeout(staleTimer);
    renderStatus();
  });
  source.addEventListener("error", () => {
    $<HTMLElement>("banner").hidden = false;
    window.clearTimeout(staleTimer);
    staleTimer = window.setTimeout(() => {
      state.connected = false;
      $<HTMLElement>("stage3d").classList.add("is-stale");
      renderHealth();
      renderStatus();
    }, 15_000);
  });
  source.addEventListener("signals", (ev) => {
    const batch = JSON.parse((ev as MessageEvent<string>).data) as Routed[];
    const first = state.count === 0;
    for (const s of batch) {
      state.signals.push(s);
      state.count++;
      if (!first) play(s);
      addNotice(s, !first);
    }
    renderData();
  });
  source.addEventListener("health", (ev) => {
    state.health = JSON.parse((ev as MessageEvent<string>).data) as Record<string, Verdict>;
    renderHealth();
  });
}

/** Refresh: reconnect the event stream (it resends the recent signals) and re-ask the hub. */
function refresh(): void {
  source?.close();
  state.signals.clear();
  state.count = 0;
  notices.length = 0;
  unseen = 0;
  renderNotes();
  connect();
  void loadBrainStatus();
  if (state.view === "overview") void overview?.refresh();
  $<HTMLElement>("chat-live").textContent = "";
}

// ---------- views, toggles ----------

const VIEW_NAME: Record<View, string> = {
  map: "Body",
  overview: "Overview",
  organs: "Organs",
  signals: "Signals",
};

let overview: Overview | undefined;
/** Hub JSON with the session token; throws with the hub's reason on an error status. */
async function hubJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${sessionToken()}` } });
  const body = (await res.json()) as T & { error?: string };
  if (res.ok === false) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body;
}
function showOverview(): void {
  overview ??= createOverview({
    host: $<HTMLElement>("view-overview"),
    fetchJson: hubJson,
    organs: () =>
      (state.map?.organs ?? []).map((o) => {
        const color = verdict(o.id).color;
        return {
          id: o.id,
          name: o.biology,
          what: o.label,
          health: { color, word: STATUS_WORD[color], glyph: STATUS_GLYPH[color] },
        };
      }),
    openOrgan: (id, from) => openOrgan(id, from),
  });
  void overview.refresh();
}

/** Scene pages keep the figure; data pages open a glass workspace over the dimmed scene. */
function setView(view: View): void {
  state.view = view;
  document.title = `${VIEW_NAME[view]} · Nervo`;
  const data = view !== "map";
  for (const v of ["overview", "organs", "signals"] as View[])
    $<HTMLElement>(`view-${v}`).hidden = v !== view;
  if (view === "overview") showOverview();
  const map = $<HTMLElement>("view-map");
  map.hidden = false;
  map.inert = data;
  $<HTMLElement>("shell").classList.toggle("is-data", data);
  for (const b of document.querySelectorAll<HTMLButtonElement>(".nav-item[data-view]")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}

// ---------- shell: appearance, power, rail, notifications ----------

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(`nervo.${key}`);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(`nervo.${key}`, value);
    } catch {
      // Private mode: the choice lasts for this page only.
    }
  },
};

let lowPower = false;
const GLOW = 0.42;

/** Glow, flowing light and frame rate from Motion, Low power and the start-up benchmark. */
function applyPower(): void {
  document.documentElement.classList.toggle("lowpower", lowPower);
  if (!body) return;
  body.setLowPower(lowPower);
  body.setGlow(lowPower || slowMachine ? 0 : GLOW);
  body.setFlow(state.motion && !slowMachine && !lowPower);
  renderQuality();
}

function renderQuality(): void {
  const note = $<HTMLElement>("quality-note");
  if (!body) {
    note.textContent = "The 3D view is not running.";
    return;
  }
  const ratio = body.pixelRatio();
  note.textContent = lowPower
    ? "Low power: drawing at 1× and up to 30 frames a second, with no glow."
    : `Drawing at ${ratio.toFixed(2).replace(/\.?0+$/, "")}× resolution. It steps down by itself when frames get slow.`;
}

function setTheme(theme: "dark" | "light"): void {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="theme"]'))
    r.checked = r.value === theme;
  store.set("theme", theme);
}

/**
 * The logo marks are decoration (alt=""): if one fails to load, for example from a
 * server started before an update, hide it rather than show a broken image.
 */
function hideBrokenMarks(): void {
  for (const img of document.querySelectorAll<HTMLImageElement>(".brand-mark, .loader-mark")) {
    img.addEventListener("error", () => {
      img.hidden = true;
    });
    if (img.complete && img.naturalWidth === 0 && img.currentSrc) img.hidden = true;
  }
}

/** Panels that can be dragged, closed and pinned (panels.ts), by panel id. */
const floats = new Map<string, Floating>();

function floatPanel(panelId: string, headId: string, title: string, toggleId: string): void {
  const panel = $<HTMLElement>(panelId);
  const toggle = $<HTMLButtonElement>(toggleId);
  floats.set(
    panelId,
    makeFloating({
      panel,
      head: $<HTMLElement>(headId),
      title,
      store: (() => {
        try {
          return window.localStorage;
        } catch {
          return undefined;
        }
      })(),
      onClose: () => {
        if (openPop?.panel === panel) openPop = undefined;
        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        focusBack(toggle);
      },
      onPin: (pinned) => {
        if (pinned && openPop?.panel === panel) openPop = undefined;
        else if (!pinned && !panel.hidden) {
          if (openPop) closePop();
          openPop = { panel, button: toggle };
        }
      },
    }),
  );
}

/** One floating panel open at a time (Appearance, Notifications, Create). */
let openPop: { panel: HTMLElement; button: HTMLButtonElement } | undefined;
function togglePop(
  button: HTMLButtonElement,
  panel: HTMLElement,
  force?: boolean,
  takeFocus = true,
): void {
  const open = force ?? panel.hidden;
  if (openPop && openPop.panel !== panel) closePop();
  panel.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
  openPop = open ? { panel, button } : undefined;
  const floating = floats.get(panel.id);
  if (open && floating) {
    floating.restore();
    // A pinned panel leaves the one-at-a-time set: Esc and other panels let it be.
    if (floating.pinned) openPop = undefined;
  }
  if (open) {
    if (panel.id === "notch-panel") markNotesSeen();
    if (panel.id === "appearance") renderQuality();
    if (takeFocus) panel.querySelector<HTMLElement>("input, button")?.focus();
  }
}
function closePop(returnFocus = false): void {
  if (!openPop) return;
  const { panel, button } = openPop;
  openPop = undefined;
  panel.hidden = true;
  button.setAttribute("aria-expanded", "false");
  if (returnFocus) focusBack(button);
}

/**
 * Focus back to where a panel was opened from. A quick action inside the closed notch
 * can't take focus, so the notch's own toggle does.
 */
function focusBack(el: HTMLElement | undefined): void {
  if (el && !el.closest("[hidden]")) el.focus();
  else if (el?.closest(".notch")) $<HTMLButtonElement>("notes-open").focus();
  else $<HTMLElement>("main").focus();
}

interface Notice {
  ts: string;
  text: string;
  kind: "blocked" | "action" | "failed";
}
const notices: Notice[] = [];
let unseen = 0;

/** Real events that ask for the owner's attention; nothing else becomes a notification. */
function noticeOf(s: Routed): Notice | undefined {
  const p = (s.payload ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  switch (s.nerve) {
    case "immune.block":
      return {
        ts: s.ts,
        kind: "blocked",
        text: `Blocked a request (${str(p.reason)}): ${str(p.method)} ${str(p.path)}`,
      };
    case "tool.proposed":
      return {
        ts: s.ts,
        kind: "action",
        text: `${str(p.limb)} asks to ${str(p.action)}: a card waits for you in the chat`,
      };
    case "tool.executed":
      return {
        ts: s.ts,
        kind: "action",
        text: `${str(p.limb)} did ${str(p.action)} after you confirmed`,
      };
    case "tool.failed":
      return {
        ts: s.ts,
        kind: "failed",
        text: `${str(p.limb)} failed to ${str(p.action)} (${str(p.code)})`,
      };
    case "chat.done":
      return p.outcome === "error"
        ? { ts: s.ts, kind: "failed", text: `The ${str(p.adapter)} brain failed to answer` }
        : undefined;
    default:
      return undefined;
  }
}

function addNotice(s: Routed, fresh: boolean): void {
  const n = noticeOf(s);
  if (!n) return;
  notices.unshift(n);
  if (notices.length > 50) notices.pop();
  if (fresh && $<HTMLElement>("notch-panel").hidden) unseen++;
  renderNotes();
}

function markNotesSeen(): void {
  unseen = 0;
  renderNotes();
}

const NOTICE_GLYPH: Record<Notice["kind"], string> = { blocked: "◐", action: "●", failed: "✕" };
function renderNotes(): void {
  const badge = $<HTMLElement>("notes-count");
  badge.hidden = unseen === 0;
  badge.textContent = unseen > 9 ? "9+" : String(unseen);
  $<HTMLButtonElement>("notes-open").setAttribute(
    "aria-label",
    unseen ? `Notifications, ${plural(unseen, "new one")}` : "Notifications",
  );
  $<HTMLElement>("notes-empty").hidden = notices.length > 0;
  $<HTMLElement>("notes-list").replaceChildren(
    ...notices.map((n) => {
      const glyphEl = h("span", { class: "note-glyph", text: NOTICE_GLYPH[n.kind] });
      glyphEl.setAttribute("aria-hidden", "true");
      const at = h("time", { class: "note-time", text: time(n.ts) });
      at.dateTime = n.ts;
      return h(
        "li",
        { class: `note-item note-item--${n.kind}` },
        glyphEl,
        h("span", { class: "note-text", text: n.text }),
        at,
      );
    }),
  );
}

function setPaused(paused: boolean): void {
  state.paused = paused;
  const btn = $<HTMLButtonElement>("pause");
  btn.setAttribute("aria-pressed", String(paused));
  btn.querySelector("use")?.setAttribute("href", `icons.svg#i-${paused ? "play" : "pause"}`);
  const label = btn.querySelector("span");
  if (label) label.textContent = paused ? "Resume" : "Pause";
  else btn.textContent = paused ? "Resume" : "Pause";
  renderStatus();
}

function setLens(open: boolean): void {
  $<HTMLElement>("lens").hidden = !open;
  body?.setInset(open ? 312 : 0);
  $<HTMLElement>("stage3d").classList.toggle("has-lens", open);
  document.querySelector(".views")?.classList.toggle("has-lens", open);
  $<HTMLButtonElement>("lens-toggle").setAttribute("aria-expanded", String(open));
}

// ---------- search (Ctrl/Cmd+K) ----------

interface Item {
  kind: string;
  label: string;
  run: () => void;
}

function searchItems(): Item[] {
  const items: Item[] = [];
  for (const o of state.map?.organs ?? []) {
    items.push({
      kind: "organ",
      label: organName(o),
      run: () => openOrgan(o.id, $<HTMLElement>("search-open")),
    });
  }
  if (manifest) {
    for (const g of manifest.groups) {
      items.push({
        kind: "region",
        label: g.name,
        run: () => {
          setView("map");
          body?.focus(g.parts);
        },
      });
    }
    for (const p of body?.parts.values() ?? []) {
      if (!p.generated) continue;
      items.push({
        kind: "nerve path",
        label: p.name,
        run: () => {
          setView("map");
          openPart(p, $<HTMLElement>("search-open"));
        },
      });
    }
    for (const p of manifest.parts) {
      items.push({
        kind: "part",
        label: p.name,
        run: () => {
          setView("map");
          openPart(p, $<HTMLElement>("search-open"));
        },
      });
    }
  }
  items.push(
    { kind: "view", label: "Overview: key numbers and charts", run: () => setView("overview") },
    { kind: "view", label: "Body map", run: () => setView("map") },
    { kind: "view", label: "Organs list", run: () => setView("organs") },
    { kind: "view", label: "All signals", run: () => setView("signals") },
    {
      kind: "action",
      label: state.paused ? "Resume" : "Pause",
      run: () => setPaused(!state.paused),
    },
    { kind: "action", label: "Reset the 3D view", run: () => body?.reset() },
    {
      kind: "action",
      label: "Show or hide the Nervo Lens",
      run: () => setLens($<HTMLElement>("lens").hidden === true),
    },
  );
  const nerves = new Set([
    ...(state.map?.edges ?? []).flatMap((e) => e.nerves),
    ...allSignals().map((s) => s.nerve),
  ]);
  for (const n of [...nerves].sort()) {
    items.push({
      kind: "nerve",
      label: n,
      run: () => {
        state.nerveFilter = n;
        setView("signals");
        renderSignals();
      },
    });
  }
  return items;
}

let results: Item[] = [];
let chat: ChatPanel | undefined;
let active = 0;

/** The best search item for a spoken target ("sciatic nerve", "reflex"), by kind preference. */
function resolveTarget(query: string, kinds: string[]): Item | undefined {
  let best: { item: Item; score: number } | undefined;
  for (const item of searchItems()) {
    const rank = kinds.indexOf(item.kind);
    if (rank < 0) continue;
    const score = targetScore(query, item.label);
    if (score === undefined) continue;
    const total = score + rank * 100_000;
    if (!best || total < best.score) best = { item, score: total };
  }
  return best?.item;
}

/** A palette row for a parsed command, with its target resolved so the preview is exact. */
function commandItem(text: string): Item | undefined {
  const parsed = parseCommand(text);
  if (!parsed) return undefined;
  const { action } = parsed;
  if (action.do === "focus" || action.do === "open") {
    const kinds =
      action.do === "open"
        ? ["organ", "nerve path", "region", "part"]
        : ["nerve path", "region", "organ", "part"];
    const target = resolveTarget(action.query, kinds);
    return target
      ? {
          kind: "do",
          label: `${action.do === "open" ? "Open" : "Focus on"} ${target.label} (${target.kind})`,
          run: target.run,
        }
      : { kind: "do", label: `Nothing called “${action.query}” here`, run: () => {} };
  }
  return { kind: "do", label: parsed.preview, run: () => runAction(action) };
}

function runAction(a: Action): void {
  const switchBox = (id: string, on: boolean) => {
    const box = $<HTMLInputElement>(id);
    if (box.checked === on) return;
    box.checked = on;
    box.dispatchEvent(new Event("change"));
  };
  switch (a.do) {
    case "layer":
      setView("map");
      body?.setLayer(a.layer, {
        ...(a.visible !== undefined ? { visible: a.visible } : {}),
        ...(a.opacity !== undefined ? { opacity: a.opacity } : {}),
      });
      renderLayers();
      break;
    case "only":
      setView("map");
      for (const l of Object.keys(LAYER_NAMES) as Layer[])
        body?.setLayer(l, { visible: l === a.layer, ...(l === a.layer ? { opacity: 1 } : {}) });
      renderLayers();
      break;
    case "look":
      setView("map");
      setLook(a.look);
      break;
    case "view":
      setView(a.view);
      break;
    case "replay":
      startReplay(a.minutes);
      break;
    case "pause":
      setPaused(a.on);
      break;
    case "switch":
      if (a.what === "lens") setLens(a.on);
      else
        switchBox(
          { labels: "show-labels", motion: "show-motion", contrast: "show-contrast" }[a.what],
          a.on,
        );
      break;
    case "reset":
      body?.reset();
      break;
    case "zoom":
      body?.zoom(a.factor);
      break;
    case "keys":
      $<HTMLButtonElement>("keys-open").click();
      break;
    case "chat":
      chat?.open($<HTMLElement>("chat-open"));
      break;
    default:
      break;
  }
}

function renderResults(): void {
  const raw = $<HTMLInputElement>("search-input").value;
  const q = raw.trim().toLowerCase();
  const command = q ? commandItem(raw) : undefined;
  results = [
    ...(command ? [command] : []),
    ...searchItems().filter((i) => !q || `${i.kind} ${i.label}`.toLowerCase().includes(q)),
  ].slice(0, 30);
  // Anything typed can also go to the chat, as the last row.
  if (q && !command && chat)
    results.push({ kind: "ask", label: `Ask Nervo: “${raw.trim()}”`, run: () => chat?.ask(raw) });
  active = Math.min(active, Math.max(0, results.length - 1));
  const input = $<HTMLInputElement>("search-input");
  const list = $<HTMLDivElement>("search-results");
  list.replaceChildren(
    ...results.map((item, i) => {
      const li = h(
        "li",
        {},
        h("span", { text: item.label }),
        h("span", { class: "result-kind", text: item.kind }),
      );
      li.id = `result-${i}`;
      li.dataset.kind = item.kind;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === active));
      li.addEventListener("click", () => choose(i));
      return li;
    }),
  );
  if (results.length === 0) list.append(h("p", { class: "muted", text: "No matches." }));
  input.setAttribute("aria-activedescendant", results.length > 0 ? `result-${active}` : "");
  document.getElementById(`result-${active}`)?.scrollIntoView({ block: "nearest" });
}

const NON_TEXT_INPUTS = new Set([
  "button",
  "checkbox",
  "radio",
  "range",
  "color",
  "submit",
  "reset",
]);

/** True where a typed letter is text (fields, the chat box), not a shortcut. */
function isTextEntry(el: Element): boolean {
  if (el.closest("textarea, select, [contenteditable=''], [contenteditable=true]")) return true;
  const input = el.closest("input");
  return input !== null && !NON_TEXT_INPUTS.has(input.type);
}

function openSearch(): void {
  const dialog = $<HTMLDialogElement>("search");
  if (dialog.open) return;
  $<HTMLInputElement>("search-input").value = "";
  active = 0;
  renderResults();
  dialog.showModal();
  $<HTMLInputElement>("search-input").focus();
}

function choose(i: number): void {
  const item = results[i];
  $<HTMLDialogElement>("search").close();
  item?.run();
}

// ---------- start ----------

/** The scene's overlays keep clear of the notch and the strip: measure them into CSS. */
function measureBars(): void {
  const shell = $<HTMLElement>("shell");
  const bar = document.querySelector<HTMLElement>(".notch-pill");
  const set = () => {
    // The pill floats 16 px below the top edge; content starts 16 px below it.
    if (bar) shell.style.setProperty("--top-h", `${bar.offsetHeight + 32}px`);
  };
  set();
  if ("ResizeObserver" in window && bar) new ResizeObserver(set).observe(bar);
}

/** How much the dock icon under the pointer grows, and how many items away the effect reaches. */
const DOCK_GROWTH = 0.35;
const DOCK_REACH = 2;

/**
 * The dock magnifier: each icon's scale from its distance to the pointer, the nearest most,
 * falling off as cos² over two items (the lens maths studied in PixelPerch, MIT; re-written).
 * Transform only, so nothing reflows; off with reduced motion.
 */
function dockScale(distance: number, cell: number): number {
  const d = Math.abs(distance) / (cell * DOCK_REACH);
  if (d >= 1) return 1;
  const near = Math.cos((d * Math.PI) / 2);
  return 1 + DOCK_GROWTH * near * near;
}

function wireDock(): void {
  const dock = $<HTMLElement>("dock");
  const items = [...dock.querySelectorAll<HTMLElement>(".create-btn, .nav-item")];
  const still = () =>
    document.documentElement.classList.contains("still") ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // Resting centres, read once when the pointer arrives (the parents are never scaled), so
  // moving over the dock reads no layout: it only writes each icon's scale, once per frame.
  let rests: { mid: number; cell: number }[] | undefined;
  const measure = () =>
    items.map((el) => {
      const r = (el.parentElement ?? el).getBoundingClientRect();
      return { mid: r.top + r.height / 2, cell: Math.max(40, r.height) };
    });
  const rest = () => {
    apply.cancel();
    rests = undefined;
    dock.classList.remove("is-magnifying");
    for (const el of items) el.style.removeProperty("--mag");
  };
  const apply = perFrame((y: number) => {
    rests ??= measure();
    dock.classList.add("is-magnifying");
    for (const [i, el] of items.entries()) {
      const r = rests[i];
      if (r) el.style.setProperty("--mag", dockScale(y - r.mid, r.cell).toFixed(3));
    }
  });
  dock.addEventListener("pointerenter", () => {
    rests = undefined;
  });
  dock.addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "mouse" || still()) return;
    apply(ev.clientY);
  });
  dock.addEventListener("pointerleave", rest);
  window.addEventListener("resize", () => {
    rests = undefined;
  });
}

/** Hover intent (round 7 B): open after a short rest, close after a longer one, so a pointer
 *  passing by never flickers the panel. */
const NOTCH_OPEN_MS = 60;
const NOTCH_CLOSE_MS = 200;

/** Hover a moment to peek; a click keeps it open until Esc, a click outside, or the toggle. */
function wireNotch(): void {
  const notch = $<HTMLElement>("notch");
  const toggle = $<HTMLButtonElement>("notes-open");
  const panel = $<HTMLElement>("notch-panel");
  let pinned = false;
  let timer: number | undefined;
  const later = (fn: () => void, ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(fn, ms);
  };
  // will-change only for the length of the spring.
  let settle: number | undefined;
  new MutationObserver(() => {
    notch.classList.add("is-animating");
    window.clearTimeout(settle);
    settle = window.setTimeout(() => notch.classList.remove("is-animating"), 600);
  }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  toggle.addEventListener("click", () => {
    window.clearTimeout(timer);
    pinned = panel.hidden ? true : !pinned;
    if (panel.hidden !== pinned) return;
    togglePop(toggle, panel, pinned);
  });
  notch.addEventListener("pointerenter", (ev) => {
    if (ev.pointerType !== "mouse" || !panel.hidden) return;
    later(() => {
      pinned = false;
      if (panel.hidden) togglePop(toggle, panel, true, false);
    }, NOTCH_OPEN_MS);
  });
  notch.addEventListener("pointerleave", (ev) => {
    if (ev.pointerType !== "mouse") return;
    later(() => {
      if (!pinned && !panel.hidden) closePop();
    }, NOTCH_CLOSE_MS);
  });
  document.addEventListener("pointerdown", (ev) => {
    if (!panel.hidden && ev.target instanceof Node && !notch.contains(ev.target)) {
      pinned = false;
      if (openPop?.panel === panel) closePop();
    }
  });
  $<HTMLButtonElement>("notch-search").addEventListener("click", () => {
    closePop();
    openSearch();
  });
  $<HTMLButtonElement>("notch-chat").addEventListener("click", () => {
    closePop();
    chat?.open($<HTMLElement>("chat-open"));
  });
}

function wireShell(): void {
  measureBars();
  // Appearance and Notifications float under their buttons; Create opens a menu.
  const appearanceBtn = $<HTMLButtonElement>("appearance-open");
  appearanceBtn.addEventListener("click", () =>
    togglePop(appearanceBtn, $<HTMLElement>("appearance")),
  );
  wireNotch();
  hideBrokenMarks();
  floatPanel("core", "core-head", "Brain", "brain-open");
  floatPanel("timeline", "timeline-head", "Last 30 min", "timeline-open");
  floatPanel("appearance", "appearance-head", "Appearance", "appearance-open");
  // The Brain panel (dock) and the last 30 minutes (notch) open on demand.
  const brainBtn = $<HTMLButtonElement>("brain-open");
  brainBtn.addEventListener("click", () => togglePop(brainBtn, $<HTMLElement>("core")));
  const timelineBtn = $<HTMLButtonElement>("timeline-open");
  timelineBtn.addEventListener("click", () => togglePop(timelineBtn, $<HTMLElement>("timeline")));
  const createBtn = $<HTMLButtonElement>("create-open");
  createBtn.addEventListener("click", () => togglePop(createBtn, $<HTMLElement>("create-menu")));
  for (const item of document.querySelectorAll<HTMLButtonElement>("[data-create]"))
    item.addEventListener("click", () => {
      closePop();
      chat?.open(createBtn);
      if (item.dataset.create === "chat") $<HTMLButtonElement>("chat-new").click();
      else {
        const input = $<HTMLTextAreaElement>("chat-input");
        input.value = "/note ";
        input.dispatchEvent(new Event("input"));
        input.focus();
      }
    });
  $<HTMLElement>("create-menu").addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    ev.preventDefault();
    const items = [...document.querySelectorAll<HTMLButtonElement>("[data-create]")];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (ev.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  });
  document.addEventListener("pointerdown", (ev) => {
    if (!openPop) return;
    const t = ev.target as Node;
    if (!openPop.panel.contains(t) && !openPop.button.contains(t)) closePop();
  });
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="theme"]'))
    r.addEventListener(
      "change",
      () => r.checked && setTheme(r.value === "light" ? "light" : "dark"),
    );
  setTheme(store.get("theme") === "light" ? "light" : "dark");
  // The dock: names show on hover or focus, icons grow under the pointer, Body's looks fly out.
  wireDock();
  const expand = $<HTMLButtonElement>("nav-body-expand");
  expand.addEventListener("click", () => {
    const sub = $<HTMLElement>("nav-body-sub");
    sub.hidden = !sub.hidden;
    expand.setAttribute("aria-expanded", String(!sub.hidden));
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>(".nav-subitem[data-look]"))
    b.addEventListener("click", () => setView("map"));
  $<HTMLButtonElement>("refresh").addEventListener("click", refresh);
}

function wire(): void {
  $<HTMLElement>("search-key").textContent = isMac ? "⌘ K" : "Ctrl K";
  $<HTMLButtonElement>("search-open").addEventListener("click", openSearch);
  const input = $<HTMLInputElement>("search-input");
  input.addEventListener("input", () => {
    active = 0;
    renderResults();
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const n = results.length || 1;
      active = (active + (ev.key === "ArrowDown" ? 1 : n - 1)) % n;
      renderResults();
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      choose(active);
    }
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>(".nav-item[data-view]")) {
    b.addEventListener("click", () => setView((b.dataset.view as View | undefined) ?? "map"));
  }
  wireShell();
  $<HTMLButtonElement>("pause").addEventListener("click", () => setPaused(!state.paused));
  $<HTMLButtonElement>("lens-toggle").addEventListener("click", () =>
    setLens($<HTMLElement>("lens").hidden === true),
  );
  $<HTMLButtonElement>("drawer-close").addEventListener("click", closeOrgan);
  $<HTMLButtonElement>("signals-clear").addEventListener("click", () => {
    state.nerveFilter = undefined;
    renderSignals();
  });
  $<HTMLInputElement>("show-labels").addEventListener("change", (ev) => {
    // Off: only the selected or focused organ's label shows (and the hover label).
    $<HTMLElement>("organ-labels").classList.toggle(
      "is-all",
      (ev.target as HTMLInputElement).checked,
    );
  });
  $<HTMLButtonElement>("reset-view").addEventListener("click", () => body?.reset());
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-look]"))
    btn.addEventListener("click", () => setLook(btn.dataset.look as Look));
  $<HTMLButtonElement>("replay").addEventListener("click", () =>
    replay ? stopReplay() : startReplay(),
  );
  $<HTMLButtonElement>("loader-retry").addEventListener("click", () => {
    void fetch("/api/anatomy/retry").then(() => loadAnatomy());
  });
  $<HTMLButtonElement>("loader-organs").addEventListener("click", () => setView("organs"));
  const motion = $<HTMLInputElement>("show-motion");
  motion.checked = state.motion;
  document.documentElement.classList.toggle("still", !state.motion);
  motion.addEventListener("change", () => {
    state.motion = motion.checked;
    document.documentElement.classList.toggle("still", !state.motion);
    applyPower();
  });
  const power = $<HTMLInputElement>("show-lowpower");
  lowPower = store.get("power") === "low";
  power.checked = lowPower;
  power.addEventListener("change", () => {
    lowPower = power.checked;
    store.set("power", lowPower ? "low" : "full");
    applyPower();
  });
  applyPower();
  const contrast = $<HTMLInputElement>("show-contrast");
  contrast.checked = window.matchMedia("(prefers-contrast: more)").matches;
  document.documentElement.classList.toggle("hc", contrast.checked);
  contrast.addEventListener("change", () =>
    document.documentElement.classList.toggle("hc", contrast.checked),
  );
  const keys = $<HTMLDialogElement>("keys");
  const openKeys = (from: HTMLElement | undefined) => {
    if (keys.open) return;
    keysReturn = from;
    keys.showModal();
    $<HTMLButtonElement>("keys-close").focus();
  };
  $<HTMLButtonElement>("keys-open").addEventListener("click", (ev) =>
    openKeys(ev.currentTarget as HTMLElement),
  );
  $<HTMLButtonElement>("keys-close").addEventListener("click", () => keys.close());
  keys.addEventListener("close", () => focusBack(keysReturn));
  renderQuestions();
  chat = createChat({ onOpen: closeOrgan });

  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      openSearch();
      return;
    }
    if ($<HTMLDialogElement>("search").open || keys.open) return;
    // A node's file opened from the Brain panel sits in front of it: Esc closes the file first.
    const fileOverBrain = openPop?.panel.id === "core" && !$<HTMLElement>("drawer").hidden;
    if (ev.key === "Escape" && openPop && !fileOverBrain) {
      closePop(true);
      return;
    }
    if (ev.key === "Escape") {
      closeOrgan();
      return;
    }
    const target = ev.target instanceof Element ? ev.target : undefined;
    // Letters belong to whatever takes text; a focused button (say, the look just
    // clicked) must not swallow C, L, / or ?. Space still presses a focused control.
    if (target && isTextEntry(target)) return;
    if (ev.key === " " && target?.closest("button, input, select, summary, [role=button]")) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === " ") {
      ev.preventDefault();
      setPaused(!state.paused);
    } else if ((ev.key === "c" || ev.key === "C") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      // Without this the "c" lands in the chat box that just took focus.
      ev.preventDefault();
      if (chat?.isOpen) chat.close();
      else chat?.open($<HTMLElement>("chat-open"));
    } else if (ev.key === "l" || ev.key === "L") {
      setView(state.view === "organs" ? "map" : "organs");
    } else if (ev.key === "/") {
      ev.preventDefault();
      openSearch();
    } else if (ev.key === "?") {
      ev.preventDefault();
      openKeys(document.activeElement instanceof HTMLElement ? document.activeElement : undefined);
    }
  });
  // Keep the time strip and relative times current between signals.
  window.setInterval(renderStrip, 20_000);
  window.setInterval(renderWave, 2_000);
  window.setInterval(renderCoreActivity, 5_000);
}

async function start(): Promise<void> {
  const res = await fetch("/api/bodymap");
  const map = (await res.json()) as BodyMap;
  state.map = map;
  if (map.project) $<HTMLElement>("project").textContent = map.project;
  wire();
  // The default screen is the figure, its rings, the dock, the command bar and the notch.
  setLens(false);
  renderHealth();
  renderData();
  connect();
  // Deep links: #view=signals, #organ=reflex.linter
  const params = new URLSearchParams(location.hash.slice(1));
  const view = params.get("view");
  if (view === "map" || view === "overview" || view === "organs" || view === "signals")
    setView(view);
  const organ = params.get("organ");
  if (organ && organById(organ)) openOrgan(organ);
  // Before the Brain Core is built, so the chat brains' nodes show their real state.
  await loadBrainStatus();
  await loadAnatomy();
}

void start();
