import { errorMessage, isNervoError } from "../core/errors.js";
import { packageInfo } from "../core/pkg.js";
import { doctorCommand } from "./commands/doctor.js";
import { hookCommand } from "./commands/hook.js";
import { initCommand } from "./commands/init.js";
import { lintCommand } from "./commands/lint.js";
import { mcpCommand } from "./commands/mcp.js";
import { newCommand } from "./commands/new.js";
import { rulesCommand, UsageError } from "./commands/rules.js";
import { viewCommand } from "./commands/view.js";
import { EXIT, paint } from "./io.js";
const commands = [
    initCommand,
    newCommand,
    lintCommand,
    rulesCommand,
    doctorCommand,
    viewCommand,
    mcpCommand,
    hookCommand,
];
function help(io) {
    io.out(`${paint(io, "bold", "nervo")}: design rules and a nerve map for building websites and apps with Claude Code

Usage: nervo <command> [options]

Commands:`);
    const width = Math.max(...commands.map((c) => c.name.length));
    for (const c of commands)
        io.out(`  ${c.name.padEnd(width)}  ${c.summary}`);
    io.out(`
Run "nervo <command> --help" for details. Docs: https://github.com/Himkush1414/nervo`);
}
/** Runs the CLI and returns the exit code: 0 ok, 1 findings, 2 usage or other errors. */
export async function main(argv, io) {
    const [name, ...rest] = argv;
    if (name === undefined || name === "help" || name === "--help" || name === "-h") {
        help(io);
        return EXIT.ok;
    }
    if (name === "--version" || name === "-v" || name === "version") {
        io.out(packageInfo().version);
        return EXIT.ok;
    }
    const command = commands.find((c) => c.name === name);
    if (!command) {
        io.err(`Unknown command "${name}". Run "nervo --help" to see the commands.`);
        return EXIT.usage;
    }
    if (rest.includes("--help") || rest.includes("-h")) {
        io.out(command.usage);
        return EXIT.ok;
    }
    try {
        return await command.run(rest, io);
    }
    catch (e) {
        if (e instanceof UsageError ||
            (e instanceof TypeError && "code" in e && String(e.code).startsWith("ERR_PARSE_ARGS"))) {
            io.err(`${errorMessage(e)}\n\n${command.usage}`);
            return EXIT.usage;
        }
        io.err(isNervoError(e) ? `${e.code}: ${e.message}` : `Unexpected error: ${errorMessage(e)}`);
        return EXIT.usage;
    }
}
//# sourceMappingURL=main.js.map