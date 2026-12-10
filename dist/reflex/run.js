import { readFileSync } from "node:fs";
import { join } from "node:path";
import { errorMessage } from "../core/errors.js";
import { lintSource, totals } from "./engine.js";
import { detectLang } from "./parse.js";
/** Lints files on disk and reports to the bus (lint.request, lint.finding, lint.summary). */
export function runLint(opts) {
    const started = performance.now();
    const organ = "reflex.linter";
    const req = opts.bus?.emit("lint.request", organ, {
        files: opts.files.slice(0, 100),
        trigger: opts.trigger ?? "cli",
        mode: opts.project.config.mode,
    });
    const trace = req ? { traceId: req.traceId, parentId: req.id } : {};
    const results = [];
    for (const file of opts.files) {
        const lang = detectLang(file);
        if (!lang)
            continue;
        let text;
        try {
            text = readFileSync(join(opts.project.root, file), "utf8");
        }
        catch (e) {
            results.push({ file, findings: [], notes: [`could not read the file: ${errorMessage(e)}`] });
            continue;
        }
        results.push(lintSource(file, text, lang, {
            catalog: opts.catalog,
            config: opts.project.config,
            project: opts.project.info,
            ...(opts.only ? { only: opts.only } : {}),
        }));
    }
    const t = totals(results);
    const durationMs = Math.round(performance.now() - started);
    if (opts.bus) {
        const cap = opts.maxFindingSignals ?? 200;
        const all = results.flatMap((r) => r.findings).slice(0, cap);
        for (const f of all) {
            opts.bus.emit("lint.finding", organ, {
                ruleId: f.ruleId,
                severity: f.severity,
                file: f.file,
                line: f.line,
                col: f.col,
                message: f.message,
                ...(f.fixHint ? { fixHint: f.fixHint } : {}),
                ...(f.waived ? { waived: f.waived } : {}),
            }, trace);
        }
        opts.bus.emit("lint.summary", organ, {
            files: t.files,
            counts: { floor: t.floor, reflex: t.reflex, polish: t.polish, waived: t.waived },
            durationMs,
            floorClean: t.floor === 0,
        }, trace);
    }
    return { results, totals: t, durationMs };
}
//# sourceMappingURL=run.js.map