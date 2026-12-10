import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EventBus } from "../core/bus.js";
import { errorMessage } from "../core/errors.js";
import type { CompiledCatalog } from "../memory/catalog.js";
import { type FileResult, lintSource, type Totals, totals } from "./engine.js";
import { detectLang } from "./parse.js";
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
export function runLint(opts: RunOptions): RunResult {
  const started = performance.now();
  const organ = "reflex.linter";
  const req = opts.bus?.emit("lint.request", organ, {
    files: opts.files.slice(0, 100),
    trigger: opts.trigger ?? "cli",
    mode: opts.project.config.mode,
  });
  const trace = req ? { traceId: req.traceId, parentId: req.id } : {};
  const results: FileResult[] = [];
  for (const file of opts.files) {
    const lang = detectLang(file);
    if (!lang) continue;
    let text: string;
    try {
      text = readFileSync(join(opts.project.root, file), "utf8");
    } catch (e) {
      results.push({ file, findings: [], notes: [`could not read the file: ${errorMessage(e)}`] });
      continue;
    }
    results.push(
      lintSource(file, text, lang, {
        catalog: opts.catalog,
        config: opts.project.config,
        project: opts.project.info,
        ...(opts.only ? { only: opts.only } : {}),
      }),
    );
  }
  const t = totals(results);
  const durationMs = Math.round(performance.now() - started);
  if (opts.bus) {
    const cap = opts.maxFindingSignals ?? 200;
    const all = results.flatMap((r) => r.findings).slice(0, cap);
    for (const f of all) {
      opts.bus.emit(
        "lint.finding",
        organ,
        {
          ruleId: f.ruleId,
          severity: f.severity,
          file: f.file,
          line: f.line,
          col: f.col,
          message: f.message,
          ...(f.fixHint ? { fixHint: f.fixHint } : {}),
          ...(f.waived ? { waived: f.waived } : {}),
        },
        trace,
      );
    }
    opts.bus.emit(
      "lint.summary",
      organ,
      {
        files: t.files,
        counts: { floor: t.floor, reflex: t.reflex, polish: t.polish, waived: t.waived },
        durationMs,
        floorClean: t.floor === 0,
      },
      trace,
    );
  }
  return { results, totals: t, durationMs };
}
