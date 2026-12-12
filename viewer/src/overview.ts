/**
 * The Overview page (DESIGN.md V3 §9): a date range, KPI cards that switch the
 * main chart, an organs table, and small charts. Every number comes from the
 * hub's /api/metrics (the event log) and /api/history (git); nothing is made up.
 */
import { bars, donut, gauge, type LineChart, lineChart, sparkline, tableView } from "./charts.js";

type Bucket = "hour" | "day";
type MetricId =
  | "signals"
  | "sessions"
  | "lint_runs"
  | "floor_findings"
  | "reflex_findings"
  | "polish_findings"
  | "clean_runs"
  | "mcp_calls"
  | "chat_turns"
  | "chat_tokens"
  | "actions"
  | "blocked";

export interface Metrics {
  from: string;
  to: string;
  bucket: Bucket;
  starts: string[];
  series: Record<MetricId, number[]>;
  totals: Record<MetricId, number>;
  previous: Record<MetricId, number>;
  bySource: Record<string, number>;
  since?: string;
  definitions: Record<MetricId, { label: string; definition: string }>;
}

interface Commit {
  sha: string;
  ts: string;
  subject: string;
  pr?: number;
  branch?: string;
}
interface History {
  available: boolean;
  reason?: string;
  commits: Commit[];
}

export interface OrganRow {
  id: string;
  name: string;
  what: string;
  /** Health as a word and a glyph (never colour alone), plus the colour key. */
  health: { word: string; glyph: string; color: string };
}

export interface OverviewDeps {
  host: HTMLElement;
  fetchJson: <T>(url: string) => Promise<T>;
  organs: () => OrganRow[];
  openOrgan: (id: string, from: HTMLElement) => void;
  now?: () => number;
}

export interface Overview {
  /** Loads (or reloads) the data for the current range. */
  refresh(): Promise<void>;
  readonly metric: string;
}

type Preset = "today" | "7d" | "30d" | "custom";
const DAY = 86_400_000;
const KPIS = ["signals", "lint_runs", "floor_findings", "mcp_calls", "chat_turns", "prs"] as const;
type Kpi = (typeof KPIS)[number];
/** Sources that are part of the hub rather than an organ, in words. */
const HUB_SOURCES: Record<string, string> = {
  "hub.chat": "Chat",
  "hub.gateway": "Gateway",
  "brain.echo": "Echo brain (simulated)",
  "brain.ollama": "Local model (Ollama)",
};
export function sourceName(id: string, organs: Map<string, string>): string {
  return (
    organs.get(id) ?? HUB_SOURCES[id] ?? (id.startsWith("brain.") ? `Brain: ${id.slice(6)}` : id)
  );
}
/** Metrics where a rise is bad news; the rest are neutral (more activity is not good or bad). */
const UP_IS_BAD = new Set<string>(["floor_findings", "blocked"]);

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text?: string,
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function icon(name: string, size = ""): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", size ? `icon icon--${size}` : "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `icons.svg#i-${name}`);
  svg.append(use);
  return svg;
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const isoDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** The period a preset covers, `shift` periods back (0 = the latest). */
export function rangeFor(
  preset: Preset,
  shift: number,
  now: number,
  custom?: { from: number; to: number },
): { from: number; to: number; bucket: Bucket } {
  let from: number;
  let to: number;
  if (preset === "custom" && custom) {
    from = custom.from;
    to = custom.to;
    const span = to - from;
    from -= shift * span;
    to -= shift * span;
  } else if (preset === "today") {
    from = startOfDay(now) - shift * DAY;
    to = from + DAY;
  } else {
    const days = preset === "7d" ? 7 : 30;
    to = now - shift * days * DAY;
    from = to - days * DAY;
  }
  return { from, to, bucket: to - from <= 2 * DAY ? "hour" : "day" };
}

const PRESET_WORDS: Record<Preset, string> = {
  today: "today",
  "7d": "the last 7 days",
  "30d": "the last 30 days",
  custom: "this range",
};

/** "↑ 12% vs previous period", with a tone that says whether that is good news. */
export function delta(now: number, prev: number, metric: string): { text: string; tone: string } {
  if (now === prev)
    return {
      text: now === 0 ? "None in either period" : "Same as the previous period",
      tone: "flat",
    };
  const up = now > prev;
  const tone = UP_IS_BAD.has(metric) ? (up ? "bad" : "good") : "neutral";
  if (prev === 0) return { text: "↑ New: none in the previous period", tone };
  const pct = Math.round(((now - prev) / prev) * 100);
  return {
    text: `${up ? "↑" : "↓"} ${Math.abs(pct)}% ${up ? "up" : "down"} on the previous period`,
    tone,
  };
}

/** Counts merged PRs per bucket from git history. */
export function prSeries(commits: Commit[], starts: string[], end: string): number[] {
  const edges = [...starts.map((s) => Date.parse(s)), Date.parse(end)];
  const out = new Array<number>(starts.length).fill(0);
  for (const c of commits) {
    if (!c.pr) continue;
    const t = Date.parse(c.ts);
    for (let i = 0; i < starts.length; i++)
      if (t >= (edges[i] ?? 0) && t < (edges[i + 1] ?? 0)) {
        out[i] = (out[i] ?? 0) + 1;
        break;
      }
  }
  return out;
}

export function createOverview(deps: OverviewDeps): Overview {
  const now = deps.now ?? Date.now;
  const host = deps.host;
  const state = {
    preset: "7d" as Preset,
    shift: 0,
    custom: undefined as { from: number; to: number } | undefined,
    compare: true,
    metric: "signals" as Kpi,
    sort: { key: "signals", dir: -1 },
    filters: new Set<string>(),
    hidden: new Set<string>(),
    expanded: false,
    metrics: undefined as Metrics | undefined,
    previous: undefined as Metrics | undefined,
    history: undefined as History | undefined,
  };
  let chart: LineChart | undefined;

  // ---------- skeleton ----------
  const header = h("div", "ov-header");
  const title = h("h2", "view-title", "Overview", { id: "overview-title" });
  const rangeBox = h("div", "ov-range", undefined, { role: "group", "aria-label": "Date range" });
  const prev = h("button", "control control--icon", undefined, {
    type: "button",
    "aria-label": "Previous period",
  });
  prev.append(icon("chevron-left", "sm"));
  const next = h("button", "control control--icon", undefined, {
    type: "button",
    "aria-label": "Next period",
  });
  next.append(icon("chevron-right", "sm"));
  const preset = h("select", "ov-select", undefined, { "aria-label": "Period" });
  for (const [v, label] of [
    ["today", "Today"],
    ["7d", "Last 7 days"],
    ["30d", "Last 30 days"],
    ["custom", "Custom range"],
  ] as const)
    preset.append(new Option(label, v, v === state.preset, v === state.preset));
  const customBox = h("span", "ov-custom");
  customBox.hidden = true;
  const fromIn = h("input", "ov-date", undefined, { type: "date", "aria-label": "From" });
  const toIn = h("input", "ov-date", undefined, { type: "date", "aria-label": "To (included)" });
  customBox.append(fromIn, h("span", "muted", "to"), toIn);
  const compareLabel = h("label", "check ov-compare");
  const compare = h("input", "", undefined, { type: "checkbox" });
  compare.checked = state.compare;
  compareLabel.append(compare, document.createTextNode(" Compare with the previous period"));
  const rangeText = h("p", "ov-range-text", "", { role: "status" });
  rangeBox.append(prev, preset, next, customBox, compareLabel);
  header.append(title, rangeBox);

  const empty = h("div", "ov-empty");
  empty.hidden = true;
  empty.append(
    icon("activity"),
    h("p", "ov-empty-line", "No signals in this project yet."),
    h(
      "p",
      "ov-empty-line muted",
      "Run nervo lint here, or start Claude Code with the Nervo plugin, and the numbers fill in.",
    ),
  );
  const kpis = h("div", "ov-kpis", undefined, {
    role: "group",
    "aria-label": "Key numbers: pick one for the chart",
  });
  const main = h("section", "ov-card ov-main", undefined, { "aria-labelledby": "ov-main-title" });
  const mainHead = h("div", "ov-card-head");
  const mainTitle = h("h3", "ov-card-title", "", { id: "ov-main-title" });
  const mainSub = h("p", "ov-card-sub", "");
  mainHead.append(mainTitle, mainSub);
  const chartBox = h("div", "ov-chart");
  const tableDetails = h("details", "ov-details");
  tableDetails.append(h("summary", "", "Table view"));
  main.append(mainHead, chartBox, tableDetails);

  const grid = h("div", "ov-grid");
  const organsCard = h("section", "ov-card ov-organs", undefined, {
    "aria-labelledby": "ov-organs-title",
  });
  const side = h("div", "ov-side");
  grid.append(organsCard, side);
  host.replaceChildren(header, rangeText, empty, kpis, main, grid);

  // Skeletons until the first load: the final layout, without numbers.
  for (let i = 0; i < KPIS.length; i++) kpis.append(h("div", "ov-kpi skeleton"));
  chartBox.append(h("div", "skeleton ov-chart-skeleton"));

  // ---------- data ----------
  const range = () => rangeFor(state.preset, state.shift, now(), state.custom);
  const tz = () => new Date().getTimezoneOffset();
  const query = (r: { from: number; to: number; bucket: Bucket }) =>
    `/api/metrics?from=${new Date(r.from).toISOString()}&to=${new Date(r.to).toISOString()}&bucket=${r.bucket}&tz=${tz()}`;

  async function refresh(): Promise<void> {
    const r = range();
    host.classList.add("is-loading");
    const span = r.to - r.from;
    try {
      const [m, p, hist] = await Promise.all([
        deps.fetchJson<Metrics>(query(r)),
        state.compare
          ? deps.fetchJson<Metrics>(query({ ...r, from: r.from - span, to: r.to - span }))
          : Promise.resolve(undefined),
        state.history ? Promise.resolve(state.history) : deps.fetchJson<History>("/api/history"),
      ]);
      state.metrics = m;
      state.previous = p;
      state.history = hist;
      render();
    } catch (e) {
      rangeText.textContent = `Couldn't load the numbers: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      host.classList.remove("is-loading");
    }
  }

  const fmtX = (bucket: Bucket) => (iso: string, long: boolean) => {
    const d = new Date(iso);
    if (bucket === "hour")
      return long
        ? d.toLocaleString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })
        : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString(
      "en-GB",
      long
        ? { weekday: "short", day: "numeric", month: "short" }
        : { day: "numeric", month: "short" },
    );
  };

  function kpiData(k: Kpi): {
    label: string;
    definition: string;
    values: number[];
    total: number;
    prev: number;
    previous?: number[];
  } {
    const m = state.metrics as Metrics;
    const commits = state.history?.commits ?? [];
    if (k === "prs") {
      const values = prSeries(commits, m.starts, m.to);
      const span = Date.parse(m.to) - Date.parse(m.from);
      const before = commits.filter((c) => {
        const t = Date.parse(c.ts);
        return c.pr && t >= Date.parse(m.from) - span && t < Date.parse(m.from);
      }).length;
      const p = state.previous;
      return {
        label: "Merged PRs",
        definition: state.history?.available
          ? "Pull requests merged into the current branch, from GitHub merge commits in git history."
          : (state.history?.reason ?? "Git history is not available."),
        values,
        total: values.reduce((a, b) => a + b, 0),
        prev: before,
        ...(p ? { previous: prSeries(commits, p.starts, p.to) } : {}),
      };
    }
    const d = m.definitions[k];
    return {
      label: d.label,
      definition: d.definition,
      values: m.series[k],
      total: m.totals[k],
      prev: m.previous[k],
      ...(state.previous ? { previous: state.previous.series[k] } : {}),
    };
  }

  function render(): void {
    const m = state.metrics;
    if (!m) return;
    const r = range();
    next.disabled = r.to >= now() - 60_000;
    const span = `${fmtX("day")(m.from, true)} – ${fmtX("day")(new Date(Date.parse(m.to) - 1).toISOString(), true)}`;
    rangeText.textContent = `${span} · by ${m.bucket}${m.since ? ` · data since ${fmtX("day")(m.since, true)}` : ""}`;
    empty.hidden = Boolean(m.since);
    renderKpis();
    renderMain();
    renderOrgans();
    renderSide();
  }

  /** The event log starts inside this period, so "previous period" has no record to compare with. */
  function noEarlierData(k: Kpi): { text: string; tone: string } | undefined {
    const m = state.metrics as Metrics;
    if (k === "prs" || !m.since || Date.parse(m.since) <= Date.parse(m.from)) return undefined;
    return { text: `No data recorded before ${fmtX("day")(m.since, false)}`, tone: "flat" };
  }

  function renderKpis(): void {
    kpis.replaceChildren(
      ...KPIS.map((k) => {
        const d = kpiData(k);
        const card = h("button", "ov-kpi", undefined, {
          type: "button",
          "aria-pressed": String(state.metric === k),
          "aria-describedby": `ov-def-${k}`,
        });
        const label = h("span", "ov-kpi-label", d.label);
        const def = h("span", "ov-kpi-def", d.definition, { id: `ov-def-${k}`, role: "tooltip" });
        const value = h("strong", "ov-kpi-value", d.total.toLocaleString("en"));
        const dl = noEarlierData(k) ?? delta(d.total, d.prev, k);
        const deltaEl = h("span", `ov-kpi-delta ov-kpi-delta--${dl.tone}`, dl.text);
        card.append(
          label,
          def,
          value,
          deltaEl,
          sparkline(d.values.slice(-12), `${d.label}, recent trend`),
        );
        card.addEventListener("click", () => {
          state.metric = k;
          renderKpis();
          renderMain();
        });
        return card;
      }),
    );
  }

  function renderMain(): void {
    const m = state.metrics as Metrics;
    const d = kpiData(state.metric);
    const series: { id: string; label: string; values: number[]; slot: number }[] = [
      { id: state.metric, label: "This period", values: d.values, slot: 1 },
    ];
    // No record before this period: a flat "previous" line would claim zero activity.
    const gap = noEarlierData(state.metric);
    if (d.previous && !gap)
      series.push({ id: "previous", label: "Previous period", values: d.previous, slot: 7 });
    const per = m.bucket === "hour" ? "hour" : "day";
    mainTitle.textContent = `${d.label} per ${per}`;
    const before = !state.compare
      ? ""
      : gap
        ? ` · ${gap.text.charAt(0).toLowerCase()}${gap.text.slice(1)}, so no comparison`
        : ` · ${d.prev.toLocaleString("en")} in the period before`;
    mainSub.textContent = `${d.total.toLocaleString("en")} in ${PRESET_WORDS[state.preset]}${before}`;
    const opts = {
      starts: m.starts,
      series,
      formatX: fmtX(m.bucket),
      activity: m.series.signals,
      label: `${d.label} per ${per}, ${PRESET_WORDS[state.preset]}. The table view below has every value.`,
    };
    if (!chart) {
      chart = lineChart(opts);
      chartBox.replaceChildren(chart.element);
    } else chart.update(opts);
    const prevCol = d.previous && !gap ? d.previous : undefined;
    const cols = ["When", "This period", ...(prevCol ? ["Previous period"] : [])];
    const rows = m.starts.map((s, i) => [
      fmtX(m.bucket)(s, true),
      d.values[i] ?? 0,
      ...(prevCol ? [prevCol[i] ?? 0] : []),
    ]);
    tableDetails.replaceChildren(
      h("summary", "", "Table view"),
      tableView(`${d.label} per ${per}`, cols, rows),
    );
  }

  // ---------- organs table ----------
  const COLUMNS = [
    { key: "name", label: "Organ" },
    { key: "what", label: "What it is" },
    { key: "health", label: "Health" },
    { key: "signals", label: "Signals" },
    { key: "share", label: "Share" },
  ] as const;
  const FILTERS: Record<
    string,
    { label: string; test: (r: OrganRow & { signals: number }) => boolean }
  > = {
    active: { label: "Has signals in this period", test: (r) => r.signals > 0 },
    attention: {
      label: "Needs attention (warning or failing)",
      test: (r) => r.health.color === "amber" || r.health.color === "red",
    },
    quiet: {
      label: "Idle or no data",
      test: (r) => r.health.color === "blue" || r.health.color === "gray",
    },
  };

  function organRows() {
    const m = state.metrics as Metrics;
    return deps.organs().map((o) => ({ ...o, signals: m.bySource[o.id] ?? 0 }));
  }

  function csv(rows: ReturnType<typeof organRows>, total: number): string {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [["Organ", "What it is", "Health", "Signals", "Share"].map(q).join(",")];
    for (const r of rows)
      lines.push(
        [
          r.name,
          r.what,
          r.health.word,
          r.signals,
          total ? `${Math.round((r.signals / total) * 100)}%` : "0%",
        ]
          .map(q)
          .join(","),
      );
    return `${lines.join("\n")}\n`;
  }

  function menu(button: HTMLButtonElement, items: HTMLElement[]): void {
    const open = host.querySelector(".ov-menu");
    open?.remove();
    if (open?.getAttribute("data-for") === button.id) return;
    const m = h("div", "ov-menu", undefined, { "data-for": button.id });
    m.append(...items);
    button.parentElement?.append(m);
    (m.querySelector("input, button") as HTMLElement | null)?.focus();
    const close = (ev: Event) => {
      if (ev instanceof KeyboardEvent && ev.key !== "Escape") return;
      if (
        ev instanceof PointerEvent &&
        (m.contains(ev.target as Node) || button.contains(ev.target as Node))
      )
        return;
      m.remove();
      document.removeEventListener("pointerdown", close);
      m.removeEventListener("keydown", close);
      if (ev instanceof KeyboardEvent) button.focus();
    };
    document.addEventListener("pointerdown", close);
    m.addEventListener("keydown", close);
  }

  function toolButton(id: string, iconName: string, label: string): HTMLButtonElement {
    const b = h("button", "tool-btn", undefined, { type: "button", id });
    b.append(icon(iconName), h("span", "", label));
    return b;
  }

  function renderOrgans(): void {
    const m = state.metrics as Metrics;
    const all = organRows();
    const total = m.totals.signals;
    let rows = all.filter((r) => [...state.filters].every((f) => FILTERS[f]?.test(r) ?? true));
    const { key, dir } = state.sort;
    rows = [...rows].sort((a, b) => {
      const va =
        key === "signals" || key === "share"
          ? a.signals
          : key === "health"
            ? a.health.word
            : key === "what"
              ? a.what
              : a.name;
      const vb =
        key === "signals" || key === "share"
          ? b.signals
          : key === "health"
            ? b.health.word
            : key === "what"
              ? b.what
              : b.name;
      return (
        (typeof va === "number" ? va - (vb as number) : String(va).localeCompare(String(vb))) * dir
      );
    });
    const head = h("div", "ov-card-head ov-table-head");
    head.append(h("h3", "ov-card-title", "Organs", { id: "ov-organs-title" }));
    const tools = h("div", "ov-tools", undefined, {
      role: "toolbar",
      "aria-label": "Organs table",
    });
    const colsBtn = toolButton("ov-columns", "columns-3", "Columns");
    const dlBtn = toolButton("ov-download", "download", "Download");
    const exBtn = toolButton(
      "ov-expand",
      state.expanded ? "minimize-2" : "maximize-2",
      state.expanded ? "Collapse" : "Expand",
    );
    exBtn.setAttribute("aria-pressed", String(state.expanded));
    const moreBtn = toolButton("ov-more", "ellipsis", "More");
    for (const b of [colsBtn, dlBtn, exBtn, moreBtn]) {
      const wrap = h("div", "ov-tool");
      wrap.append(b);
      tools.append(wrap);
    }
    head.append(tools);
    colsBtn.addEventListener("click", () =>
      menu(
        colsBtn,
        COLUMNS.filter((c) => c.key !== "name").map((c) => {
          const l = h("label", "check");
          const box = h("input", "", undefined, { type: "checkbox" });
          box.checked = !state.hidden.has(c.key);
          box.addEventListener("change", () => {
            if (box.checked) state.hidden.delete(c.key);
            else state.hidden.add(c.key);
            renderOrgans();
            host.querySelector<HTMLButtonElement>("#ov-columns")?.click();
          });
          l.append(box, document.createTextNode(` ${c.label}`));
          return l;
        }),
      ),
    );
    dlBtn.addEventListener("click", () => {
      const a = h("a", "", undefined, {
        href: URL.createObjectURL(new Blob([csv(rows, total)], { type: "text/csv" })),
        download: `nervo-organs-${isoDate(Date.parse(m.from))}.csv`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    exBtn.addEventListener("click", () => {
      state.expanded = !state.expanded;
      renderOrgans();
      host.querySelector<HTMLButtonElement>("#ov-expand")?.focus();
    });
    moreBtn.addEventListener("click", () => {
      const copy = h("button", "menu-item", "Copy the table as CSV", { type: "button" });
      const note = h("p", "pop-note", "");
      note.setAttribute("role", "status");
      copy.addEventListener("click", () => {
        void navigator.clipboard
          ?.writeText(csv(rows, total))
          .then(() => (note.textContent = "Copied."))
          .catch(() => (note.textContent = "The browser didn't allow copying; use Download."));
      });
      menu(moreBtn, [copy, note]);
    });

    const filterRow = h("div", "ov-filters");
    for (const f of state.filters) {
      const chip = h("button", "chip chip--on", undefined, {
        type: "button",
        "aria-label": `Remove filter: ${FILTERS[f]?.label}`,
      });
      chip.append(document.createTextNode(FILTERS[f]?.label ?? f), icon("x", "xs"));
      chip.addEventListener("click", () => {
        state.filters.delete(f);
        renderOrgans();
      });
      filterRow.append(chip);
    }
    const addWrap = h("div", "ov-tool");
    const add = h("button", "chip", undefined, { type: "button", id: "ov-add-filter" });
    add.append(icon("list-filter", "xs"), document.createTextNode("Add filter"));
    addWrap.append(add);
    filterRow.append(addWrap);
    add.addEventListener("click", () =>
      menu(
        add,
        Object.entries(FILTERS)
          .filter(([k]) => !state.filters.has(k))
          .map(([k, f]) => {
            const b = h("button", "menu-item", f.label, { type: "button" });
            b.addEventListener("click", () => {
              state.filters.add(k);
              renderOrgans();
            });
            return b;
          }),
      ),
    );

    const wrap = h("div", `ov-table-wrap${state.expanded ? " is-expanded" : ""}`);
    const table = h("table", "ov-table");
    table.append(
      h("caption", "visually-hidden", `Organs and their signals in ${PRESET_WORDS[state.preset]}`),
    );
    const thead = h("thead");
    const tr = h("tr");
    const visible = COLUMNS.filter((c) => !state.hidden.has(c.key));
    for (const c of visible) {
      const th = h("th", c.key === "signals" || c.key === "share" ? "num" : "", undefined, {
        scope: "col",
      });
      const sorted = state.sort.key === c.key;
      if (sorted) th.setAttribute("aria-sort", state.sort.dir > 0 ? "ascending" : "descending");
      const b = h("button", "sort", c.label, { type: "button" });
      b.addEventListener("click", () => {
        state.sort = {
          key: c.key,
          dir: sorted ? -state.sort.dir : c.key === "signals" || c.key === "share" ? -1 : 1,
        };
        renderOrgans();
        table
          .querySelector<HTMLButtonElement>(`th:nth-child(${visible.indexOf(c) + 1}) .sort`)
          ?.focus();
      });
      th.append(b);
      tr.append(th);
    }
    thead.append(tr);
    const tbody = h("tbody");
    const top = Math.max(1, ...all.map((r) => r.signals));
    for (const r of rows) {
      const row = h("tr");
      for (const c of visible) {
        const td = h(
          c.key === "name" ? "th" : "td",
          c.key === "signals" || c.key === "share" ? "num" : "",
        );
        if (c.key === "name") {
          td.setAttribute("scope", "row");
          const open = h("button", "link-btn", r.name, { type: "button" });
          open.addEventListener("click", () => deps.openOrgan(r.id, open));
          td.append(open);
        } else if (c.key === "what") td.textContent = r.what;
        else if (c.key === "health") {
          td.append(
            h("span", `dot dot--${r.health.color}`, r.health.glyph, { "aria-hidden": "true" }),
            document.createTextNode(` ${r.health.word}`),
          );
        } else if (c.key === "signals") {
          const cell = h("span", "cell-bar");
          const bar = h("span", "cell-bar-fill");
          bar.style.width = `${(r.signals / top) * 100}%`;
          cell.append(bar);
          td.append(cell, h("span", "cell-num", r.signals.toLocaleString("en")));
        } else td.textContent = total ? `${Math.round((r.signals / total) * 100)}%` : "0%";
        row.append(td);
      }
      tbody.append(row);
    }
    if (rows.length === 0) {
      const row = h("tr");
      const td = h("td", "ov-table-empty", "No organ matches these filters.", {
        colspan: String(visible.length),
      });
      row.append(td);
      tbody.append(row);
    }
    const tfoot = h("tfoot");
    const totalRow = h("tr");
    const shown = rows.reduce((a, r) => a + r.signals, 0);
    for (const c of visible) {
      const cell = h(
        c.key === "name" ? "th" : "td",
        c.key === "signals" || c.key === "share" ? "num" : "",
      );
      if (c.key === "name") {
        cell.setAttribute("scope", "row");
        cell.textContent = `Total (${rows.length} of ${all.length} organs)`;
      } else if (c.key === "signals") cell.textContent = shown.toLocaleString("en");
      else if (c.key === "share")
        cell.textContent = total ? `${Math.round((shown / total) * 100)}%` : "0%";
      totalRow.append(cell);
    }
    tfoot.append(totalRow);
    table.append(thead, tbody, tfoot);
    for (const cell of table.querySelectorAll("th, td")) cell.classList.add("ov-cell");
    wrap.append(table);
    const other = total - all.reduce((a, r) => a + r.signals, 0);
    const foot = h(
      "p",
      "ov-card-sub",
      other > 0
        ? `${other.toLocaleString("en")} more signals came from the hub itself (chat, gateway, actions), which no organ owns.`
        : "Every signal in this period came from an organ.",
    );
    organsCard.replaceChildren(head, filterRow, wrap, foot);
  }

  // ---------- side cards ----------
  function card(titleText: string, body: HTMLElement, sub?: string): HTMLElement {
    const c = h("section", "ov-card");
    const id = `ov-${titleText.toLowerCase().replace(/[^a-z]+/g, "-")}`;
    c.setAttribute("aria-labelledby", id);
    c.append(h("h3", "ov-card-title", titleText, { id }), body);
    if (sub) c.append(h("p", "ov-card-sub", sub));
    return c;
  }

  function renderSide(): void {
    const m = state.metrics as Metrics;
    const t = m.totals;
    const findings = t.floor_findings + t.reflex_findings + t.polish_findings;
    // Bars name organs by what they do: biology names repeat (two motor organs).
    const names = new Map(deps.organs().map((o) => [o.id, o.what]));
    const sources = Object.entries(m.bySource).sort((a, b) => b[1] - a[1]);
    const topSources = sources
      .slice(0, 5)
      .map(([id, value]) => ({ label: sourceName(id, names), value }));
    const rest = sources.slice(5).reduce((a, [, v]) => a + v, 0);
    if (rest > 0) topSources.push({ label: "Other", value: rest });
    const prs = (state.history?.commits ?? [])
      .filter(
        (c) =>
          c.pr && Date.parse(c.ts) >= Date.parse(m.from) && Date.parse(c.ts) < Date.parse(m.to),
      )
      .slice(0, 5);
    const prList = h("ol", "ov-prs");
    for (const c of prs) {
      const li = h("li", "ov-pr");
      li.append(
        h("strong", "", `#${c.pr}`),
        h("span", "ov-pr-branch", c.branch ?? c.subject),
        h("time", "muted", fmtX("day")(c.ts, false), { datetime: c.ts }),
      );
      prList.append(li);
    }
    side.replaceChildren(
      card(
        "Findings by severity",
        donut(
          [
            { label: "Floor", value: t.floor_findings, className: "is-floor" },
            { label: "Reflex", value: t.reflex_findings, className: "is-reflex" },
            { label: "Polish", value: t.polish_findings, className: "is-polish" },
          ],
          { value: findings.toLocaleString("en"), label: "findings" },
        ),
      ),
      card(
        "Clean floor",
        gauge(t.clean_runs, t.lint_runs, "lint runs with no floor findings"),
        t.lint_runs
          ? `${t.clean_runs.toLocaleString("en")} of ${t.lint_runs.toLocaleString("en")} lint runs.`
          : "No lint runs in this period.",
      ),
      card(
        "Signals by source",
        topSources.length
          ? bars(topSources, "Signals by source")
          : h("p", "muted", "No signals in this period."),
      ),
      card(
        "Merged pull requests",
        prs.length
          ? prList
          : h(
              "p",
              "muted",
              state.history?.available === false
                ? (state.history.reason ?? "")
                : "None in this period.",
            ),
      ),
    );
  }

  // ---------- wiring ----------
  prev.addEventListener("click", () => {
    state.shift++;
    void refresh();
  });
  next.addEventListener("click", () => {
    state.shift = Math.max(0, state.shift - 1);
    void refresh();
  });
  preset.addEventListener("change", () => {
    state.preset = preset.value as Preset;
    state.shift = 0;
    customBox.hidden = state.preset !== "custom";
    if (state.preset === "custom") {
      const r = rangeFor("7d", 0, now());
      fromIn.value = isoDate(r.from);
      toIn.value = isoDate(r.to);
      state.custom = { from: startOfDay(r.from), to: startOfDay(r.to) + DAY };
    }
    void refresh();
  });
  const setCustom = () => {
    const from = Date.parse(`${fromIn.value}T00:00`);
    const to = Date.parse(`${toIn.value}T00:00`) + DAY;
    if (Number.isNaN(from) || Number.isNaN(to) || from >= to) {
      rangeText.textContent = "Pick a start date on or before the end date.";
      return;
    }
    state.custom = { from, to };
    state.shift = 0;
    void refresh();
  };
  fromIn.addEventListener("change", setCustom);
  toIn.addEventListener("change", setCustom);
  compare.addEventListener("change", () => {
    state.compare = compare.checked;
    void refresh();
  });

  return {
    refresh,
    get metric() {
      return state.metric;
    },
  };
}
