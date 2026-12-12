import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { findProjectRoot } from "../../core/paths.js";
import { PACKAGE_ROOT } from "../../core/pkg.js";
import { projectBus } from "../../core/project-bus.js";
import { AuditLog } from "../../hub/actions/audit.js";
import { ActionEngine } from "../../hub/actions/engine.js";
import { noteLimb } from "../../hub/actions/limbs/note.js";
import { outputDir } from "../../hub/actions/outdir.js";
import { actionRoutes } from "../../hub/actions/routes.js";
import { EchoAdapter } from "../../hub/chat/echo.js";
import { OllamaAdapter } from "../../hub/chat/ollama.js";
import { chatRoutes } from "../../hub/chat/service.js";
import { ChatStore } from "../../hub/chat/store.js";
import { historyRoutes } from "../../hub/history.js";
import { metricsRoutes } from "../../hub/metrics.js";
import { AnatomyStore } from "../../ui/anatomy-asset.js";
import { startViewer } from "../../ui/server.js";
import { EXIT, paint } from "../io.js";
import { UsageError } from "./rules.js";
import type { Command } from "./types.js";

export const viewCommand: Command = {
  name: "view",
  summary: "Open the live nerve map of this project",
  usage: `nervo view [--port <n>]

Serves the nerve map on http://127.0.0.1 (this computer only) and shows
signals from .nervo/events.jsonl as they happen. Press Ctrl+C to stop.

The first run downloads the 3D anatomy model (BodyParts3D, CC BY 4.0) from
the Nervo GitHub release, checks its SHA-256 and caches it, so later runs
work offline. NERVO_ANATOMY_DIR=<folder> uses a local copy instead.

The chat uses a local Ollama model when one is running on this computer
(NERVO_OLLAMA_MODEL picks one, NERVO_OLLAMA_URL a loopback address), and a
simulated echo otherwise. Nervo never installs Ollama or downloads models.

Options:
  --port <n>   port to use (default: a free one)`,
  async run(argv, io) {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { port: { type: "string" } },
    });
    if (positionals.length > 0) throw new UsageError("nervo view takes no paths");
    const port = values.port === undefined ? 0 : Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535)
      throw new UsageError("--port must be 0 to 65535");
    const staticDir = join(PACKAGE_ROOT, "dist", "viewer");
    if (!existsSync(join(staticDir, "index.html"))) {
      io.err("The viewer isn't built. From a clone, run: npm run build");
      return EXIT.usage;
    }
    const root = findProjectRoot(io.cwd) ?? io.cwd;
    const anatomy = new AnatomyStore(
      process.env.NERVO_ANATOMY_DIR ? { localDir: process.env.NERVO_ANATOMY_DIR } : {},
    );
    const api = chatRoutes({
      // A real brain first, so it's the default whenever it's ready; echo stays as the fallback.
      adapters: [
        new OllamaAdapter({
          ...(process.env.NERVO_OLLAMA_URL ? { baseUrl: process.env.NERVO_OLLAMA_URL } : {}),
          ...(process.env.NERVO_OLLAMA_MODEL ? { model: process.env.NERVO_OLLAMA_MODEL } : {}),
        }),
        new EchoAdapter(),
      ],
      store: new ChatStore(root),
      bus: projectBus(root, "hub.chat"),
    });
    // Real-data metrics from the event log, and read-only git history.
    api.push(...metricsRoutes(root), ...historyRoutes(root));
    // Limbs need the audit log, which lives in .nervo/: without it they stay off.
    if (existsSync(join(root, ".nervo"))) {
      const realRoot = realpathSync(root);
      const audit = new AuditLog(realRoot);
      const engine = new ActionEngine({
        limbs: [noteLimb({ root: realRoot, outDir: () => outputDir(realRoot) })],
        audit,
        bus: projectBus(root, "hub.actions"),
      });
      api.push(...actionRoutes(engine, audit));
    }
    const viewer = await startViewer({ root, staticDir, port, anatomy, api });
    void anatomy.ensure().then(() => {
      const s = anatomy.status;
      if (s.state === "error") io.err(paint(io, "yellow", `Anatomy model: ${s.error}`));
      else if (s.state === "ready" && s.source === "download")
        io.out(paint(io, "gray", `Anatomy model downloaded and verified (${anatomy.dir}).`));
    });
    io.out(`${paint(io, "bold", "Nerve map")}: ${viewer.url}  (Ctrl+C to stop)`);
    if (!existsSync(join(root, ".nervo"))) {
      io.out(
        paint(
          io,
          "yellow",
          'This project has no .nervo/ folder, so nothing is recorded yet. Run "nervo init".',
        ),
      );
    }
    await new Promise<void>((done) => {
      const stop = () => {
        void viewer.close().then(done);
      };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    });
    return EXIT.ok;
  },
};
