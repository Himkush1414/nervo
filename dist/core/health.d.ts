import type { Signal } from "./signal.js";
export type HealthColor = "green" | "blue" | "amber" | "red" | "gray";
export interface HealthVerdict {
    color: HealthColor;
    reason: string;
}
/** Per-organ set-points. Organs without a beat interval are short-lived (hooks, CLI runs). */
export interface OrganHealthConfig {
    beatIntervalMs?: number;
    latencySetPointMs?: number;
}
/** What the monitor remembers about one organ. */
export interface OrganObservations {
    lastBeat?: number;
    beatStatus?: "ok" | "degraded" | "failed";
    lastWork?: number;
    latencyMs?: number;
    errors: {
        ts: number;
        recoverable: boolean;
    }[];
    quarantined: boolean;
    lastRun?: {
        ts: number;
        ok: boolean;
    };
}
/** Window for counting errors and for "recently active". */
export declare const WINDOW_MS = 60000;
/**
 * Turns observations into a colour, following the body map's health model.
 * Rules are checked from worst to best, and gray is the answer whenever there
 * is no data: an organ is never shown green without evidence.
 */
export declare function computeHealth(obs: OrganObservations | undefined, now: number, cfg?: OrganHealthConfig): HealthVerdict;
export interface HealthChange extends HealthVerdict {
    organ: string;
    since: number;
}
/**
 * Watches signals and keeps a colour per organ. Feed it with `observe`, then
 * call `evaluate(now)` to get the colours that changed since the last call
 * (each change becomes a health.state signal).
 */
export declare class HealthMonitor {
    #private;
    configure(organ: string, cfg: OrganHealthConfig): void;
    observe(signal: Signal): void;
    /** Current verdict for one organ (gray if never seen). */
    verdict(organ: string, now: number): HealthVerdict;
    /** Organs the monitor knows about, configured or observed. */
    organs(): string[];
    /** Returns colours that changed since the previous call. */
    evaluate(now: number): HealthChange[];
}
