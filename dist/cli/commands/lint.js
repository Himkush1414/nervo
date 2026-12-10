import { parseArgs } from "node:util";
import { projectBus } from "../../core/project-bus.js";
import { shippedCatalog } from "../../memory/runtime.js";
import { discoverFiles, loadProject } from "../../reflex/project.js";
import { runLint } from "../../reflex/run.js";
import { EXIT, paint } from "../io.js";
import { UsageError } from "./rules.js";
const FAIL_LEVELS = ["floor", "reflex", "polish", "none"];
const RANK = { floor: 0, reflex: 1, polish: 2 };
const SEV_STYLE = { floor: "red", reflex: "yellow", polish: "blue" };
function failing(f, failOn) {
    return !f.waived && failOn !== "none" && RANK[f.severity] <= RANK[failOn];
}
function printPretty(io, results) {
    for (const r of results) {
        if (r.findings.length === 0 && r.notes.length === 0)
            continue;
        io.out(paint(io, "bold", r.file));
        for (const f of r.findings) {
            const sev = f.waived
                ? paint(io, "gray", "waived")
                : paint(io, SEV_STYLE[f.severity], f.severity.padEnd(6));
            io.out(`  ${`${f.line}:${f.col}`.padEnd(8)} ${sev}  ${f.ruleId.padEnd(30)} ${f.message}`);
            if (f.fixHint && !f.waived)
                io.out(paint(io, "gray", `${" ".repeat(50)}→ ${f.fixHint}`));
            if (f.waived)
                io.out(paint(io, "gray", `${" ".repeat(50)}reason: ${f.waived.reason}`));
        }
        for (const n of r.notes)
            io.out(paint(io, "yellow", `  note: ${n}`));
        io.out("");
    }
}
export const lintCommand = {
    name: "lint",
    summary: "Check files against the design rules",
    usage: `nervo lint [paths...] [options]

Lints the given files or folders, or the project's include list from nervo.config.json.

Options:
  --json               machine-readable output
  --rule <id>          run only this rule (repeatable)
  --fail-on <level>    exit 1 when findings at this level or worse exist:
                       floor | reflex (default) | polish | none
  --quiet              print only the summary line

Exit codes: 0 no failing findings, 1 failing findings, 2 usage or config error.`,
    run(argv, io) {
        const { values, positionals } = parseArgs({
            args: argv,
            allowPositionals: true,
            options: {
                json: { type: "boolean", default: false },
                rule: { type: "string", multiple: true },
                "fail-on": { type: "string", default: "reflex" },
                quiet: { type: "boolean", default: false },
            },
        });
        const failOn = values["fail-on"];
        if (!FAIL_LEVELS.includes(failOn))
            throw new UsageError(`--fail-on must be one of: ${FAIL_LEVELS.join(", ")}`);
        const catalog = shippedCatalog();
        const unknown = (values.rule ?? []).filter((id) => !catalog.rules.some((r) => r.id === id));
        if (unknown.length > 0)
            throw new UsageError(`Unknown rule: ${unknown.join(", ")}. List rules with: nervo rules`);
        const project = loadProject(io.cwd, catalog);
        const files = discoverFiles(project, positionals);
        const bus = projectBus(project.root, "core.cli");
        const run = runLint({
            catalog,
            project,
            files,
            bus,
            trigger: "cli",
            ...(values.rule ? { only: values.rule } : {}),
        });
        const all = run.results.flatMap((r) => r.findings);
        const failed = all.some((f) => failing(f, failOn));
        if (values.json) {
            io.out(JSON.stringify({
                totals: run.totals,
                durationMs: run.durationMs,
                failOn,
                results: run.results.filter((r) => r.findings.length > 0 || r.notes.length > 0),
            }, null, 2));
            return failed ? EXIT.findings : EXIT.ok;
        }
        if (!values.quiet)
            printPretty(io, run.results);
        const t = run.totals;
        const parts = [
            paint(io, t.floor > 0 ? "red" : "green", `${t.floor} floor`),
            paint(io, t.reflex > 0 ? "yellow" : "green", `${t.reflex} reflex`),
            `${t.polish} polish`,
            `${t.waived} waived`,
        ];
        io.out(`${parts.join(" · ")} in ${t.files} file${t.files === 1 ? "" : "s"} (${run.durationMs} ms)`);
        if (files.length === 0)
            io.out(paint(io, "gray", "No files to lint. Pass paths, or set include in nervo.config.json."));
        return failed ? EXIT.findings : EXIT.ok;
    },
};
//# sourceMappingURL=lint.js.map