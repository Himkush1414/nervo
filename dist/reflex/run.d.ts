import type { EventBus } from "../core/bus.js";
import type { CompiledCatalog } from "../memory/catalog.js";
import { type FileResult, type Totals } from "./engine.js";
import type { LoadedProject } from "./project.js";
export interface RunOptions {
    catalog: CompiledCatalog;
    project: LoadedProject;
    files: string[];
    bus?: EventBus;
    trigger?: "cli" | "mcp" | "hook" | "watch";
    only?: string[];
    /** Cap on lint.finding signals per run, so one big run can't flood the log. */
    maxFindingSignals?: number;
}
export interface RunResult {
    results: FileResult[];
    totals: Totals;
    durationMs: number;
}
/** Lints files on disk and reports to the bus (lint.request, lint.finding, lint.summary). */
export declare function runLint(opts: RunOptions): RunResult;
