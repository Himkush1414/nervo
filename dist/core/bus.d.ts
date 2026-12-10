import type { NerveRegistry } from "./nerves.js";
import { type Signal, type SignalOptions } from "./signal.js";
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
export declare class EventBus {
    #private;
    constructor(opts: BusOptions);
    /** Subscribes to one nerve, or to all with "*". Returns an unsubscribe function. */
    on(nerve: string, handler: SignalHandler): () => void;
    use(mw: Middleware): void;
    /**
     * Validates and delivers a signal. Returns it, or undefined when middleware
     * dropped it. Throws INVALID_PAYLOAD / UNKNOWN_NERVE so senders find bugs early.
     */
    emit<P>(nerve: string, source: string, payload: P, opts?: SignalOptions): Signal | undefined;
}
/**
 * Drops signals on a nerve beyond `perSecond` within a sliding one-second
 * window, so one noisy organ can't flood the system. health.* and pain.*
 * always pass.
 */
export declare function rateLimit(perSecond: number, now?: () => number): Middleware;
/** Passes only signals for which `keep` returns true. */
export declare function filter(keep: (signal: Signal) => boolean): Middleware;
