import type { EventBus } from "./bus.js";
export interface HeartOptions {
    bus: EventBus;
    organ: string;
    intervalMs: number;
    /** Extra numbers to report with each beat, e.g. queue length or latency. */
    metrics?: () => Record<string, number>;
    /** Reports degraded or failed instead of ok. */
    status?: () => "ok" | "degraded" | "failed";
}
/**
 * Sends a health.beat on a timer for a long-running organ. The timer is
 * unref'd, so a heart never keeps a process alive on its own. Returns a stop
 * function.
 */
export declare function startHeart(opts: HeartOptions): () => void;
