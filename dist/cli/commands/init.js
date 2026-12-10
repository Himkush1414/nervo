import { parseArgs } from "node:util";
import { errorMessage } from "../../core/errors.js";
import { findProjectRoot } from "../../core/paths.js";
import { shippedCatalog } from "../../memory/runtime.js";
import { MODES } from "../../memory/schema.js";
import { initProject } from "../../motor/init.js";
import { discoverFiles, loadProject } from "../../reflex/project.js";
import { runLint } from "../../reflex/run.js";
import { EXIT, paint } from "../io.js";
import { UsageError } from "./rules.js";
export const initCommand = {
    name: "init",
    summary: "Add Nervo's files to this project",
    usage: `nervo init [options]

Adds to the project root (never overwriting anything):
  nervo.config.json    mode and which files to lint
  design.tokens.json   starter design tokens (DTCG format, contrast-checked)
  DESIGN.md            how the product should look and feel
  PRODUCT.md           who it's for and what it must not claim
  .nervo/              local event log for the nerve map (added to .gitignore)

Options:
  --mode <mode>   persuade (default) | operate | read | experience
  --dry-run       show what would be written, write nothing
  --json          machine-readable output

Nervo never edits Claude Code's settings; install the plugin yourself.`,
    run(argv, io) {
        const { values, positionals } = parseArgs({
            args: argv,
            allowPositionals: true,
            options: {
                mode: { type: "string" },
                "dry-run": { type: "boolean", default: false },
                json: { type: "boolean", default: false },
            },
        });
        if (positionals.length > 0)
            throw new UsageError(`nervo init takes no paths; run it in the project folder`);
        if (values.mode !== undefined && !MODES.includes(values.mode)) {
            throw new UsageError(`--mode must be one of: ${MODES.join(", ")}`);
        }
        const root = findProjectRoot(io.cwd) ?? io.cwd;
        const result = initProject({
            root,
            dryRun: values["dry-run"],
            ...(values.mode ? { mode: values.mode } : {}),
        });
        let lintLine;
        if (!values["dry-run"]) {
            try {
                const catalog = shippedCatalog();
                const project = loadProject(root, catalog);
                const run = runLint({
                    catalog,
                    project,
                    files: discoverFiles(project, []),
                    trigger: "cli",
                });
                const t = run.totals;
                lintLine = `First check: ${t.floor} floor, ${t.reflex} reflex, ${t.polish} polish in ${t.files} file${t.files === 1 ? "" : "s"}.`;
            }
            catch (e) {
                lintLine = `First check skipped: ${errorMessage(e)}`;
            }
        }
        if (values.json) {
            io.out(JSON.stringify({ ...result, dryRun: values["dry-run"], ...(lintLine ? { lint: lintLine } : {}) }, null, 2));
            return EXIT.ok;
        }
        const verb = values["dry-run"] ? "would create" : "created";
        io.out(`${paint(io, "bold", "Nervo")} in ${result.root} (framework: ${result.framework}, mode: ${result.mode})`);
        for (const f of result.created)
            io.out(`  ${paint(io, "green", verb.padEnd(12))} ${f}`);
        for (const f of result.skipped)
            io.out(`  ${paint(io, "gray", "kept".padEnd(12))} ${f} (already there)`);
        const gi = {
            created: "created .gitignore with .nervo/",
            added: "added .nervo/ to .gitignore",
            present: ".gitignore already ignores .nervo/",
        }[result.gitignore];
        io.out(`  ${paint(io, "gray", "gitignore".padEnd(12))} ${values["dry-run"] && result.gitignore !== "present" ? `would have ${gi}` : gi}`);
        for (const n of result.notes)
            io.out(paint(io, "yellow", `  note: ${n}`));
        if (lintLine)
            io.out(`\n${lintLine}`);
        io.out(`
Next:
  1. Fill in PRODUCT.md and DESIGN.md. Claude reads them before building UI.
  2. In Claude Code, install the plugin:
       /plugin marketplace add Himkush1414/nervo
       /plugin install nervo@nervo
  3. Run "nervo lint" any time.`);
        return EXIT.ok;
    },
};
//# sourceMappingURL=init.js.map