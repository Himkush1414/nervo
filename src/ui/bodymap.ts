import type { Signal } from "../core/signal.js";

/**
 * The nerve map's organs and wiring: which organs exist, where they sit on
 * the real anatomy (BodyParts3D regions, by FMA id, resolved against the
 * anatomy model's manifest groups), and which nerve path a signal travels.
 * Cortex is the cerebral hemispheres, memory the hippocampi, the thalamus the
 * diencephalon, reflexes the spinal cord, touch the left hand, motor the
 * right hand and foot, and the voice the larynx.
 */

export type Direction = "afferent" | "efferent" | "internal";

export interface Organ {
  id: string;
  /** Biological name, then what it is in code. */
  biology: string;
  label: string;
  purpose: string;
  /** Anatomy regions or parts (FMA ids) this organ lives in. */
  anatomy: string[];
  /** What those regions are, in words, for the Organ file. */
  site: string;
}

export interface Edge {
  id: string;
  from: string;
  to: string;
  direction: Direction;
  nerves: string[];
}

export const ORGANS: Organ[] = [
  {
    id: "cortex",
    biology: "Cortex",
    label: "Claude Code",
    purpose:
      "Thinks and writes the code. Nervo doesn't replace it; it gives it senses, memory and reflexes.",
    anatomy: ["FMA61819", "FMA67292"],
    site: "Cerebral hemispheres",
  },
  {
    id: "memory.catalog",
    biology: "Memory",
    label: "Rules and patterns",
    purpose: "The design rule catalog and UI patterns that the skill, MCP tools and linter read.",
    anatomy: ["FMA72713", "FMA72714"],
    site: "Hippocampi",
  },
  {
    id: "thalamus.mcp",
    biology: "Thalamus",
    label: "MCP server",
    purpose: "Relays Claude Code's questions to memory and the linter through MCP tools.",
    anatomy: ["FMA62001"],
    site: "Diencephalon (around the thalamus; BodyParts3D has no separate thalamus mesh)",
  },
  {
    id: "sense.cc-hooks",
    biology: "Touch",
    label: "Claude Code hooks",
    purpose: "Feels every file Claude Code writes, at session start and when it tries to stop.",
    anatomy: ["FMA9714"],
    site: "Left hand",
  },
  {
    id: "reflex.linter",
    biology: "Reflexes",
    label: "Linter",
    purpose: "Checks UI files against the static rules in milliseconds, without asking the cortex.",
    anatomy: ["FMA7647", "FMA13478"],
    site: "Spinal cord, inside the vertebral column (BodyParts3D models only the top of its central canal)",
  },
  {
    id: "motor.init",
    biology: "Motor",
    label: "Project setup",
    purpose: "nervo init: writes config, tokens, DESIGN.md and PRODUCT.md, never overwriting.",
    anatomy: ["FMA9713"],
    site: "Right hand",
  },
  {
    id: "motor.scaffold",
    biology: "Motor",
    label: "Scaffolder",
    purpose: "nervo new: creates projects that pass the floor rules from the first line.",
    anatomy: ["FMA11343"],
    site: "Right foot",
  },
  {
    id: "limb.note",
    biology: "Limb",
    label: "Note writer",
    purpose:
      "Writes Markdown notes into the output folder, only after you confirm the exact note on a card.",
    anatomy: ["FMA23464", "FMA23467"],
    site: "Right forearm (radius and ulna)",
  },
  {
    id: "core.cli",
    biology: "Voice",
    label: "nervo CLI",
    purpose: "Commands you run yourself: lint, rules, init, new, doctor, view.",
    anatomy: ["FMA55108"],
    site: "Laryngeal cartilages",
  },
];

const edge = (from: string, to: string, direction: Direction, nerves: string[]): Edge => ({
  id: `${from}>${to}`,
  from,
  to,
  direction,
  nerves,
});

export const EDGES: Edge[] = [
  edge("cortex", "sense.cc-hooks", "afferent", ["cc.session.start", "cc.file.written", "cc.stop"]),
  edge("cortex", "thalamus.mcp", "afferent", ["mcp.call"]),
  edge("thalamus.mcp", "memory.catalog", "internal", ["mcp.call"]),
  edge("sense.cc-hooks", "reflex.linter", "afferent", ["lint.request"]),
  edge("thalamus.mcp", "reflex.linter", "afferent", ["lint.request"]),
  edge("core.cli", "reflex.linter", "afferent", ["lint.request"]),
  edge("reflex.linter", "sense.cc-hooks", "efferent", ["lint.finding", "lint.summary"]),
  edge("reflex.linter", "thalamus.mcp", "efferent", ["lint.finding", "lint.summary"]),
  edge("reflex.linter", "core.cli", "efferent", ["lint.finding", "lint.summary"]),
  edge("core.cli", "motor.init", "efferent", ["init.done"]),
  edge("core.cli", "motor.scaffold", "efferent", ["scaffold.done"]),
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
    case "chat.request":
      return `${String(p.chars)} characters to ${String(p.adapter)}${p.redactions ? `, ${String(p.redactions)} secret(s) removed` : ""}`;
    case "chat.tokens":
      return `${String(p.adapter)}: ${String(p.perSecond)} tokens/s`;
    case "chat.done":
      return `${String(p.adapter)} ${String(p.outcome)}: ${String(p.tokens)} tokens in ${String(p.durationMs)} ms`;
    case "tool.proposed":
      return `${String(p.limb)} card shown (${String(p.bytes)} bytes)`;
    case "tool.confirmed":
      return `${String(p.limb)} confirmed by the owner`;
    case "tool.executed":
      return `${String(p.limb)} done (${String(p.bytes)} bytes)`;
    case "tool.rejected":
      return `${String(p.limb)} not done: ${String(p.reason)}`;
    case "tool.failed":
      return `${String(p.limb)} failed: ${String(p.code)}`;
    case "immune.block":
      return `blocked ${String(p.method)} ${String(p.path)}: ${String(p.reason)}`;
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
  return { organs: ORGANS, edges: EDGES };
}
