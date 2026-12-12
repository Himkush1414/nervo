import { z } from "zod";
import { NervoError } from "./errors.js";
import { nerveName, organId } from "./signal.js";

/** afferent = into the system (senses), efferent = out to actions, internal = bookkeeping. */
export type NerveDirection = "afferent" | "efferent" | "internal";

export interface NerveDefinition<S extends z.ZodType = z.ZodType> {
  name: string;
  direction: NerveDirection;
  description: string;
  schema: S;
}

const severity = z.enum(["floor", "reflex", "polish"]);
const mode = z.enum(["persuade", "operate", "read", "experience"]);
const healthStatus = z.enum(["ok", "degraded", "failed"]);
const relPath = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(p), {
    message: "must be project-relative",
  });

/** Payload schemas of the nerves that ship with v1. */
export const coreNerves = {
  "organ.lifecycle": {
    direction: "internal",
    description: "An organ started, became ready, stopped, crashed or was quarantined.",
    schema: z.object({
      organ: organId,
      phase: z.enum(["start", "ready", "stop", "crash", "quarantined"]),
      pid: z.number().int().optional(),
      reason: z.string().optional(),
    }),
  },
  "health.beat": {
    direction: "internal",
    description: "Heartbeat from a long-running organ.",
    schema: z.object({
      organ: organId,
      status: healthStatus,
      metrics: z.record(z.string(), z.number()).optional(),
      note: z.string().optional(),
    }),
  },
  "health.state": {
    direction: "internal",
    description: "The health monitor's colour verdict for one organ.",
    schema: z.object({
      organ: organId,
      color: z.enum(["green", "blue", "amber", "red", "gray"]),
      since: z.iso.datetime(),
      reason: z.string(),
    }),
  },
  "pain.error": {
    direction: "afferent",
    description: "Something went wrong. Errors are always visible, never swallowed.",
    schema: z.object({
      organ: organId,
      code: z.string(),
      message: z.string(),
      recoverable: z.boolean(),
      ruleId: z.string().optional(),
    }),
  },
  "cc.session.start": {
    direction: "afferent",
    description: "A Claude Code session started in this project.",
    schema: z.object({ sessionId: z.string().optional() }),
  },
  "cc.file.written": {
    direction: "afferent",
    description: "Claude Code wrote or edited a file.",
    schema: z.object({ path: relPath, tool: z.string(), sessionId: z.string().optional() }),
  },
  "cc.stop": {
    direction: "afferent",
    description: "Claude Code is about to finish its turn.",
    schema: z.object({ sessionId: z.string().optional() }),
  },
  "lint.request": {
    direction: "afferent",
    description: "Files to check against the rule catalog.",
    schema: z.object({
      files: z.array(relPath),
      mode: mode.optional(),
      trigger: z.enum(["cli", "mcp", "hook", "watch"]),
    }),
  },
  "lint.finding": {
    direction: "efferent",
    description: "One rule violation found by the linter.",
    schema: z.object({
      ruleId: z.string(),
      severity,
      file: relPath,
      line: z.number().int().positive().optional(),
      col: z.number().int().positive().optional(),
      message: z.string(),
      fixHint: z.string().optional(),
      waived: z.object({ reason: z.string() }).optional(),
    }),
  },
  "lint.summary": {
    direction: "efferent",
    description: "Totals for one lint run.",
    schema: z.object({
      files: z.number().int().nonnegative(),
      counts: z.object({
        floor: z.number().int().nonnegative(),
        reflex: z.number().int().nonnegative(),
        polish: z.number().int().nonnegative(),
        waived: z.number().int().nonnegative(),
      }),
      durationMs: z.number().nonnegative(),
      floorClean: z.boolean(),
    }),
  },
  "floor.report": {
    direction: "efferent",
    description: "Unresolved floor findings when Claude Code tries to stop.",
    schema: z.object({ unresolved: z.number().int().nonnegative(), ruleIds: z.array(z.string()) }),
  },
  "scaffold.done": {
    direction: "efferent",
    description: "A project scaffold was written.",
    schema: z.object({ template: z.string(), files: z.array(relPath), durationMs: z.number() }),
  },
  "init.done": {
    direction: "efferent",
    description: "nervo init wrote its files.",
    schema: z.object({ created: z.array(relPath), skipped: z.array(relPath) }),
  },
  "mcp.call": {
    direction: "afferent",
    description: "Claude Code called one of Nervo's MCP tools.",
    schema: z.object({ tool: z.string(), durationMs: z.number().nonnegative(), ok: z.boolean() }),
  },
  "immune.verdict": {
    direction: "internal",
    description: "The immune system's decision about an organ.",
    schema: z.object({
      organ: organId,
      verdict: z.enum(["allow", "warn", "reject", "quarantine"]),
      reasons: z.array(z.string()),
    }),
  },
  "immune.block": {
    direction: "internal",
    description:
      "The local hub refused a request (wrong host, origin or token, bad body, too many).",
    schema: z.object({
      reason: z.enum(["host", "origin", "token", "content-type", "size", "json", "rate"]),
      method: z.string().max(8),
      path: z.string().max(120),
    }),
  },
  "chat.request": {
    direction: "afferent",
    description: "The owner sent a chat message to a brain adapter (size only, never the text).",
    schema: z.object({
      adapter: z.string(),
      chars: z.number().int().nonnegative(),
      redactions: z.number().int().nonnegative(),
    }),
  },
  "chat.tokens": {
    direction: "efferent",
    description: "A brain adapter is streaming its reply: tokens in the last moment.",
    schema: z.object({
      adapter: z.string(),
      count: z.number().int().nonnegative(),
      perSecond: z.number().nonnegative(),
    }),
  },
  "chat.done": {
    direction: "efferent",
    description: "A chat reply finished, was stopped, or failed.",
    schema: z.object({
      adapter: z.string(),
      tokens: z.number().int().nonnegative(),
      durationMs: z.number().nonnegative(),
      outcome: z.enum(["ok", "aborted", "error"]),
    }),
  },
  "tool.proposed": {
    direction: "efferent",
    description: "A limb prepared an exact action and showed it on a confirmation card.",
    schema: z.object({
      limb: z.string(),
      action: z.string(),
      bytes: z.number().int().nonnegative(),
    }),
  },
  "tool.confirmed": {
    direction: "efferent",
    description: "The owner confirmed a card with a click.",
    schema: z.object({ limb: z.string(), action: z.string() }),
  },
  "tool.executed": {
    direction: "efferent",
    description: "A limb did what its card said.",
    schema: z.object({
      limb: z.string(),
      action: z.string(),
      bytes: z.number().int().nonnegative(),
      durationMs: z.number().nonnegative(),
    }),
  },
  "tool.rejected": {
    direction: "internal",
    description: "A card was turned down, expired, changed, reused or stopped by the kill switch.",
    schema: z.object({
      limb: z.string(),
      action: z.string(),
      reason: z.enum(["owner", "expired", "unknown", "used", "hash", "gesture", "stopped"]),
    }),
  },
  "tool.failed": {
    direction: "afferent",
    description: "A confirmed action failed while running.",
    schema: z.object({ limb: z.string(), action: z.string(), code: z.string() }),
  },
} satisfies Record<string, Omit<NerveDefinition, "name">>;

export type CoreNerveName = keyof typeof coreNerves;
export type NervePayload<N extends CoreNerveName> = z.infer<(typeof coreNerves)[N]["schema"]>;

/** Holds every known nerve. Organs may register extra nerves at startup. */
export class NerveRegistry {
  readonly #nerves = new Map<string, NerveDefinition>();

  constructor(withCore = true) {
    if (withCore) {
      for (const [name, def] of Object.entries(coreNerves)) this.register({ name, ...def });
    }
  }

  register(def: NerveDefinition): void {
    if (!nerveName.safeParse(def.name).success) {
      throw new NervoError("INVALID_SIGNAL", `Invalid nerve name: ${def.name}`);
    }
    if (this.#nerves.has(def.name)) {
      throw new NervoError("INVALID_SIGNAL", `Nerve already registered: ${def.name}`);
    }
    this.#nerves.set(def.name, def);
  }

  get(name: string): NerveDefinition {
    const def = this.#nerves.get(name);
    if (!def) throw new NervoError("UNKNOWN_NERVE", `Unknown nerve: ${name}`);
    return def;
  }

  has(name: string): boolean {
    return this.#nerves.has(name);
  }

  list(): NerveDefinition[] {
    return [...this.#nerves.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Validates a payload against its nerve's schema and returns the parsed value. */
  validate(name: string, payload: unknown): unknown {
    const result = this.get(name).schema.safeParse(payload);
    if (!result.success) {
      throw new NervoError(
        "INVALID_PAYLOAD",
        `Invalid payload for ${name}: ${result.error.issues.map((i) => `${i.path.join(".") || "(root)"} ${i.message}`).join("; ")}`,
      );
    }
    return result.data;
  }
}
