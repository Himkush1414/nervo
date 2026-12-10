import { DotScheduler, easeOut, Ring } from "./scheduler.js";

interface Organ {
  id: string;
  biology: string;
  label: string;
  purpose: string;
  x: number;
  y: number;
}
interface Edge {
  id: string;
  from: string;
  to: string;
  direction: "afferent" | "efferent" | "internal";
  nerves: string[];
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
}
type Color = "green" | "blue" | "amber" | "red" | "gray";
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
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
const svgEl = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

const state = {
  map: undefined as BodyMap | undefined,
  health: {} as Record<string, Verdict>,
  selected: undefined as string | undefined,
  paused: false,
  signals: new Ring<Routed>(5000),
  count: 0,
  connected: false,
};
const dots = new DotScheduler(200);
const paths = new Map<
  string,
  { path: SVGPathElement; length: number; direction: Edge["direction"] }
>();
const dotLayer = svgEl("g", { "aria-hidden": "true" });

function edgePath(a: Organ, b: Organ): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  // Bend each nerve a little so two-way pairs don't overlap.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = 28;
  return `M ${a.x} ${a.y} Q ${mx - (dy / len) * bend} ${my + (dx / len) * bend} ${b.x} ${b.y}`;
}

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
  } else {
    g.append(svgEl("circle", { r: 10, fill }));
  }
  return g;
}

function organName(o: Organ): string {
  return `${o.biology}, ${o.label}`;
}

function renderMap(map: BodyMap): void {
  const svg = $<SVGSVGElement>("map");
  svg.setAttribute("viewBox", map.viewBox.join(" "));
  const title = svg.querySelector("title");
  svg.replaceChildren(...(title ? [title] : []));
  // Our own simple body outline: head, neck, torso, arms. Decorative only.
  svg.append(
    svgEl("path", {
      class: "body-shape",
      "aria-hidden": "true",
      d: "M500 10 a90 90 0 1 1 -0.1 0 Z M455 175 h90 v30 h-90 Z M380 205 h240 q60 0 80 60 l90 190 q10 30 -20 40 q-25 8 -40 -20 l-80 -160 v300 q0 60 -60 60 h-140 q-60 0 -60 -60 v-300 l-80 160 q-15 28 -40 20 q-30 -10 -20 -40 l90 -190 q20 -60 80 -60 Z",
    }),
  );
  const byId = new Map(map.organs.map((o) => [o.id, o]));
  const edgeLayer = svgEl("g", { "aria-hidden": "true" });
  for (const e of map.edges) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) continue;
    const path = svgEl("path", { class: `edge edge--${e.direction}`, d: edgePath(a, b) });
    edgeLayer.append(path);
    paths.set(e.id, { path, length: 0, direction: e.direction });
  }
  svg.append(edgeLayer, dotLayer);
  for (const o of map.organs) {
    const g = svgEl("g", {
      class: "organ",
      "data-id": o.id,
      transform: `translate(${o.x} ${o.y})`,
      tabindex: 0,
      role: "button",
    });
    g.append(svgEl("circle", { class: "organ-ring", r: 28 }));
    const label = svgEl("text", { class: "organ-label", y: 50, "text-anchor": "middle" });
    label.textContent = o.biology;
    const sub = svgEl("text", { class: "organ-sub", y: 68, "text-anchor": "middle" });
    sub.textContent = o.label;
    g.append(label, sub);
    g.addEventListener("click", () => select(o.id));
    g.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        ev.stopPropagation();
        select(o.id);
      }
    });
    svg.append(g);
  }
  for (const p of paths.values()) p.length = p.path.getTotalLength();
  renderHealth();
}

function verdict(id: string): Verdict {
  return state.health[id] ?? { color: "gray", reason: "no data yet" };
}

function renderHealth(): void {
  const map = state.map;
  if (!map) return;
  const rows: HTMLTableRowElement[] = [];
  for (const o of map.organs) {
    const v = state.connected ? verdict(o.id) : { color: "gray" as Color, reason: "disconnected" };
    const g = document.querySelector<SVGGElement>(`.organ[data-id="${o.id}"]`);
    if (g) {
      g.querySelector(".organ-glyph")?.remove();
      g.append(glyph(v.color));
      g.querySelector(".organ-ring")?.setAttribute("stroke", `var(--health-${v.color})`);
      g.setAttribute("aria-label", `${organName(o)}: ${STATUS_WORD[v.color]}, ${v.reason}`);
    }
    const tr = document.createElement("tr");
    const name = document.createElement("td");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "control";
    btn.textContent = o.biology;
    btn.addEventListener("click", () => select(o.id));
    name.append(btn);
    const what = document.createElement("td");
    what.textContent = o.label;
    const health = document.createElement("td");
    health.className = `health health--${v.color}`;
    health.textContent = `${STATUS_WORD[v.color]} (${v.reason})`;
    tr.append(name, what, health);
    rows.push(tr);
  }
  $<HTMLTableSectionElement>("organ-rows").replaceChildren(...rows);
  if (state.selected) renderDetails();
}

function time(ts: string): string {
  return new Date(ts).toLocaleTimeString([], { hour12: false });
}

function signalItem(s: Routed): HTMLLIElement {
  const li = document.createElement("li");
  li.className = "feed-item";
  const t = document.createElement("span");
  t.className = "feed-time";
  t.textContent = `${time(s.ts)} `;
  const n = document.createElement("span");
  n.className = "feed-nerve";
  n.textContent = s.nerve;
  li.append(t, n, document.createTextNode(s.summary ? ` · ${s.summary}` : ` · ${s.source}`));
  return li;
}

function renderFeed(): void {
  const items = state.signals.newest(50);
  $<HTMLElement>("feed-empty").hidden = items.length > 0;
  $<HTMLOListElement>("feed-list").replaceChildren(...items.map(signalItem));
}

function renderDetails(): void {
  const map = state.map;
  const o = map?.organs.find((x) => x.id === state.selected);
  const body = $<HTMLDivElement>("details-body");
  $<HTMLElement>("details-empty").hidden = Boolean(o);
  body.hidden = !o;
  if (!o || !map) return;
  const v = verdict(o.id);
  const h = document.createElement("h3");
  h.textContent = organName(o);
  const p = document.createElement("p");
  p.textContent = o.purpose;
  const status = document.createElement("p");
  status.className = `health health--${v.color}`;
  status.textContent = `${STATUS_WORD[v.color]}: ${v.reason}`;
  const nerves = (dir: "in" | "out") => {
    const list = map.edges
      .filter((e) => (dir === "in" ? e.to : e.from) === o.id)
      .flatMap((e) => e.nerves);
    return [...new Set(list)].join(", ") || "none";
  };
  const io = document.createElement("p");
  io.className = "muted";
  io.textContent = `Receives: ${nerves("in")}. Sends: ${nerves("out")}.`;
  const recentTitle = document.createElement("h3");
  recentTitle.textContent = "Its recent signals";
  const recent = state.signals.newest(20, (s) => s.organ === o.id || s.source === o.id);
  const list = document.createElement("ol");
  list.className = "feed-list";
  list.append(...recent.map(signalItem));
  const none = document.createElement("p");
  none.className = "muted";
  none.textContent = "None yet.";
  body.replaceChildren(h, p, status, io, recentTitle, recent.length > 0 ? list : none);
}

function select(id: string | undefined): void {
  state.selected = id;
  for (const g of document.querySelectorAll(".organ")) {
    g.classList.toggle("is-selected", g.getAttribute("data-id") === id);
  }
  renderDetails();
}

function flash(organ: string): void {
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
    if (!p) continue;
    const pt = p.path.getPointAtLength(easeOut(t) * p.length);
    circles.push(svgEl("circle", { class: `dot--${p.direction}`, cx: pt.x, cy: pt.y, r: 6 }));
  }
  dotLayer.replaceChildren(...circles);
  if (live.length > 0) requestAnimationFrame(animate);
  else animating = false;
}

function play(s: Routed): void {
  if (state.paused) return;
  if (reducedMotion.matches || s.edges.length === 0) {
    flash(s.organ);
    return;
  }
  let delay = 0;
  for (const id of s.edges) {
    const p = paths.get(id);
    if (!p) continue;
    const start = performance.now() + delay;
    dots.add(id, p.length, start);
    delay += 150;
  }
  window.setTimeout(() => flash(s.organ), delay);
  if (!animating) {
    animating = true;
    requestAnimationFrame(animate);
  }
}

function renderStatus(): void {
  const dropped = dots.dropped > 0 ? ` · ${dots.dropped} not drawn (too many at once)` : "";
  const paused = state.paused ? " · paused" : "";
  $<HTMLElement>("status").textContent = state.connected
    ? `Live · ${state.count} signal${state.count === 1 ? "" : "s"}${paused}${dropped}`
    : "Connecting…";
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
    renderFeed();
    if (state.selected) renderDetails();
    renderStatus();
  });
  source.addEventListener("health", (ev) => {
    state.health = JSON.parse((ev as MessageEvent<string>).data) as Record<string, Verdict>;
    renderHealth();
  });
}

function setPaused(paused: boolean): void {
  state.paused = paused;
  const btn = $<HTMLButtonElement>("pause");
  btn.setAttribute("aria-pressed", String(paused));
  btn.textContent = paused ? "Resume" : "Pause";
  renderStatus();
}

function setList(on: boolean): void {
  $<HTMLButtonElement>("toggle-list").setAttribute("aria-pressed", String(on));
  $<HTMLTableElement>("organ-table").hidden = !on;
  $<SVGSVGElement>("map").style.display = on ? "none" : "";
}

async function start(): Promise<void> {
  const res = await fetch("/api/bodymap");
  const map = (await res.json()) as BodyMap;
  state.map = map;
  if (map.project) $<HTMLElement>("project").textContent = `· ${map.project}`;
  renderMap(map);
  $<HTMLButtonElement>("pause").addEventListener("click", () => setPaused(!state.paused));
  $<HTMLButtonElement>("toggle-list").addEventListener("click", () =>
    setList($<HTMLTableElement>("organ-table").hidden === true),
  );
  document.addEventListener("keydown", (ev) => {
    const target = ev.target as HTMLElement;
    if (target.closest("button, input, textarea, select, [role=button]")) return;
    if (ev.key === " ") {
      ev.preventDefault();
      setPaused(!state.paused);
    } else if (ev.key === "l" || ev.key === "L") {
      setList($<HTMLTableElement>("organ-table").hidden === true);
    }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") select(undefined);
  });
  connect();
}

void start();
