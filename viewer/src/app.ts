import { anatomy, type Dot, smooth } from "./anatomy.js";
import { DotScheduler, easeOut, Ring } from "./scheduler.js";

type Direction = "afferent" | "efferent" | "internal";
type Color = "green" | "blue" | "amber" | "red" | "gray";
type View = "map" | "organs" | "signals";

interface Organ {
  id: string;
  biology: string;
  label: string;
  purpose: string;
  x: number;
  y: number;
  side: -1 | 1;
  ly: number;
}
interface Edge {
  id: string;
  from: string;
  to: string;
  direction: Direction;
  nerves: string[];
  /** Absent from servers older than v0.2. */
  via?: [number, number][];
}
interface BodyMap {
  viewBox: number[];
  organs: Organ[];
  edges: Edge[];
  project?: string;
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
  show: { afferent: true, efferent: true, internal: true },
  motion: !reducedMotion.matches,
};
const dots = new DotScheduler(200);
const paths = new Map<string, { path: SVGPathElement; length: number; direction: Direction }>();
const dotLayer = svgEl("g", { "aria-hidden": "true" });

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

/** The procedurally drawn body (decorative; the organs carry the meaning). */
function anatomyLayer(): SVGGElement {
  const body = anatomy(1414, 500);
  const g = svgEl("g", { class: "anatomy", "aria-hidden": "true" });
  const byStyle = new Map<string, string>();
  for (const [d, w, o] of body.nerves)
    byStyle.set(`${w}|${o}`, `${byStyle.get(`${w}|${o}`) ?? ""}${d}`);
  const nerves = svgEl("g", { class: "anatomy-nerves" });
  for (const [k, d] of byStyle) {
    const [w, o] = k.split("|");
    nerves.append(svgEl("path", { d, "stroke-width": w ?? 1, "stroke-opacity": o ?? 0.3 }));
  }
  for (const limb of [body.armL, body.armR, body.legL, body.legR]) {
    nerves.append(
      svgEl("path", { d: smooth(limb.slice(1)), "stroke-width": 1.4, "stroke-opacity": 0.8 }),
    );
  }
  nerves.append(
    svgEl("path", { d: "M500 150L500 188", "stroke-width": 3.2, "stroke-opacity": 0.9 }),
  );
  const cordD = smooth(body.cord);
  g.append(
    nerves,
    svgEl("path", { class: "anatomy-cord-glow", d: cordD }),
    svgEl("path", { class: "anatomy-cord", d: cordD }),
    svgEl("path", { class: "anatomy-sulci", d: body.sulci.join("") }),
  );
  const dots = (pts: Dot[], cls: string, opacity?: number) => {
    const group = svgEl("g", { class: cls, ...(opacity ? { "fill-opacity": opacity } : {}) });
    for (const [x, y, r] of pts)
      group.append(svgEl("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(2) }));
    return group;
  };
  g.append(dots(body.dust, "anatomy-points", 0.5));
  [0.3, 0.5, 0.72, 0.95].forEach((o, i) => {
    g.append(dots(body.brain[i] ?? [], "anatomy-points", o));
  });
  g.append(dots(body.lit, "anatomy-lit"));
  return g;
}

const LABEL_EDGE = { "-1": 330, "1": 670 } as const;

function organGroup(o: Organ): SVGGElement {
  const g = svgEl("g", {
    class: "organ",
    "data-id": o.id,
    tabindex: 0,
    role: "button",
    "aria-haspopup": "dialog",
  });
  const edge = LABEL_EDGE[o.side];
  const elbow = o.side < 0 ? Math.min(o.x - 24, edge + 40) : Math.max(o.x + 24, edge - 40);
  const textX = edge + o.side * 10;
  const anchor = o.side < 0 ? "end" : "start";
  // A generous invisible hit area over the label makes it easy to click.
  g.append(
    svgEl("rect", {
      class: "organ-hit",
      x: o.side < 0 ? edge - 250 : edge,
      y: o.ly - 26,
      width: 250,
      height: 50,
    }),
  );
  const callout = svgEl("g", { class: "organ-callout" });
  callout.append(
    svgEl("polyline", {
      class: "organ-leader",
      points: `${o.x},${o.y} ${elbow},${o.ly} ${edge},${o.ly}`,
    }),
  );
  const label = svgEl("text", {
    class: "organ-label",
    x: textX,
    y: o.ly - 5,
    "text-anchor": anchor,
  });
  label.textContent = o.biology;
  const sub = svgEl("text", { class: "organ-sub", x: textX, y: o.ly + 15, "text-anchor": anchor });
  sub.textContent = o.label;
  callout.append(label, sub);
  const marker = svgEl("g", { class: "organ-marker", transform: `translate(${o.x} ${o.y})` });
  marker.append(svgEl("circle", { class: "organ-ring", r: 14 }));
  g.append(callout, marker);
  g.addEventListener("click", () => openOrgan(o.id, g));
  g.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      ev.stopPropagation();
      openOrgan(o.id, g);
    }
  });
  return g;
}

function renderMap(map: BodyMap): void {
  const svg = $<SVGSVGElement>("map");
  svg.setAttribute("viewBox", HOME.join(" "));
  const title = svg.querySelector("title");
  svg.replaceChildren(...(title ? [title] : []));
  svg.append(anatomyLayer());
  const edgeLayer = svgEl("g", { "aria-hidden": "true" });
  for (const e of map.edges) {
    const a = organById(e.from);
    const b = organById(e.to);
    const route =
      e.via ??
      (a && b
        ? ([
            [a.x, a.y],
            [b.x, b.y],
          ] as [number, number][])
        : []);
    const path = svgEl("path", { class: `edge edge--${e.direction}`, d: smooth(route) });
    edgeLayer.append(path);
    paths.set(e.id, { path, length: 0, direction: e.direction });
  }
  svg.append(edgeLayer, dotLayer);
  for (const o of map.organs) svg.append(organGroup(o));
  for (const p of paths.values()) p.length = p.path.getTotalLength();
  renderMini(map);
}

// ---------- camera: glide the view box to an organ and back ----------

const HOME = [0, 0, 1000, 720];
let viewBox = [...HOME];
let glideFrame = 0;

function setViewBox(vb: number[]): void {
  viewBox = vb;
  $<SVGSVGElement>("map").setAttribute("viewBox", vb.map((v) => v.toFixed(1)).join(" "));
}

let glideTimer: number | undefined;

function glide(to: number[]): void {
  cancelAnimationFrame(glideFrame);
  window.clearTimeout(glideTimer);
  if (!state.motion) {
    setViewBox(to);
    return;
  }
  const from = [...viewBox];
  const start = performance.now();
  const step = () => {
    const t = Math.min(1, (performance.now() - start) / 450);
    const k = easeOut(t);
    setViewBox(from.map((v, i) => v + ((to[i] ?? v) - v) * k));
    if (t < 1) glideFrame = requestAnimationFrame(step);
  };
  glideFrame = requestAnimationFrame(step);
  // Animation frames pause in background tabs; always land on the target.
  glideTimer = window.setTimeout(() => {
    cancelAnimationFrame(glideFrame);
    setViewBox(to);
  }, 600);
}

function focusOn(o: Organ): void {
  const w = 620;
  const h = (w * 720) / 1000;
  const labelX = o.side < 0 ? LABEL_EDGE["-1"] - 120 : LABEL_EDGE["1"] + 120;
  const cx = (o.x + labelX) / 2;
  const cy = (o.y + o.ly) / 2;
  const x = Math.max(0, Math.min(1000 - w, cx - w / 2));
  const y = Math.max(0, Math.min(720 - h, cy - h / 2));
  glide([x, y, w, h]);
}

function applyShow(): void {
  for (const p of paths.values()) p.path.classList.toggle("is-hidden", !state.show[p.direction]);
}

// ---------- corner constellation ----------

function renderMini(map: BodyMap): void {
  const svg = $<SVGSVGElement>("mini");
  svg.setAttribute("viewBox", map.viewBox.join(" "));
  svg.replaceChildren();
  for (const e of map.edges) {
    const a = organById(e.from);
    const b = organById(e.to);
    if (a && b)
      svg.append(svgEl("line", { class: "mini-edge", x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }
  for (const o of map.organs)
    svg.append(svgEl("circle", { class: "mini-node", "data-id": o.id, cx: o.x, cy: o.y, r: 22 }));
}

function pulseMini(organ: string): void {
  const node = document.querySelector(`.mini-node[data-id="${organ}"]`);
  if (!node) return;
  node.classList.add("is-hot");
  window.setTimeout(() => node.classList.remove("is-hot"), 700);
}

// ---------- health everywhere ----------

function renderHealth(): void {
  const map = state.map;
  if (!map) return;
  const rows: HTMLTableRowElement[] = [];
  for (const o of map.organs) {
    const v = verdict(o.id);
    const g = document.querySelector<SVGGElement>(`.organ[data-id="${o.id}"]`);
    if (g) {
      g.querySelector(".organ-glyph")?.remove();
      const mark = glyph(v.color);
      mark.setAttribute("transform", "scale(0.7)");
      g.querySelector(".organ-marker")?.append(mark);
      g.querySelector(".organ-ring")?.setAttribute("stroke", `var(--health-${v.color})`);
      g.setAttribute(
        "aria-label",
        `${organName(o)}: ${STATUS_WORD[v.color]}, ${v.reason}. Open organ file.`,
      );
    }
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
  const active = map.organs.filter((o) => verdict(o.id).color === "green").length;
  $<HTMLElement>("mini-caption").textContent = state.connected
    ? `${plural(active, "organ")} active in the last minute.`
    : "Not connected.";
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

function renderSignals(): void {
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

function openOrgan(id: string, from?: HTMLElement | SVGElement): void {
  state.selected = id;
  state.returnFocus = from;
  for (const g of document.querySelectorAll(".organ"))
    g.classList.toggle("is-selected", g.getAttribute("data-id") === id);
  $<HTMLElement>("drawer").hidden = false;
  renderDrawer();
  const o = organById(id);
  if (o && state.view === "map") focusOn(o);
  $<HTMLElement>("drawer-title").focus();
}

function closeOrgan(): void {
  if (!state.selected) return;
  state.selected = undefined;
  for (const g of document.querySelectorAll(".organ")) g.classList.remove("is-selected");
  $<HTMLElement>("drawer").hidden = true;
  glide(HOME);
  state.returnFocus?.focus();
}

function renderDrawer(): void {
  const map = state.map;
  const o = state.selected ? organById(state.selected) : undefined;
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
  $<HTMLElement>("drawer-body").replaceChildren(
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
  pulseMini(organ);
  const g = document.querySelector(`.organ[data-id="${organ}"]`);
  if (!g) return;
  g.classList.add("is-flash");
  window.setTimeout(() => g.classList.remove("is-flash"), 150);
}

let animating = false;
function animate(now: number): void {
  const live = dots.tick(now);
  const circles: SVGCircleElement[] = [];
  for (const { dot, t } of live) {
    const p = paths.get(dot.edge);
    if (!p || !state.show[p.direction]) continue;
    const pt = p.path.getPointAtLength(easeOut(t) * p.length);
    circles.push(svgEl("circle", { class: `dot dot--${p.direction}`, cx: pt.x, cy: pt.y, r: 6 }));
  }
  dotLayer.replaceChildren(...circles);
  if (live.length > 0) requestAnimationFrame(animate);
  else animating = false;
}

function play(s: Routed): void {
  if (state.paused) return;
  if (!state.motion || s.edges.length === 0) {
    flash(s.organ);
    return;
  }
  let delay = 0;
  for (const id of s.edges) {
    const p = paths.get(id);
    if (!p) continue;
    dots.add(id, p.length, performance.now() + delay);
    delay += 150;
  }
  window.setTimeout(() => flash(s.organ), delay);
  if (!animating) {
    animating = true;
    requestAnimationFrame(animate);
  }
}

// ---------- status, connection ----------

function renderStatus(): void {
  const dropped = dots.dropped > 0 ? ` · ${dots.dropped} not drawn (too many at once)` : "";
  const paused = state.paused ? " · paused" : "";
  $<HTMLElement>("status").textContent = state.connected
    ? `Live · ${plural(state.count, "signal")}${paused}${dropped}`
    : "Connecting…";
}

function renderData(): void {
  renderSignals();
  renderCounts();
  renderStrip();
  if (state.selected) renderDrawer();
  renderStatus();
}

let staleTimer: number | undefined;
function connect(): void {
  const source = new EventSource("/api/events");
  source.addEventListener("open", () => {
    state.connected = true;
    $<HTMLElement>("banner").hidden = true;
    $<SVGSVGElement>("map").classList.remove("is-stale");
    window.clearTimeout(staleTimer);
    renderStatus();
  });
  source.addEventListener("error", () => {
    $<HTMLElement>("banner").hidden = false;
    window.clearTimeout(staleTimer);
    staleTimer = window.setTimeout(() => {
      state.connected = false;
      $<SVGSVGElement>("map").classList.add("is-stale");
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
    }
    renderData();
  });
  source.addEventListener("health", (ev) => {
    state.health = JSON.parse((ev as MessageEvent<string>).data) as Record<string, Verdict>;
    renderHealth();
  });
}

// ---------- views, toggles ----------

function setView(view: View): void {
  state.view = view;
  for (const v of ["map", "organs", "signals"] as View[])
    $<HTMLElement>(`view-${v}`).hidden = v !== view;
  for (const b of document.querySelectorAll<HTMLButtonElement>(".nav-item")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}

function setPaused(paused: boolean): void {
  state.paused = paused;
  const btn = $<HTMLButtonElement>("pause");
  btn.setAttribute("aria-pressed", String(paused));
  btn.textContent = paused ? "Resume" : "Pause";
  renderStatus();
}

function setLens(open: boolean): void {
  $<HTMLElement>("lens").hidden = !open;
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
  items.push(
    { kind: "view", label: "Body map", run: () => setView("map") },
    { kind: "view", label: "Organs list", run: () => setView("organs") },
    { kind: "view", label: "All signals", run: () => setView("signals") },
    {
      kind: "action",
      label: state.paused ? "Resume" : "Pause",
      run: () => setPaused(!state.paused),
    },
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
let active = 0;

function renderResults(): void {
  const q = $<HTMLInputElement>("search-input").value.trim().toLowerCase();
  results = searchItems()
    .filter((i) => !q || `${i.kind} ${i.label}`.toLowerCase().includes(q))
    .slice(0, 30);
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
  for (const b of document.querySelectorAll<HTMLButtonElement>(".nav-item")) {
    b.addEventListener("click", () => setView((b.dataset.view as View | undefined) ?? "map"));
  }
  $<HTMLButtonElement>("pause").addEventListener("click", () => setPaused(!state.paused));
  $<HTMLButtonElement>("lens-toggle").addEventListener("click", () =>
    setLens($<HTMLElement>("lens").hidden === true),
  );
  $<HTMLButtonElement>("drawer-close").addEventListener("click", closeOrgan);
  $<HTMLButtonElement>("signals-clear").addEventListener("click", () => {
    state.nerveFilter = undefined;
    renderSignals();
  });
  for (const dir of ["afferent", "efferent", "internal"] as Direction[]) {
    $<HTMLInputElement>(`show-${dir}`).addEventListener("change", (ev) => {
      state.show[dir] = (ev.target as HTMLInputElement).checked;
      applyShow();
    });
  }
  $<HTMLInputElement>("show-labels").addEventListener("change", (ev) => {
    $<SVGSVGElement>("map").classList.toggle("no-labels", !(ev.target as HTMLInputElement).checked);
  });
  const motion = $<HTMLInputElement>("show-motion");
  motion.checked = state.motion;
  motion.addEventListener("change", () => {
    state.motion = motion.checked;
  });
  renderQuestions();

  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      openSearch();
      return;
    }
    if ($<HTMLDialogElement>("search").open) return;
    if (ev.key === "Escape") {
      closeOrgan();
      return;
    }
    const target = ev.target instanceof Element ? ev.target : undefined;
    if (target?.closest("button, input, textarea, select, [role=button]")) return;
    if (ev.key === " ") {
      ev.preventDefault();
      setPaused(!state.paused);
    } else if (ev.key === "l" || ev.key === "L") {
      setView(state.view === "organs" ? "map" : "organs");
    } else if (ev.key === "/") {
      ev.preventDefault();
      openSearch();
    }
  });
  // Keep the time strip and relative times current between signals.
  window.setInterval(renderStrip, 20_000);
}

async function start(): Promise<void> {
  const res = await fetch("/api/bodymap");
  const map = (await res.json()) as BodyMap;
  state.map = map;
  if (map.project) $<HTMLElement>("project").textContent = map.project;
  renderMap(map);
  wire();
  setLens(true);
  renderHealth();
  renderData();
  connect();
  // Deep links: #view=signals, #organ=reflex.linter
  const params = new URLSearchParams(location.hash.slice(1));
  const view = params.get("view");
  if (view === "map" || view === "organs" || view === "signals") setView(view);
  const organ = params.get("organ");
  if (organ && organById(organ)) openOrgan(organ);
}

void start();
