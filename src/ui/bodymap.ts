import type { Signal } from "../core/signal.js";

/**
 * The nerve map's layout and wiring: which organs exist, where they sit on
 * the body (viewBox 0 0 1000 720), and which nerve path a signal travels.
 * The body is drawn by viewer/src/anatomy.ts with its midline at x = 500;
 * organs sit on matching anatomy (cortex on the brain, touch in the left
 * hand, reflexes in the spinal cord, motor in the right hand and foot), and
 * each nerve's route follows the body. Labels hang off leader lines to the
 * left (side -1) or right (side 1) at height `ly`.
 */

export type Direction = "afferent" | "efferent" | "internal";

export interface Organ {
  id: string;
  /** Biological name, then what it is in code. */
  biology: string;
  label: string;
  purpose: string;
  x: number;
  y: number;
  side: -1 | 1;
  ly: number;
}

export interface Edge {
  id: string;
  from: string;
  to: string;
  direction: Direction;
  nerves: string[];
  /** The route on the body, from the sending organ to the receiving one. */
  via: [number, number][];
}

export const ORGANS: Organ[] = [
  {
    id: "cortex",
    biology: "Cortex",
    label: "Claude Code",
    purpose:
      "Thinks and writes the code. Nervo doesn't replace it; it gives it senses, memory and reflexes.",
    x: 470,
    y: 56,
    side: -1,
    ly: 56,
  },
  {
    id: "memory.catalog",
    biology: "Memory",
    label: "Rules and patterns",
    purpose: "The design rule catalog and UI patterns that the skill, MCP tools and linter read.",
    x: 556,
    y: 132,
    side: 1,
    ly: 110,
  },
  {
    id: "thalamus.mcp",
    biology: "Thalamus",
    label: "MCP server",
    purpose: "Relays Claude Code's questions to memory and the linter through MCP tools.",
    x: 500,
    y: 112,
    side: -1,
    ly: 132,
  },
  {
    id: "sense.cc-hooks",
    biology: "Touch",
    label: "Claude Code hooks",
    purpose: "Feels every file Claude Code writes, at session start and when it tries to stop.",
    x: 362,
    y: 404,
    side: -1,
    ly: 404,
  },
  {
    id: "reflex.linter",
    biology: "Reflexes",
    label: "Linter",
    purpose: "Checks UI files against the static rules in milliseconds, without asking the cortex.",
    x: 500,
    y: 300,
    side: 1,
    ly: 290,
  },
  {
    id: "motor.init",
    biology: "Motor",
    label: "Project setup",
    purpose: "nervo init: writes config, tokens, DESIGN.md and PRODUCT.md, never overwriting.",
    x: 638,
    y: 404,
    side: 1,
    ly: 420,
  },
  {
    id: "motor.scaffold",
    biology: "Motor",
    label: "Scaffolder",
    purpose: "nervo new: creates projects that pass the floor rules from the first line.",
    x: 561,
    y: 638,
    side: 1,
    ly: 610,
  },
  {
    id: "core.cli",
    biology: "Voice",
    label: "nervo CLI",
    purpose: "Commands you run yourself: lint, rules, init, new, doctor, view.",
    x: 512,
    y: 196,
    side: -1,
    ly: 214,
  },
];

type P = [number, number];
const edge = (
  from: string,
  to: string,
  direction: Direction,
  nerves: string[],
  via: P[],
): Edge => ({
  id: `${from}>${to}`,
  from,
  to,
  direction,
  nerves,
  via,
});

// Inside the spinal cord, signals going up run at x 497 and results coming
// back run at x 503, so the two directions don't sit on top of each other.
export const EDGES: Edge[] = [
  edge(
    "cortex",
    "sense.cc-hooks",
    "afferent",
    ["cc.session.start", "cc.file.written", "cc.stop"],
    [
      [470, 56],
      [486, 100],
      [497, 150],
      [497, 200],
      [497, 212],
      [434, 226],
      [402, 302],
      [373, 374],
      [362, 404],
    ],
  ),
  edge(
    "cortex",
    "thalamus.mcp",
    "afferent",
    ["mcp.call"],
    [
      [470, 56],
      [482, 86],
      [500, 112],
    ],
  ),
  edge(
    "thalamus.mcp",
    "memory.catalog",
    "internal",
    ["mcp.call"],
    [
      [500, 112],
      [528, 126],
      [556, 132],
    ],
  ),
  edge(
    "sense.cc-hooks",
    "reflex.linter",
    "afferent",
    ["lint.request"],
    [
      [362, 404],
      [373, 374],
      [402, 302],
      [434, 226],
      [490, 232],
      [497, 260],
      [500, 300],
    ],
  ),
  edge(
    "thalamus.mcp",
    "reflex.linter",
    "afferent",
    ["lint.request"],
    [
      [500, 112],
      [497, 150],
      [497, 200],
      [497, 260],
      [500, 300],
    ],
  ),
  edge(
    "core.cli",
    "reflex.linter",
    "afferent",
    ["lint.request"],
    [
      [512, 196],
      [506, 230],
      [500, 268],
      [500, 300],
    ],
  ),
  edge(
    "reflex.linter",
    "sense.cc-hooks",
    "efferent",
    ["lint.finding", "lint.summary"],
    [
      [500, 300],
      [503, 260],
      [492, 238],
      [436, 233],
      [405, 307],
      [376, 379],
      [362, 404],
    ],
  ),
  edge(
    "reflex.linter",
    "thalamus.mcp",
    "efferent",
    ["lint.finding", "lint.summary"],
    [
      [500, 300],
      [503, 260],
      [503, 200],
      [503, 150],
      [500, 112],
    ],
  ),
  edge(
    "reflex.linter",
    "core.cli",
    "efferent",
    ["lint.finding", "lint.summary"],
    [
      [500, 300],
      [506, 268],
      [514, 230],
      [512, 196],
    ],
  ),
  edge(
    "core.cli",
    "motor.init",
    "efferent",
    ["init.done"],
    [
      [512, 196],
      [540, 212],
      [566, 226],
      [598, 302],
      [627, 374],
      [638, 404],
    ],
  ),
  edge(
    "core.cli",
    "motor.scaffold",
    "efferent",
    ["scaffold.done"],
    [
      [512, 196],
      [503, 240],
      [503, 372],
      [524, 412],
      [540, 515],
      [549, 612],
      [561, 638],
    ],
  ),
];

const TRIGGER_ORGAN: Record<string, string> = {
  hook: "sense.cc-hooks",
  mcp: "thalamus.mcp",
  cli: "core.cli",
  watch: "core.cli",
};
const MEMORY_TOOLS = new Set(["rules_search", "rule_get", "patterns_search", "pattern_get"]);

export interface Routed {
  id: string;
  ts: string;
  nerve: string;
  source: string;
  traceId: string;
  /** Organ the signal is about (lights up). */
  organ: string;
  /** Edges to animate, in order. */
  edges: string[];
  summary: string;
  payload: unknown;
}

function summarize(s: Signal): string {
  const p = (s.payload ?? {}) as Record<string, unknown>;
  switch (s.nerve) {
    case "cc.file.written":
      return `${String(p.tool)} ${String(p.path)}`;
    case "lint.request":
      return `${(p.files as unknown[] | undefined)?.length ?? 0} file(s), from ${String(p.trigger)}`;
    case "lint.finding":
      return `${String(p.severity)} ${String(p.ruleId)} in ${String(p.file)}${p.line ? `:${String(p.line)}` : ""}`;
    case "lint.summary": {
      const c = (p.counts ?? {}) as Record<string, number>;
      return `${c.floor ?? 0} floor, ${c.reflex ?? 0} reflex, ${c.polish ?? 0} polish in ${String(p.files)} file(s)`;
    }
    case "mcp.call":
      return `${String(p.tool)} ${p.ok ? "ok" : "failed"} (${String(p.durationMs)} ms)`;
    case "pain.error":
      return `${String(p.code)}: ${String(p.message).slice(0, 120)}`;
    case "init.done":
      return `created ${(p.created as unknown[] | undefined)?.length ?? 0}, kept ${(p.skipped as unknown[] | undefined)?.length ?? 0}`;
    case "scaffold.done":
      return `${String(p.template)}, ${(p.files as unknown[] | undefined)?.length ?? 0} files`;
    default:
      return "";
  }
}

/**
 * Works out where a signal travels on the map. Lint findings and summaries go
 * back to whoever asked, which is known from the lint.request with the same
 * trace id, so the caller keeps `triggers` (trace id → organ) between calls.
 */
export class SignalRouter {
  readonly #triggers = new Map<string, string>();

  route(s: Signal): Routed {
    const p = (s.payload ?? {}) as Record<string, unknown>;
    let organ = s.source;
    let edges: string[] = [];
    switch (s.nerve) {
      case "cc.session.start":
      case "cc.file.written":
      case "cc.stop":
        edges = ["cortex>sense.cc-hooks"];
        organ = "sense.cc-hooks";
        break;
      case "mcp.call":
        edges = MEMORY_TOOLS.has(String(p.tool))
          ? ["cortex>thalamus.mcp", "thalamus.mcp>memory.catalog"]
          : ["cortex>thalamus.mcp"];
        organ = "thalamus.mcp";
        break;
      case "lint.request": {
        const from = TRIGGER_ORGAN[String(p.trigger)] ?? "core.cli";
        this.#triggers.set(s.traceId, from);
        if (this.#triggers.size > 500) {
          const oldest = this.#triggers.keys().next().value;
          if (oldest !== undefined) this.#triggers.delete(oldest);
        }
        edges = [`${from}>reflex.linter`];
        organ = "reflex.linter";
        break;
      }
      case "lint.finding":
      case "lint.summary":
        edges = [`reflex.linter>${this.#triggers.get(s.traceId) ?? "core.cli"}`];
        organ = "reflex.linter";
        break;
      case "init.done":
        edges = ["core.cli>motor.init"];
        organ = "motor.init";
        break;
      case "scaffold.done":
        edges = ["core.cli>motor.scaffold"];
        organ = "motor.scaffold";
        break;
      case "pain.error":
      case "health.beat":
      case "organ.lifecycle":
        organ = typeof p.organ === "string" ? p.organ : s.source;
        break;
    }
    return {
      id: s.id,
      ts: s.ts,
      nerve: s.nerve,
      source: s.source,
      traceId: s.traceId,
      organ,
      edges,
      summary: summarize(s),
      payload: s.payload,
    };
  }
}

export function bodymap() {
  return { viewBox: [0, 0, 1000, 720], organs: ORGANS, edges: EDGES };
}
