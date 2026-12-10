import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { findProjectRoot } from "../../core/paths.js";
import { PACKAGE_ROOT } from "../../core/pkg.js";
import { startViewer } from "../../ui/server.js";
import { EXIT, paint } from "../io.js";
import { UsageError } from "./rules.js";
export const viewCommand = {
    name: "view",
    summary: "Open the live nerve map of this project",
    usage: `nervo view [--port <n>]

Serves the nerve map on http://127.0.0.1 (this computer only) and shows
signals from .nervo/events.jsonl as they happen. Press Ctrl+C to stop.

Options:
  --port <n>   port to use (default: a free one)`,
    async run(argv, io) {
        const { values, positionals } = parseArgs({
            args: argv,
            allowPositionals: true,
            options: { port: { type: "string" } },
        });
        if (positionals.length > 0)
            throw new UsageError("nervo view takes no paths");
        const port = values.port === undefined ? 0 : Number(values.port);
        if (!Number.isInteger(port) || port < 0 || port > 65535)
            throw new UsageError("--port must be 0 to 65535");
        const staticDir = join(PACKAGE_ROOT, "dist", "viewer");
        if (!existsSync(join(staticDir, "index.html"))) {
            io.err("The viewer isn't built. From a clone, run: npm run build");
            return EXIT.usage;
        }
        const root = findProjectRoot(io.cwd) ?? io.cwd;
        const viewer = await startViewer({ root, staticDir, port });
        io.out(`${paint(io, "bold", "Nerve map")}: ${viewer.url}  (Ctrl+C to stop)`);
        if (!existsSync(join(root, ".nervo"))) {
            io.out(paint(io, "yellow", 'This project has no .nervo/ folder, so nothing is recorded yet. Run "nervo init".'));
        }
        await new Promise((done) => {
            const stop = () => {
                void viewer.close().then(done);
            };
            process.once("SIGINT", stop);
            process.once("SIGTERM", stop);
        });
        return EXIT.ok;
    },
};
//# sourceMappingURL=view.js.map