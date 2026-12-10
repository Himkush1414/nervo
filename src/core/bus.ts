import { errorMessage } from "./errors.js";
import type { NerveRegistry } from "./nerves.js";
import { createSignal, type Signal, type SignalOptions } from "./signal.js";

export type SignalHandler = (signal: Signal) => void;

/**
 * Runs before delivery. Return the signal (possibly changed) to pass it on,
 * or null to drop it. Used for filters and rate limits (the "synapse").
 */
export type Middleware = (signal: Signal) => Signal | null;

export interface BusOptions {
  registry: NerveRegistry;
  /** Receives every delivered signal, e.g. the event log writer. */
  sink?: (signal: Signal) => void;
  /** Organ id used for pain signals the bus raises itself. */
  selfId?: string;
}

/**
 * The spinal cord: validates signals against their nerve schema, runs
 * middleware, delivers to subscribers and hands each signal to the sink.
 * A subscriber that throws never stops delivery to the others; its error
 * becomes a pain.error signal instead.
 */
export class EventBus {
  readonly #registry: NerveRegistry;
  readonly #sink: ((signal: Signal) => void) | undefined;
  readonly #selfId: string;
  readonly #handlers = new Map<string, Set<SignalHandler>>();
  readonly #middleware: Middleware[] = [];

  constructor(opts: BusOptions) {
    this.#registry = opts.registry;
    this.#sink = opts.sink;
    this.#selfId = opts.selfId ?? "core.bus";
  }

  /** Subscribes to one nerve, or to all with "*". Returns an unsubscribe function. */
  on(nerve: string, handler: SignalHandler): () => void {
    if (nerve !== "*") this.#registry.get(nerve);
    let set = this.#handlers.get(nerve);
    if (!set) {
      set = new Set();
      this.#handlers.set(nerve, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  use(mw: Middleware): void {
    this.#middleware.push(mw);
  }

  /**
   * Validates and delivers a signal. Returns it, or undefined when middleware
   * dropped it. Throws INVALID_PAYLOAD / UNKNOWN_NERVE so senders find bugs early.
   */
  emit<P>(nerve: string, source: string, payload: P, opts: SignalOptions = {}): Signal | undefined {
    const parsed = this.#registry.validate(nerve, payload);
    let signal: Signal | null = createSignal(nerve, source, parsed, opts);
    for (const mw of this.#middleware) {
      signal = mw(signal);
      if (!signal) return undefined;
    }
    this.#deliver(signal);
    return signal;
  }

  #deliver(signal: Signal): void {
    try {
      this.#sink?.(signal);
    } catch (e) {
      this.#raisePain(signal, "IO_ERROR", `Event sink failed: ${errorMessage(e)}`);
    }
    const targets = [
      ...(this.#handlers.get(signal.nerve) ?? []),
      ...(this.#handlers.get("*") ?? []),
    ];
    for (const handler of targets) {
      try {
        handler(signal);
      } catch (e) {
        this.#raisePain(
          signal,
          "CHECK_FAILED",
          `Subscriber of ${signal.nerve} failed: ${errorMessage(e)}`,
        );
      }
    }
  }

  #raisePain(cause: Signal, code: string, message: string): void {
    // Never raise pain about pain: that could loop forever.
    if (cause.nerve === "pain.error") return;
    this.emit(
      "pain.error",
      this.#selfId,
      { organ: this.#selfId, code, message, recoverable: true },
      { traceId: cause.traceId, parentId: cause.id },
    );
  }
}

/**
 * Drops signals on a nerve beyond `perSecond` within a sliding one-second
 * window, so one noisy organ can't flood the system. health.* and pain.*
 * always pass.
 */
export function rateLimit(perSecond: number, now: () => number = Date.now): Middleware {
  const windows = new Map<string, number[]>();
  return (signal) => {
    if (signal.nerve.startsWith("health.") || signal.nerve.startsWith("pain.")) return signal;
    const key = `${signal.source}|${signal.nerve}`;
    const t = now();
    const recent = (windows.get(key) ?? []).filter((x) => t - x < 1000);
    if (recent.length >= perSecond) {
      windows.set(key, recent);
      return null;
    }
    recent.push(t);
    windows.set(key, recent);
    return signal;
  };
}

/** Passes only signals for which `keep` returns true. */
export function filter(keep: (signal: Signal) => boolean): Middleware {
  return (signal) => (keep(signal) ? signal : null);
}
