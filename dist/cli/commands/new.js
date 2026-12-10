import { parseArgs } from "node:util";
import { MODES } from "../../memory/schema.js";
import { listScaffolds, newProject } from "../../motor/scaffold.js";
import { EXIT, paint } from "../io.js";
import { UsageError } from "./rules.js";
export const newCommand = {
    name: "new",
    summary: "Create a new project from a scaffold",
    usage: `nervo new <template> <folder> [--mode <mode>]

Creates a new project that passes Nervo's floor rules from the first line,
with design tokens, DESIGN.md, PRODUCT.md and nervo.config.json.
The folder must be new or empty. Run "nervo new --list" to see templates.

Options:
  --mode <mode>   persuade | operate | read | experience (default: the template's)
  --list          list templates
  --json          machine-readable output`,
    run(argv, io) {
        const { values, positionals } = parseArgs({
            args: argv,
            allowPositionals: true,
            options: {
                mode: { type: "string" },
                list: { type: "boolean", default: false },
                json: { type: "boolean", default: false },
            },
        });
        if (values.list) {
            const list = listScaffolds();
            if (values.json)
                io.out(JSON.stringify(list, null, 2));
            else
                for (const s of list)
                    io.out(`  ${s.name.padEnd(14)} ${s.description} (mode ${s.mode})`);
            return EXIT.ok;
        }
        const [template, dir, ...rest] = positionals;
        if (!template || !dir || rest.length > 0)
            throw new UsageError("Expected a template and a folder");
        if (values.mode !== undefined && !MODES.includes(values.mode)) {
            throw new UsageError(`--mode must be one of: ${MODES.join(", ")}`);
        }
        const r = newProject({
            template,
            dir,
            cwd: io.cwd,
            ...(values.mode ? { mode: values.mode } : {}),
        });
        if (values.json) {
            io.out(JSON.stringify(r, null, 2));
            return EXIT.ok;
        }
        io.out(`${paint(io, "bold", "Created")} ${r.root} from ${r.template} (mode ${r.mode}, ${r.files.length} files)`);
        io.out(`
Next:
  cd ${dir}
  ${r.start}
  Fill in PRODUCT.md and DESIGN.md, then build with Claude Code and the Nervo plugin.`);
        return EXIT.ok;
    },
};
//# sourceMappingURL=new.js.map