import { type Server } from "node:http";
import { type HealthVerdict } from "../core/health.js";
import type { Signal } from "../core/signal.js";
import { type Routed } from "./bodymap.js";
/**
 * `nervo view` server: static viewer files plus a read-only API over the
 * project's event log. Binds to 127.0.0.1 only and rejects any Host header
 * that isn't this address, so other machines and DNS-rebinding pages can't
 * read the log.
 */
export interface ViewerOptions {
    root: string;
    staticDir: string;
    port?: number;
    /** How often to look for new signals. */
    pollMs?: number;
    /** Signals kept for clients that connect later. */
    backlog?: number;
}
export interface ViewerServer {
    url: string;
    port: number;
    server: Server;
    close(): Promise<void>;
}
/** Keeps routed signals and health for the viewer, fed from the event log. */
export declare class SignalHub {
    #private;
    constructor(max?: number);
    add(signals: Signal[]): Routed[];
    /** Signals after `since` (a signal id), or the newest `limit`. */
    backlog(since: string | undefined, limit?: number): Routed[];
    health(now?: number): Record<string, HealthVerdict>;
}
export declare function startViewer(opts: ViewerOptions): Promise<ViewerServer>;
