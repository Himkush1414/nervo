import type { Signal } from "../core/signal.js";
/**
 * The nerve map's layout and wiring: which organs exist, where they sit on
 * the body (viewBox 0 0 1000 720), and which nerve path a signal travels.
 * Positions are hand-placed: brain at the top, senses on the left arm,
 * motor organs on the right, reflexes down the spine.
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
}
export interface Edge {
    id: string;
    from: string;
    to: string;
    direction: Direction;
    nerves: string[];
}
export declare const ORGANS: Organ[];
export declare const EDGES: Edge[];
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
/**
 * Works out where a signal travels on the map. Lint findings and summaries go
 * back to whoever asked, which is known from the lint.request with the same
 * trace id, so the caller keeps `triggers` (trace id → organ) between calls.
 */
export declare class SignalRouter {
    #private;
    route(s: Signal): Routed;
}
export declare function bodymap(): {
    viewBox: number[];
    organs: Organ[];
    edges: Edge[];
};
