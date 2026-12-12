import type { EventBus } from "../../core/bus.js";
import { ulid } from "../../core/ulid.js";
import type { AuditLog } from "./audit.js";
import { sha256 } from "./audit.js";

/**
 * Limbs act only through a confirmation card (security plan S3):
 *   propose → the exact plan (path, content, size) is fixed and hashed
 *   confirm → only with that hash, once, within 2 minutes, from a click
 *   execute → result, signal and audit line
 * Nothing a model or a page says can confirm: the confirm call needs the
 * session token, the exact hash shown on the card, and a click flag.
 */

export interface Plan {
  /** One line for the card: what will happen. */
  summary: string;
  /** Exactly what will be written or sent, shown on the card. */
  preview: string;
  /** Output path relative to the project, when the limb writes a file. */
  path?: string;
  bytes: number;
  /** Everything execute needs; hashed with the rest, so it can't change. */
  data: Record<string, unknown>;
}

export interface Limb {
  id: string;
  label: string;
  /** Checks the input and fixes the exact plan. Throws a message for the owner. */
  plan(input: unknown): Plan;
  /** Does it. Returns a short result for the owner. */
  execute(plan: Plan): { result: string; path?: string; bytes: number };
}

export type Origin = "owner" | "model";

export interface Proposal {
  id: string;
  limb: string;
  label: string;
  origin: Origin;
  summary: string;
  preview: string;
  path?: string;
  bytes: number;
  hash: string;
  expiresAt: string;
}

export type ConfirmOutcome =
  | { ok: true; result: string; path?: string; bytes: number }
  | {
      ok: false;
      reason: "unknown" | "expired" | "used" | "hash" | "gesture" | "failed" | "stopped";
      message: string;
    };

export const CONFIRM_TTL_MS = 2 * 60_000;

interface Pending {
  proposal: Proposal;
  plan: Plan;
  limb: Limb;
  used: boolean;
  expires: number;
}

const planHash = (limb: string, p: Plan) =>
  sha256(
    JSON.stringify({
      limb,
      summary: p.summary,
      preview: p.preview,
      path: p.path ?? null,
      bytes: p.bytes,
      data: p.data,
    }),
  );

export class ActionEngine {
  readonly #limbs = new Map<string, Limb>();
  readonly #pending = new Map<string, Pending>();
  readonly #audit: AuditLog;
  readonly #bus: EventBus;
  readonly #now: () => number;
  #stopped = false;

  constructor(opts: { limbs: Limb[]; audit: AuditLog; bus: EventBus; now?: () => number }) {
    for (const l of opts.limbs) this.#limbs.set(l.id, l);
    this.#audit = opts.audit;
    this.#bus = opts.bus;
    this.#now = opts.now ?? Date.now;
  }

  limbs(): { id: string; label: string }[] {
    return [...this.#limbs.values()].map((l) => ({ id: l.id, label: l.label }));
  }

  #emit(nerve: string, limb: string, payload: Record<string, unknown>): void {
    try {
      this.#bus.emit(nerve, limb, { limb, ...payload });
    } catch {
      // Signals are for the map; the audit log is the record.
    }
  }

  #sweep(): void {
    const now = this.#now();
    for (const [id, p] of this.#pending) {
      if (p.expires > now) continue;
      this.#pending.delete(id);
      if (!p.used) {
        this.#audit.append({ kind: "action.expired", action: id, limb: p.limb.id });
        this.#emit("tool.rejected", p.limb.id, { action: id, reason: "expired" });
      }
    }
  }

  propose(limbId: string, input: unknown, origin: Origin = "owner"): Proposal {
    this.#sweep();
    if (this.#stopped)
      throw new Error("Actions are stopped (kill switch). Nothing can be proposed.");
    const limb = this.#limbs.get(limbId);
    if (!limb) throw new Error(`No limb called ${limbId}`);
    const plan = limb.plan(input);
    const id = ulid();
    const expires = this.#now() + CONFIRM_TTL_MS;
    const proposal: Proposal = {
      id,
      limb: limb.id,
      label: limb.label,
      origin,
      summary: plan.summary,
      preview: plan.preview,
      ...(plan.path ? { path: plan.path } : {}),
      bytes: plan.bytes,
      hash: planHash(limb.id, plan),
      expiresAt: new Date(expires).toISOString(),
    };
    this.#pending.set(id, { proposal, plan, limb, used: false, expires });
    this.#audit.append({
      kind: "action.proposed",
      action: id,
      limb: limb.id,
      origin,
      hash: proposal.hash,
      bytes: plan.bytes,
      ...(plan.path ? { path: plan.path } : {}),
    });
    this.#emit("tool.proposed", limb.id, { action: id, bytes: plan.bytes });
    return proposal;
  }

  confirm(id: string, hash: string, gesture: boolean): ConfirmOutcome {
    this.#sweep();
    const p = this.#pending.get(id);
    const refuse = (
      reason: Extract<ConfirmOutcome, { ok: false }>["reason"],
      message: string,
    ): ConfirmOutcome => {
      this.#audit.append({
        kind: "action.refused",
        action: id,
        reason,
        ...(p ? { limb: p.limb.id } : {}),
      });
      if (p) this.#emit("tool.rejected", p.limb.id, { action: id, reason });
      return { ok: false, reason, message };
    };
    if (this.#stopped) return refuse("stopped", "Actions are stopped (kill switch).");
    if (!p)
      return refuse("unknown", "This card has expired or doesn't exist. Ask again for a new one.");
    if (p.used) return refuse("used", "This card was already used.");
    if (!gesture) return refuse("gesture", "Confirm needs a click or Enter on the card.");
    if (hash !== p.proposal.hash || planHash(p.limb.id, p.plan) !== hash)
      return refuse("hash", "The action changed after the card was shown. Nothing was done.");
    p.used = true;
    this.#pending.delete(id);
    this.#audit.append({ kind: "action.confirmed", action: id, limb: p.limb.id, hash });
    this.#emit("tool.confirmed", p.limb.id, { action: id });
    const started = this.#now();
    try {
      const done = p.limb.execute(p.plan);
      this.#audit.append({
        kind: "action.executed",
        action: id,
        limb: p.limb.id,
        bytes: done.bytes,
        ...(done.path ? { path: done.path } : {}),
      });
      this.#emit("tool.executed", p.limb.id, {
        action: id,
        bytes: done.bytes,
        durationMs: Math.max(0, this.#now() - started),
      });
      return { ok: true, ...done };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.#audit.append({
        kind: "action.failed",
        action: id,
        limb: p.limb.id,
        error: message.slice(0, 200),
      });
      this.#emit("tool.failed", p.limb.id, {
        action: id,
        code: (e as { code?: string }).code ?? "ERROR",
      });
      return { ok: false, reason: "failed", message };
    }
  }

  reject(id: string): boolean {
    const p = this.#pending.get(id);
    if (!p || p.used) return false;
    this.#pending.delete(id);
    this.#audit.append({ kind: "action.rejected", action: id, limb: p.limb.id });
    this.#emit("tool.rejected", p.limb.id, { action: id, reason: "owner" });
    return true;
  }

  /** The kill switch: drops every pending card and refuses new ones until resumed. */
  stop(): number {
    const n = this.#pending.size;
    for (const [id, p] of this.#pending)
      this.#emit("tool.rejected", p.limb.id, { action: id, reason: "stopped" });
    this.#pending.clear();
    this.#stopped = true;
    this.#audit.append({ kind: "actions.stopped", dropped: n });
    return n;
  }

  resume(): void {
    this.#stopped = false;
    this.#audit.append({ kind: "actions.resumed" });
  }

  get stopped(): boolean {
    return this.#stopped;
  }
}
