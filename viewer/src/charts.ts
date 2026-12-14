/**
 * Nervo's charts (DESIGN.md V3 §8): plain SVG, no dependency, real data only.
 * Lines are 2 px monotone curves with a soft gradient fill, a faint dotted grid,
 * small tabular axis labels, a crosshair with one tooltip for every series
 * (pointer and keyboard), and shaded bands where nothing happened. Every chart
 * has a table view. Colours come from the --series-N tokens, assigned in order.
 */

const SVG = "http://www.w3.org/2000/svg";

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function html<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Series colour by slot (1-based), from the theme tokens. */
export const seriesColor = (slot: number) => `var(--series-${((slot - 1) % 8) + 1})`;

/**
 * Round tick values covering [min, max] with about `count` steps. For counts (`integer`),
 * steps are whole numbers, so an empty or tiny chart never shows "0, 0, 1, 1, 1".
 */
export function niceTicks(min: number, max: number, count = 4, integer = false): number[] {
  if (!(max > min)) return [min, min + 1];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const nice = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const step = integer ? Math.max(1, Math.ceil(nice)) : nice;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 1e-9; v += step)
    ticks.push(Number(v.toFixed(10)));
  if ((ticks.at(-1) ?? 0) < max) ticks.push(Number(((ticks.at(-1) ?? 0) + step).toFixed(10)));
  return ticks;
}

/** Compact numbers for axes: in full under 10,000, then 12K / 3.4M. */
export function compact(n: number): string {
  const a = Math.abs(n);
  if (a < 10_000) return Math.round(n).toLocaleString("en");
  if (a < 1e6) return `${Number((n / 1e3).toFixed(a < 1e5 ? 1 : 0))}K`;
  return `${Number((n / 1e6).toFixed(1))}M`;
}

/**
 * A smooth path through points that never overshoots (monotone cubic,
 * Fritsch–Carlson), so a count never looks negative between two buckets.
 */
export function monotonePath(pts: [number, number][]): string {
  const n = pts.length;
  if (n === 0) return "";
  const p = (i: number) => pts[i] as [number, number];
  if (n === 1) return `M${p(0)[0]},${p(0)[1]}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(p(i + 1)[0] - p(i)[0]);
    slope.push((p(i + 1)[1] - p(i)[1]) / (dx[i] || 1));
  }
  const m: number[] = [slope[0] ?? 0];
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1] ?? 0;
    const b = slope[i] ?? 0;
    m.push(
      a * b <= 0
        ? 0
        : (3 * ((dx[i - 1] ?? 0) + (dx[i] ?? 0))) /
            ((2 * (dx[i] ?? 0) + (dx[i - 1] ?? 0)) / a + ((dx[i] ?? 0) + 2 * (dx[i - 1] ?? 0)) / b),
    );
  }
  m.push(slope[n - 2] ?? 0);
  const f = (v: number) => Number(v.toFixed(2));
  let d = `M${f(p(0)[0])},${f(p(0)[1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (dx[i] ?? 0) / 3;
    d += `C${f(p(i)[0] + h)},${f(p(i)[1] + (m[i] ?? 0) * h)} ${f(p(i + 1)[0] - h)},${f(p(i + 1)[1] - (m[i + 1] ?? 0) * h)} ${f(p(i + 1)[0])},${f(p(i + 1)[1])}`;
  }
  return d;
}

/** Runs of at least `min` empty buckets, as [first, last] index pairs. */
export function idleRuns(values: number[], min = 2): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  values.forEach((v, i) => {
    if (v === 0 && start < 0) start = i;
    if ((v !== 0 || i === values.length - 1) && start >= 0) {
      const end = v === 0 ? i : i - 1;
      if (end - start + 1 >= min) runs.push([start, end]);
      start = -1;
    }
  });
  return runs;
}

export interface Series {
  id: string;
  label: string;
  values: number[];
  /** Categorical slot 1-8; by default the series' position. */
  slot?: number;
}

export interface LineChartOptions {
  /** Bucket starts (ISO), one per value. */
  starts: string[];
  series: Series[];
  /** Formats a bucket start for the x axis and the tooltip. */
  formatX: (iso: string, long: boolean) => string;
  /** The values whose empty runs are shaded as idle (default: the first series). */
  activity?: number[];
  /** Accessible summary (what the chart shows); the table view carries the values. */
  label: string;
  height?: number;
}

export interface LineChart {
  readonly element: HTMLElement;
  update(opts: Partial<LineChartOptions>): void;
  /** Index the crosshair is on, or -1. */
  readonly index: number;
  destroy(): void;
}

let uid = 0;

/** A line or area chart with a crosshair, a tooltip, idle bands and a legend for 2+ series. */
export function lineChart(opts: LineChartOptions): LineChart {
  let o = { height: 220, ...opts };
  const id = `nc${++uid}`;
  const root = html("figure", "chart chart--line");
  const legend = html("ul", "chart-legend");
  const svg = el("svg", { class: "chart-svg", role: "img", tabindex: 0 });
  const tip = html("div", "chart-tip");
  tip.hidden = true;
  tip.setAttribute("aria-hidden", "true");
  const live = html("p", "visually-hidden");
  live.setAttribute("aria-live", "polite");
  root.append(legend, svg, tip, live);
  let width = 600;
  let index = -1;
  let cross: SVGLineElement | undefined;
  let dots: SVGCircleElement[] = [];
  const pad = { top: 12, right: 12, bottom: 24, left: 44 };

  const geom = () => {
    const n = o.starts.length;
    const all = o.series.flatMap((s) => s.values);
    const ticks = niceTicks(0, Math.max(1, ...all), 4, all.every(Number.isInteger));
    const top = ticks.at(-1) ?? 1;
    const w = Math.max(10, width - pad.left - pad.right);
    const h = o.height - pad.top - pad.bottom;
    const x = (i: number) => pad.left + (n <= 1 ? w / 2 : (i * w) / (n - 1));
    const y = (v: number) => pad.top + h - (v / top) * h;
    return { n, ticks, x, y, w, h };
  };

  function render(): void {
    const g = geom();
    svg.setAttribute("viewBox", `0 0 ${width} ${o.height}`);
    svg.setAttribute("height", String(o.height));
    svg.setAttribute("aria-label", o.label);
    svg.replaceChildren();
    const defs = el("defs");
    svg.append(defs);
    // Idle bands first, so everything draws over them.
    const activity = o.activity ?? o.series[0]?.values ?? [];
    const step = g.n > 1 ? g.w / (g.n - 1) : g.w;
    for (const [a, b] of idleRuns(activity)) {
      const x0 = Math.max(pad.left, g.x(a) - step / 2);
      const x1 = Math.min(pad.left + g.w, g.x(b) + step / 2);
      svg.append(
        el("rect", {
          class: "chart-idle",
          x: x0,
          y: pad.top,
          width: Math.max(0, x1 - x0),
          height: g.h,
        }),
      );
    }
    for (const t of g.ticks) {
      svg.append(
        el("line", {
          class: "chart-grid",
          x1: pad.left,
          x2: pad.left + g.w,
          y1: g.y(t),
          y2: g.y(t),
        }),
      );
      const label = el("text", {
        class: "chart-axis",
        x: pad.left - 8,
        y: g.y(t) + 4,
        "text-anchor": "end",
      });
      label.textContent = compact(t);
      svg.append(label);
    }
    // About six x labels, never overlapping.
    const every = Math.max(1, Math.ceil(g.n / Math.max(2, Math.floor(g.w / 90))));
    for (let i = 0; i < g.n; i += every) {
      const label = el("text", {
        class: "chart-axis",
        x: g.x(i),
        y: o.height - 6,
        "text-anchor": "middle",
      });
      label.textContent = o.formatX(o.starts[i] ?? "", false);
      svg.append(label);
    }
    o.series.forEach((s, k) => {
      const color = seriesColor(s.slot ?? k + 1);
      const pts = s.values.map((v, i): [number, number] => [g.x(i), g.y(v)]);
      const line = monotonePath(pts);
      const grad = el("linearGradient", { id: `${id}-g${k}`, x1: 0, x2: 0, y1: 0, y2: 1 });
      const s0 = el("stop", { offset: "0%" });
      s0.style.stopColor = color;
      s0.style.stopOpacity = "0.18";
      const s1 = el("stop", { offset: "100%" });
      s1.style.stopColor = color;
      s1.style.stopOpacity = "0";
      grad.append(s0, s1);
      defs.append(grad);
      if (pts.length > 1) {
        const area = el("path", {
          class: "chart-area",
          d: `${line}L${pts.at(-1)?.[0]},${pad.top + g.h}L${pts[0]?.[0]},${pad.top + g.h}Z`,
          fill: `url(#${id}-g${k})`,
        });
        svg.append(area);
      }
      const path = el("path", { class: "chart-line", d: line });
      path.style.stroke = color;
      svg.append(path);
    });
    cross = el("line", {
      class: "chart-cross",
      y1: pad.top,
      y2: pad.top + g.h,
      visibility: "hidden",
    });
    svg.append(cross);
    dots = o.series.map((s, k) => {
      const c = el("circle", { class: "chart-dot", r: 4, visibility: "hidden" });
      c.style.fill = seriesColor(s.slot ?? k + 1);
      svg.append(c);
      return c;
    });
    // The hit area is the whole plot: the crosshair finds the nearest bucket.
    const hit = el("rect", {
      class: "chart-hit",
      x: pad.left,
      y: pad.top,
      width: g.w,
      height: g.h,
    });
    svg.append(hit);
    legend.hidden = o.series.length < 2;
    legend.replaceChildren(
      ...o.series.map((s, k) => {
        const li = html("li", "chart-key");
        const swatch = html("span", "chart-key-line");
        swatch.style.backgroundColor = seriesColor(s.slot ?? k + 1);
        li.append(swatch, document.createTextNode(s.label));
        return li;
      }),
    );
    if (index >= 0) show(Math.min(index, g.n - 1));
  }

  function show(i: number): void {
    const g = geom();
    if (i < 0 || i >= g.n || !cross) {
      index = -1;
      tip.hidden = true;
      cross?.setAttribute("visibility", "hidden");
      for (const d of dots) d.setAttribute("visibility", "hidden");
      return;
    }
    index = i;
    const x = g.x(i);
    cross.setAttribute("x1", String(x));
    cross.setAttribute("x2", String(x));
    cross.setAttribute("visibility", "visible");
    o.series.forEach((s, k) => {
      const d = dots[k];
      if (!d) return;
      d.setAttribute("cx", String(x));
      d.setAttribute("cy", String(g.y(s.values[i] ?? 0)));
      d.setAttribute("visibility", "visible");
    });
    const when = o.formatX(o.starts[i] ?? "", true);
    tip.replaceChildren(html("p", "chart-tip-when", when));
    for (const [k, s] of o.series.entries()) {
      const row = html("p", "chart-tip-row");
      const key = html("span", "chart-key-line");
      key.style.backgroundColor = seriesColor(s.slot ?? k + 1);
      row.append(
        key,
        html("strong", "chart-tip-value", (s.values[i] ?? 0).toLocaleString("en")),
        html("span", "chart-tip-label", s.label),
      );
      tip.append(row);
    }
    tip.hidden = false;
    const left = (x / width) * 100;
    tip.style.left = `${left}%`;
    tip.classList.toggle("chart-tip--left", left > 60);
    live.textContent = `${when}: ${o.series.map((s) => `${s.label} ${(s.values[i] ?? 0).toLocaleString("en")}`).join(", ")}`;
  }

  svg.addEventListener("pointermove", (ev) => {
    const r = svg.getBoundingClientRect();
    if (!r.width) return;
    const g = geom();
    const px = ((ev.clientX - r.left) / r.width) * width;
    const i = g.n <= 1 ? 0 : Math.round(((px - pad.left) / g.w) * (g.n - 1));
    show(Math.max(0, Math.min(g.n - 1, i)));
  });
  svg.addEventListener("pointerleave", () => show(-1));
  svg.addEventListener("blur", () => show(-1));
  svg.addEventListener("keydown", (ev) => {
    const n = o.starts.length;
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n };
    if (ev.key === "Escape") return show(-1);
    const d = moves[ev.key];
    if (d === undefined) return;
    ev.preventDefault();
    show(Math.max(0, Math.min(n - 1, (index < 0 ? (d > 0 ? -1 : n) : index) + d)));
  });

  const ro =
    "ResizeObserver" in window
      ? new ResizeObserver(() => {
          const w = Math.round(root.clientWidth);
          if (w > 0 && w !== width) {
            width = w;
            render();
          }
        })
      : undefined;
  ro?.observe(root);
  render();
  return {
    element: root,
    get index() {
      return index;
    },
    update(next) {
      o = { ...o, ...next };
      render();
    },
    destroy() {
      ro?.disconnect();
      root.remove();
    },
  };
}

/** A 12-point trend line for a KPI card: the earlier points in the de-emphasis colour, the last one in the accent. */
export function sparkline(values: number[], label: string, w = 96, h = 28): SVGSVGElement {
  const svg = el("svg", {
    class: "spark",
    viewBox: `0 0 ${w} ${h}`,
    width: w,
    height: h,
    role: "img",
    "aria-label": label,
  });
  const top = Math.max(1, ...values);
  const n = values.length;
  const pts = values.map((v, i): [number, number] => [
    n <= 1 ? w / 2 : 2 + (i * (w - 4)) / (n - 1),
    h - 3 - (v / top) * (h - 6),
  ]);
  svg.append(el("path", { class: "spark-line", d: monotonePath(pts) }));
  const last = pts.at(-1);
  if (last) svg.append(el("circle", { class: "spark-end", cx: last[0], cy: last[1], r: 2.5 }));
  return svg;
}

export interface Part {
  label: string;
  value: number;
  /** Categorical slot (or a status class via `className`). */
  slot?: number;
  className?: string;
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) =>
    [cx + r * Math.sin(a), cy - r * Math.cos(a)].map((v) => v.toFixed(2)).join(",");
  return `M${p(a0)}A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}`;
};

/** A donut of segmented arcs with 2 px gaps and a centre label. Parts at zero draw nothing. */
export function donut(
  parts: Part[],
  centre: { value: string; label: string },
  size = 140,
): HTMLElement {
  const fig = html("figure", "chart chart--donut");
  const svg = el("svg", {
    class: "donut",
    viewBox: `0 0 ${size} ${size}`,
    width: size,
    height: size,
    role: "img",
  });
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  svg.setAttribute(
    "aria-label",
    `${centre.label}: ${centre.value}. ${parts.map((p) => `${p.label} ${p.value.toLocaleString("en")}`).join(", ")}`,
  );
  const r = size / 2 - 10;
  const c = size / 2;
  svg.append(el("circle", { class: "donut-track", cx: c, cy: c, r }));
  if (total > 0) {
    const gap = 2 / r;
    let a = 0;
    parts.forEach((p, k) => {
      if (p.value <= 0) return;
      const sweep = (p.value / total) * Math.PI * 2;
      const seg = el("path", {
        class: `donut-seg ${p.className ?? ""}`.trim(),
        d: arc(c, c, r, a + gap / 2, a + Math.max(gap, sweep - gap / 2)),
      });
      if (!p.className) seg.style.stroke = seriesColor(p.slot ?? k + 1);
      const t = el("title");
      t.textContent = `${p.label}: ${p.value.toLocaleString("en")} (${Math.round((p.value / total) * 100)}%)`;
      seg.append(t);
      svg.append(seg);
      a += sweep;
    });
  }
  const v = el("text", { class: "donut-value", x: c, y: c + 2, "text-anchor": "middle" });
  v.textContent = centre.value;
  const l = el("text", { class: "donut-label", x: c, y: c + 20, "text-anchor": "middle" });
  l.textContent = centre.label;
  svg.append(v, l);
  const legend = html("ul", "chart-legend chart-legend--stack");
  parts.forEach((p, k) => {
    const li = html("li", "chart-key");
    const sw = html("span", `chart-key-box ${p.className ?? ""}`.trim());
    if (!p.className) sw.style.backgroundColor = seriesColor(p.slot ?? k + 1);
    li.append(
      sw,
      document.createTextNode(`${p.label} `),
      html("strong", "", p.value.toLocaleString("en")),
    );
    legend.append(li);
  });
  fig.append(svg, legend);
  return fig;
}

/** Horizontal floating bars for one series (one hue, so no legend): value at the tip. */
export function bars(parts: Part[], label: string): HTMLElement {
  const fig = html("figure", "chart chart--bars");
  fig.setAttribute("aria-label", label);
  const top = Math.max(1, ...parts.map((p) => p.value));
  const list = html("ol", "bars");
  for (const p of parts) {
    const li = html("li", "bar-row");
    const track = html("span", "bar-track");
    const fill = html("span", "bar-fill");
    fill.style.width = `${(Math.max(0, p.value) / top) * 100}%`;
    fill.style.backgroundColor = seriesColor(p.slot ?? 1);
    track.append(fill);
    li.append(
      html("span", "bar-label", p.label),
      track,
      html("span", "bar-value", p.value.toLocaleString("en")),
    );
    li.title = `${p.label}: ${p.value.toLocaleString("en")}`;
    list.append(li);
  }
  fig.append(list);
  return fig;
}

/** A segmented gauge: `value` of `max` as lit segments, with the number and a word beside it. */
export function gauge(value: number, max: number, label: string, segments = 10): HTMLElement {
  const fig = html("figure", "chart chart--gauge");
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const lit = Math.round(ratio * segments);
  const row = html("div", "gauge");
  row.setAttribute("role", "meter");
  row.setAttribute("aria-valuemin", "0");
  row.setAttribute("aria-valuemax", String(max));
  row.setAttribute("aria-valuenow", String(value));
  row.setAttribute("aria-label", label);
  for (let i = 0; i < segments; i++)
    row.append(html("span", i < lit ? "gauge-seg is-lit" : "gauge-seg"));
  fig.append(row, html("p", "gauge-text", `${Math.round(ratio * 100)}% · ${label}`));
  return fig;
}

/** The table view every chart has: the same numbers, readable without the picture. */
export function tableView(
  caption: string,
  columns: string[],
  rows: (string | number)[][],
): HTMLTableElement {
  const table = html("table", "chart-table");
  const cap = html("caption", "", caption);
  const head = html("thead");
  const tr = html("tr");
  for (const c of columns) {
    const th = html("th", "chart-cell", c);
    th.scope = "col";
    tr.append(th);
  }
  head.append(tr);
  const body = html("tbody");
  for (const r of rows) {
    const row = html("tr");
    r.forEach((v, i) => {
      const cell = html(
        i === 0 ? "th" : "td",
        typeof v === "number" ? "chart-cell num" : "chart-cell",
        typeof v === "number" ? v.toLocaleString("en") : v,
      );
      if (i === 0) (cell as HTMLTableCellElement).scope = "row";
      row.append(cell);
    });
    body.append(row);
  }
  table.append(cap, head, body);
  return table;
}
