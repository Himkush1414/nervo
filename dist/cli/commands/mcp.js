import { findProjectRoot } from "../../core/paths.js";
import { packageInfo } from "../../core/pkg.js";
import { projectBus } from "../../core/project-bus.js";
import { shippedCatalog } from "../../memory/runtime.js";
import { McpServer } from "../../thalamus/server.js";
import { createTools } from "../../thalamus/tools.js";
import { EXIT } from "../io.js";
import { UsageError } from "./rules.js";
export const INSTRUCTIONS = "Nervo holds design rules and patterns for building websites and apps, and a linter for them. Search rules or patterns before building UI, use lint after writing UI files, and fix every floor finding (floor rules can't be waived).";
export const mcpCommand = {
    name: "mcp",
    summary: "Run the MCP server on stdio (used by the plugin)",
    usage: `nervo mcp

Starts Nervo's MCP server on standard input and output. Claude Code starts it
through the plugin's .mcp.json; you don't normally run it yourself.
Tools: rules_search, rule_get, patterns_search, pattern_get, lint, tokens_get (all read-only).`,
    async run(argv, io) {
        if (argv.length > 0)
            throw new UsageError(`nervo mcp takes no arguments (got: ${argv.join(" ")})`);
        const cwd = process.env.CLAUDE_PROJECT_DIR || io.cwd;
        const root = findProjectRoot(cwd) ?? cwd;
        const bus = projectBus(root, "thalamus.mcp");
        const server = new McpServer({
            name: "nervo",
            version: packageInfo().version,
            instructions: INSTRUCTIONS,
            tools: createTools({ catalog: shippedCatalog(), cwd }),
            onCall: (tool, durationMs, ok) => bus.emit("mcp.call", "thalamus.mcp", { tool, durationMs, ok }),
        });
        process.stdout.on("error", () => process.exit(0)); // client went away
        await server.serve(process.stdin, process.stdout);
        return EXIT.ok;
    },
};
//# sourceMappingURL=mcp.js.map