// The Brain Core: a small live panel shaped like the real brain (points sampled
// from the BodyParts3D brain meshes, seen from the side), with Nervo's parts
// and planned parts as nodes on brain regions. Only CONNECTED nodes ever pulse,
// and only on real signals; PLANNED nodes are dim, dashed and labelled.
// With WebGL (core3d.ts, in the 3D bundle) it floats as a point cloud with
// filaments, rings and an ember; otherwise it draws on a 2D canvas.
import type { CoreGL, CoreGLOptions } from "./core3d.js";

export type V3 = [number, number, number];
export type Region = "mind" | "think" | "remember" | "sense" | "act";
/**
 * connected: built and running · simulated: running, but stands in for a real
 * part (echo) · offline: built, not running on this computer · planned: not built.
 */
export type Status = "connected" | "simulated" | "offline" | "planned";

/** Nodes that carry real signals: they pulse and keep solid links. */
export const isLive = (s: Status) => s === "connected" || s === "simulated";

export const STATUS_WORD: Record<Status, string> = {
  connected: "CONNECTED",
  simulated: "SIMULATED",
  offline: "OFFLINE",
  planned: "PLANNED",
};

export interface CoreNode {
  id: string;
  label: string;
  region: Region;
  status: Status;
  /** BodyParts3D part the node sits on (its centre), by name. */
  anchor: string;
  /** A small shift from the anchor in metres, to keep crowded nodes apart. */
  offset?: V3;
  /** Nervo organs whose real signals belong to this node. */
  organs: string[];
  what: string;
  how: string;
  licence: string;
  cost: string;
  rating?: "REALISTIC" | "STRETCH" | "MOONSHOT";
  /** What the hub said about it at start-up (adapters only). */
  live?: string;
}

export const REGIONS: Record<Region, { name: string; color: string; shape: string }> = {
  mind: { name: "Mind core", color: "#ff8a2a", shape: "◆" },
  think: { name: "Think", color: "#4fd8ff", shape: "●" },
  remember: { name: "Remember and relay", color: "#a98bff", shape: "⬢" },
  sense: { name: "Sense", color: "#5ee08a", shape: "▲" },
  act: { name: "Act", color: "#ff7ac8", shape: "■" },
};

const NERVO = "MIT (Nervo's own code)";
const FREE = "Free";

export const NODES: CoreNode[] = [
  {
    id: "mind",
    label: "Mind core",
    region: "mind",
    status: "connected",
    anchor: "left cingulate gyrus",
    organs: [],
    what: "How busy the whole system is right now. It glows faintly when idle and pulses with real signals. It is a gauge, not a mind: nothing here is conscious.",
    how: "Counts every real signal in the event log. The chat brains (echo, a local model) attach here.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "claude-code",
    label: "Claude Code",
    region: "think",
    status: "connected",
    anchor: "left superior frontal gyrus",
    organs: ["cortex"],
    what: "Anthropic's coding agent in your terminal. It does the thinking; Nervo gives it design rules, reflexes and senses.",
    how: "Nervo's Claude Code plugin: hooks report sessions and file writes, the skill and the MCP server answer it.",
    licence: "Anthropic's terms, on your own plan. The Nervo plugin is MIT.",
    cost: "Nervo adds no cost; Claude Code uses the plan you already have.",
  },
  {
    id: "mcp",
    label: "MCP server",
    region: "remember",
    status: "connected",
    anchor: "cardinal segment of brain",
    organs: ["thalamus.mcp"],
    what: "Nervo's own MCP server: six read-only tools Claude Code can call to search rules and patterns or lint a file.",
    how: "Started by Claude Code over stdio; every call is a real mcp.call signal.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "catalog",
    label: "Rule catalog",
    region: "remember",
    status: "connected",
    anchor: "left hippocampus",
    organs: ["memory.catalog"],
    what: "30 design rules and 10 UI patterns, with sources, that Claude Code can look up.",
    how: "Read through the MCP server's search tools.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "event-log",
    label: "Event log",
    region: "remember",
    status: "connected",
    anchor: "segment of hindbrain",
    organs: [],
    what: "The spinal cord of the system: one append-only file in .nervo/ that every part writes its signals to.",
    how: "Every signal you see here was read from it.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "hooks",
    label: "Hooks",
    region: "sense",
    status: "connected",
    anchor: "left postcentral gyrus",
    organs: ["sense.cc-hooks"],
    what: "Claude Code hooks: Nervo feels each session start, file write and stop.",
    how: "The plugin's hooks run nervo after each tool use and when Claude stops.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "linter",
    label: "Design linter",
    region: "act",
    status: "connected",
    anchor: "segment of metencephalon",
    organs: ["reflex.linter"],
    what: "Nervo's reflexes: 26 static checks on HTML, JSX, CSS and design tokens, about 100 ms per file.",
    how: "Runs on every file Claude writes, from the CLI, or through the MCP server.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "scaffolds",
    label: "Scaffolds",
    region: "act",
    status: "connected",
    anchor: "left precentral gyrus",
    organs: ["motor.init", "motor.scaffold"],
    what: "nervo init and nervo new: set up a project, or create one that passes the floor rules from the first line.",
    how: "CLI commands; each run is a real init.done or scaffold.done signal.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "cli",
    label: "nervo CLI",
    region: "act",
    status: "connected",
    anchor: "left inferior frontal gyrus",
    organs: ["core.cli"],
    what: "The voice of the system: the nervo command you type.",
    how: "Every command that touches the project writes real signals.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "echo-brain",
    label: "Echo brain",
    region: "think",
    status: "simulated",
    // Back and low on the brain, clear of the Hooks label.
    anchor: "left inferior temporal gyrus",
    offset: [0, -0.004, -0.035],
    organs: ["brain.echo"],
    what: "A stand-in chat brain with no model behind it. It quotes your message back and says it is simulated, so the chat works before a real brain is connected.",
    how: "Built into nervo view. Chat replies come from it when no local model is ready.",
    licence: NERVO,
    cost: FREE,
  },
  {
    id: "local-llm",
    label: "Local LLM",
    region: "think",
    status: "offline",
    // Front and low, clear of Claude Code, which sits on the gyrus next door.
    anchor: "left middle frontal gyrus",
    offset: [0, -0.037, 0.004],
    organs: ["brain.ollama"],
    what: "A small open model on your own computer, as a second brain for chat and quick tasks. Far below Claude for design or code.",
    how: "A chat brain adapter talking to Ollama on 127.0.0.1. Nervo never installs Ollama or downloads models.",
    licence: "Ollama: MIT. Model weights: per model card (many small models are Apache-2.0).",
    cost: "Free; 2-5 GB of disk per model.",
    rating: "STRETCH",
  },
  {
    id: "other-ais",
    label: "Other AIs and tools",
    region: "think",
    status: "planned",
    anchor: "left insula",
    organs: [],
    what: "Talking to other assistants and tools you already run.",
    how: "Planned: as an MCP client, only to tools you add yourself.",
    licence: "Model Context Protocol: open specification.",
    cost: "Free (no paid APIs added by Nervo).",
    rating: "STRETCH",
  },
  {
    id: "planner",
    label: "Planner and calendar",
    region: "think",
    status: "planned",
    anchor: "right superior frontal gyrus",
    organs: [],
    what: "Plans work around your calendar.",
    how: "Planned: reads local calendar files (.ics) you pick; no online account.",
    licence: NERVO,
    cost: FREE,
    rating: "STRETCH",
  },
  {
    id: "vector-memory",
    label: "Vector memory",
    region: "remember",
    status: "planned",
    anchor: "left parahippocampal gyrus",
    organs: [],
    what: "Finds notes, rules and patterns by meaning, not just words.",
    how: "Planned: small local embedding model and an on-disk index.",
    licence:
      "Embedding model licence checked per model before use (several small ones are Apache-2.0).",
    cost: "Free; about 25-150 MB.",
    rating: "STRETCH",
  },
  {
    id: "stt",
    label: "Speech to text",
    region: "sense",
    status: "planned",
    anchor: "left middle temporal gyrus",
    organs: [],
    what: "Hears push-to-talk speech, offline. The microphone is used only after you click.",
    how: "Planned: whisper.cpp running locally.",
    licence: "whisper.cpp: MIT. Whisper models: MIT.",
    cost: "Free; about 150-500 MB.",
    rating: "STRETCH",
  },
  {
    id: "file-reader",
    label: "File reader",
    region: "sense",
    status: "planned",
    anchor: "left occipital lobe",
    organs: [],
    what: "Reads one file you pick, never .env or secrets.",
    how: "Planned: a permission-gated tool limb.",
    licence: NERVO,
    cost: FREE,
    rating: "REALISTIC",
  },
  {
    id: "web-research",
    label: "Web research",
    region: "sense",
    status: "planned",
    anchor: "left angular gyrus",
    organs: [],
    what: "Looks things up on pages you allow.",
    how: "Planned, with explicit permission per site; no paid search APIs.",
    licence: NERVO,
    cost: FREE,
    rating: "STRETCH",
  },
  {
    id: "tts",
    label: "Text to speech",
    region: "act",
    status: "planned",
    anchor: "right inferior frontal gyrus",
    organs: [],
    what: "Speaks answers aloud, offline.",
    how: "Planned: Kokoro-82M running locally.",
    licence: "Kokoro-82M: Apache-2.0 (code and weights).",
    cost: "Free; about 330 MB.",
    rating: "STRETCH",
  },
  {
    id: "pdf",
    label: "PDF maker",
    region: "act",
    status: "planned",
    anchor: "left supramarginal gyrus",
    organs: [],
    what: "Makes a PDF into an allowlisted output folder, after you confirm.",
    how: "Planned: a permission-gated tool limb.",
    licence: "pdf-lib: MIT.",
    cost: FREE,
    rating: "REALISTIC",
  },
  {
    id: "notes",
    label: "Markdown notes",
    region: "act",
    // Offline until the hub says limbs are on (they need the project's .nervo/ folder).
    status: "offline",
    anchor: "right precentral gyrus",
    // Back and a little low: the left precentral gyrus (Scaffolds) is at the same place in side view.
    offset: [0, -0.034, -0.033],
    organs: ["limb.note"],
    what: "Writes a Markdown note into the project's output folder, after you confirm the exact note on a card.",
    how: "Type /note Title: text in the chat. The card shows the exact path and content; nothing is written until you press Confirm.",
    licence: NERVO,
    cost: FREE,
  },
];

/**
 * Sets an adapter node's state from what the hub reports (before the Brain
 * Core is built; a reload picks up later changes).
 */
export function setNodeStatus(id: string, status: Status, live?: string): void {
  const node = NODES.find((n) => n.id === id);
  if (!node) return;
  node.status = status;
  if (live !== undefined) node.live = live;
}

/** Links between nodes. Live links carry real pulses; the others are dashed. */
export function coreLinks(): [string, string][] {
  return [
    ["claude-code", "hooks"],
    ["claude-code", "mcp"],
    ["mcp", "catalog"],
    ["hooks", "linter"],
    ["mcp", "linter"],
    ["cli", "linter"],
    ["cli", "scaffolds"],
    ...NODES.filter((n) => isLive(n.status) && n.id !== "mind" && n.id !== "event-log").map(
      (n): [string, string] => [n.id, "event-log"],
    ),
    ...NODES.filter((n) => n.id !== "mind").map((n): [string, string] => ["mind", n.id]),
  ];
}

/** The node a Nervo organ's signals belong to. */
export function nodeFor(organ: string): string | undefined {
  return NODES.find((n) => n.organs.includes(organ))?.id;
}

export interface BrainCoreOptions {
  host: HTMLElement;
  /** Points on the real brain surfaces; empty draws the nodes alone. */
  points: V3[];
  /** Part name → centre, for node anchors. */
  anchors: Map<string, V3>;
  /** Where planned nodes are listed by name (they show as rings on the brain). */
  plannedList?: HTMLElement;
  reducedMotion: () => boolean;
  onPick: (node: CoreNode, el: HTMLElement) => void;
  /** The WebGL renderer (createCoreGL from the 3D bundle); without it the core draws in 2D. */
  gl?: (o: CoreGLOptions) => CoreGL;
}

export interface BrainCore {
  /** The renderer actually in use (WebGL can fail and fall back to 2D). */
  renderer: "webgl" | "2d";
  /** A real signal travelled from one node to another. */
  pulse(from: string, to: string): void;
  /** Real signals in the last minute, for the core's glow. */
  setActivity(perMinute: number): void;
  dispose(): void;
}

export function createBrainCore(opts: BrainCoreOptions): BrainCore {
  const { host } = opts;
  const layer = document.createElement("div");
  layer.className = "core-nodes";

  // Centre and scale of the brain, from the sampled points (or the anchors).
  const all = opts.points.length > 0 ? opts.points : [...opts.anchors.values()];
  // The middle of the bounding box, so the brain sits centred in the panel.
  const mid: V3 = [0, 1, 2].map((i) => {
    const v = all.map((p) => p[i] as number);
    return v.length === 0 ? 0 : (Math.min(...v) + Math.max(...v)) / 2;
  }) as V3;
  // Half-sizes front to back and top to bottom (turning mixes in left to right).
  const reach = (i: number) =>
    Math.max(0.02, ...all.map((p) => Math.abs((p[i] as number) - (mid[i] as number))));
  const spanH = Math.max(reach(2), reach(0));
  const spanV = reach(1);
  const centred = (p: V3): V3 => [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]];
  /** Where a node sits on the brain: its anchor part's centre plus its offset. */
  const placeOf = (n: CoreNode): V3 | undefined => {
    const base = opts.anchors.get(n.anchor);
    if (!base) return undefined;
    const o = n.offset ?? [0, 0, 0];
    return [base[0] + o[0], base[1] + o[1], base[2] + o[2]];
  };
  const anchorOf = (id: string): V3 | undefined => {
    const node = NODES.find((n) => n.id === id);
    const at = node && placeOf(node);
    return at ? centred(at) : undefined;
  };
  const dim = (id: string) => !isLive(NODES.find((n) => n.id === id)?.status ?? "planned");
  const links = coreLinks();

  let gl: CoreGL | undefined;
  if (opts.gl) {
    try {
      gl = opts.gl({
        host,
        points: opts.points.map(centred),
        spanH,
        spanV,
        core: anchorOf("mind"),
        links: links.flatMap(([a, b]) => {
          const pa = anchorOf(a);
          const pb = anchorOf(b);
          return pa && pb ? [{ a: pa, b: pb, planned: dim(a) || dim(b) }] : [];
        }),
      });
    } catch {
      gl = undefined; // No WebGL here: the 2D canvas below takes over.
    }
  }
  const canvas = gl?.canvas ?? document.createElement("canvas");
  if (!gl) {
    canvas.className = "core-canvas";
    canvas.setAttribute("aria-hidden", "true");
  }
  host.replaceChildren(canvas, layer);
  const ctx = gl ? null : canvas.getContext("2d");

  const buttons = new Map<string, HTMLButtonElement>();
  for (const n of NODES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `core-node core-node--${n.region} is-${n.status}`;
    b.dataset.id = n.id;
    const r = REGIONS[n.region];
    const said: Record<Status, string> = {
      connected: "connected",
      simulated: "simulated, a stand-in",
      offline: "offline, not running on this computer",
      planned: "planned, not built yet",
    };
    b.setAttribute("aria-label", `${n.label}: ${r.name}, ${said[n.status]}. Open its file.`);
    const glyph = document.createElement("span");
    glyph.className = "core-glyph";
    glyph.textContent = r.shape;
    glyph.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.className = "core-label";
    text.textContent = n.status === "connected" ? n.label : `${n.label} · ${STATUS_WORD[n.status]}`;
    b.append(glyph, text);
    b.addEventListener("click", () => opts.onPick(n, b));
    layer.append(b);
    buttons.set(n.id, b);
  }
  if (opts.plannedList) {
    const items = NODES.filter((n) => n.status === "planned").map((n) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "core-planned-item";
      b.textContent = n.label;
      b.setAttribute("aria-label", `${n.label}: planned, not built yet. Open its file.`);
      const ring = buttons.get(n.id) as HTMLButtonElement;
      const lit = (on: boolean) => ring.classList.toggle("is-lit", on);
      b.addEventListener("mouseenter", () => lit(true));
      b.addEventListener("mouseleave", () => lit(false));
      b.addEventListener("focus", () => lit(true));
      b.addEventListener("blur", () => lit(false));
      b.addEventListener("click", () => opts.onPick(n, b));
      const li = document.createElement("li");
      li.append(b);
      return li;
    });
    opts.plannedList.replaceChildren(...items);
  }

  let w = 0;
  let h = 0;
  let angle = 0;
  let activity = 0;
  let frame = 0;
  const pulses: { from: string; to: string; start: number }[] = [];
  const ripples: number[] = [];
  const screen = new Map<string, [number, number]>();

  function project(p: V3): [number, number, number] {
    if (gl) return gl.project(centred(p));
    // Seen from the left side, the face to the left, turned a little about the vertical.
    const x = (p[0] as number) - mid[0];
    const y = (p[1] as number) - mid[1];
    const z = (p[2] as number) - mid[2];
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const u = -(z * c - x * s);
    const depth = z * s + x * c;
    const k = Math.min((w * 0.48) / spanH, (h * 0.48) / spanV);
    return [w / 2 + u * k, h / 2 - y * k, depth / spanH];
  }

  /** Push visible labels apart vertically so none overlap (they sit right of their node). */
  const widths = new Map<string, number>();
  function spreadLabels(): void {
    const placed: { x0: number; x1: number; y: number }[] = [];
    const shown = NODES.filter((n) => n.status !== "planned" && n.id !== "mind")
      .map((n) => ({ n, at: screen.get(n.id) }))
      .filter((v): v is { n: CoreNode; at: [number, number] } => !!v.at)
      .sort((a, b) => a.at[1] - b.at[1]);
    for (const { n, at } of shown) {
      const button = buttons.get(n.id);
      const label = button?.querySelector<HTMLElement>(".core-label");
      if (!button || !label) continue;
      if (!widths.get(n.id)) widths.set(n.id, label.offsetWidth);
      const width = widths.get(n.id) || n.label.length * 6.5;
      // Labels point away from the centre, so the two sides never fight for room.
      const flip = at[0] < w / 2;
      button.classList.toggle("is-flip", flip);
      const x0 = flip ? at[0] - 10 - width : at[0] + 10;
      const x1 = x0 + width;
      let y = at[1];
      for (let guard = 0; guard < 12; guard++) {
        const hit = placed.find((p) => p.x0 < x1 && x0 < p.x1 && Math.abs(p.y - y) < 14);
        if (!hit) break;
        y = hit.y + 14;
      }
      placed.push({ x0, x1, y });
      label.style.transform = `translateY(${(y - at[1]).toFixed(1)}px)`;
    }
  }

  function resize(): void {
    if (gl) {
      gl.resize();
      w = host.clientWidth || 300;
      h = host.clientHeight || 200;
      draw(performance.now());
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = host.clientWidth || 300;
    h = host.clientHeight || 200;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now());
  }

  function draw(now: number): void {
    const still = opts.reducedMotion();
    if (!still) angle = Math.sin(now / 9000) * 0.45;
    for (const n of NODES) {
      const at = placeOf(n);
      if (!at) {
        (buttons.get(n.id) as HTMLButtonElement).hidden = true;
        continue;
      }
      const [x, y] = project(at);
      screen.set(n.id, [x, y]);
      const b = buttons.get(n.id) as HTMLButtonElement;
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    spreadLabels();
    if (gl) {
      gl.render(now, angle, Math.min(1, activity / 30), still);
      return;
    }
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    // The brain: real surface points, nearer ones brighter.
    for (const p of opts.points) {
      const [x, y, d] = project(p);
      ctx.fillStyle = `rgba(143, 217, 255, ${(0.1 + 0.18 * (d + 1)).toFixed(3)})`;
      ctx.fillRect(x, y, 1.2, 1.2);
    }
    // Links: solid between connected nodes, dashed towards planned ones.
    for (const [a, b] of links) {
      const pa = screen.get(a);
      const pb = screen.get(b);
      if (!pa || !pb) continue;
      const planned = dim(a) || dim(b);
      ctx.setLineDash(planned ? [3, 4] : []);
      ctx.strokeStyle = planned ? "rgba(180, 190, 210, 0.18)" : "rgba(120, 220, 255, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // The mind core: an ember that breathes when idle and swells with real activity.
    const core = screen.get("mind");
    if (core) {
      const busy = Math.min(1, activity / 30);
      const breath = still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 1400);
      const r = 10 + busy * 8 + breath * 3;
      const g = ctx.createRadialGradient(core[0], core[1], 0, core[0], core[1], r * 2.4);
      g.addColorStop(0, `rgba(255, 220, 160, ${0.85 + busy * 0.15})`);
      g.addColorStop(0.3, `rgba(255, 138, 42, ${0.55 + busy * 0.35})`);
      g.addColorStop(1, "rgba(255, 90, 20, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(core[0], core[1], r * 2.4, 0, Math.PI * 2);
      ctx.fill();
      for (let i = ripples.length - 1; i >= 0; i--) {
        const t = (now - (ripples[i] as number)) / 1200;
        if (t > 1) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(255, 150, 60, ${(1 - t) * 0.6})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(core[0], core[1], r + t * 40, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Pulses: a bright dot travelling along a real link.
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i] as { from: string; to: string; start: number };
      const t = (now - p.start) / 700;
      const a = screen.get(p.from);
      const b = screen.get(p.to);
      if (t > 1 || !a || !b) {
        pulses.splice(i, 1);
        continue;
      }
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 7);
      g.addColorStop(0, "rgba(255, 255, 255, 0.95)");
      g.addColorStop(1, "rgba(120, 230, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop(now: number): void {
    frame = 0;
    draw(now);
    const animate =
      !opts.reducedMotion() || pulses.length > 0 || ripples.length > 0 || !!gl?.busy(now);
    if (animate && !document.hidden) frame = requestAnimationFrame(loop);
  }
  function wake(): void {
    if (!frame) frame = requestAnimationFrame(loop);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  document.addEventListener("visibilitychange", wake);
  resize();
  wake();

  return {
    renderer: gl ? "webgl" : "2d",
    pulse(from, to) {
      const known = (id: string) => NODES.some((n) => n.id === id && isLive(n.status));
      if (!known(from) || !known(to)) return;
      if (gl) {
        const a = anchorOf(from);
        const b = anchorOf(to);
        if (a && b) gl.pulse(a, b, opts.reducedMotion());
        gl.ripple();
        wake();
        return;
      }
      pulses.push({ from, to, start: performance.now() });
      if (pulses.length > 40) pulses.shift();
      ripples.push(performance.now());
      if (ripples.length > 6) ripples.shift();
      wake();
    },
    setActivity(perMinute) {
      activity = perMinute;
      wake();
    },
    dispose() {
      cancelAnimationFrame(frame);
      gl?.dispose();
      observer.disconnect();
      document.removeEventListener("visibilitychange", wake);
      host.replaceChildren();
    },
  };
}
