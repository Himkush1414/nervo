import { errorMessage } from "../../core/errors.js";
import { shippedCatalog } from "../../memory/runtime.js";
import { HOOK_EVENTS, parseHookInput } from "../../sense/cc-hooks.js";
import { EXIT } from "../io.js";
import { UsageError } from "./rules.js";
export const hookCommand = {
    name: "hook",
    summary: "Run a Claude Code hook (used by the plugin)",
    usage: `nervo hook <${Object.keys(HOOK_EVENTS).join("|")}>

Reads the hook's JSON from standard input and prints the answer for Claude Code.
The plugin's hooks/hooks.json calls this; you don't normally run it yourself.
Always exits 0: a broken hook must never block Claude Code. Problems go to stderr.`,
    async run(argv, io) {
        const [event, ...extra] = argv;
        if (!event || !(event in HOOK_EVENTS) || extra.length > 0) {
            throw new UsageError(`Expected one hook event: ${Object.keys(HOOK_EVENTS).join(", ")}`);
        }
        try {
            const input = parseHookInput(await io.stdin());
            const result = HOOK_EVENTS[event](input, {
                catalog: shippedCatalog(),
                cwd: io.cwd,
            });
            if (result.stdout)
                io.out(result.stdout);
            if (result.stderr)
                io.err(result.stderr);
        }
        catch (e) {
            io.err(`nervo hook ${event}: ${errorMessage(e)}`);
        }
        return EXIT.ok;
    },
};
//# sourceMappingURL=hook.js.map