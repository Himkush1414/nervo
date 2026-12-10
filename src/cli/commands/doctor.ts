import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { errorMessage } from "../../core/errors.js";
import { eventLogPath, readLastSignals } from "../../core/eventlog.js";
import { findProjectRoot } from "../../core/paths.js";
import { PACKAGE_ROOT, packageInfo } from "../../core/pkg.js";
import { shippedCatalog } from "../../memory/runtime.js";
import { loadProject } from "../../reflex/project.js";
import { validateDtcg } from "../../reflex/tokens.js";
import { EXIT, type Io, paint } from "../io.js";
import { UsageError } from "./rules.js";
import type { Command } from "./types.js";

export type Status = "ok" | "warn" | "fail" | "info";
export interface Check {
  name: string;
  status: Status;
  detail: string;
}

/** Runs every check. Reads files; the only write is a probe file in .nervo/, removed at once. */
export function runDoctor(cwd: string, nodeVersion = process.versions.node): Check[] {
  const checks: Check[] = [];
  const add = (name: string, status: Status, detail: string) =>
    checks.push({ name, status, detail });

  const major = Number(nodeVersion.split(".")[0]);
  add(
    "node",
    major >= 22 ? "ok" : "fail",
    `Node.js ${nodeVersion}${major >= 22 ? "" : " (needs 22 or newer)"}`,
  );

  try {
    const c = shippedCatalog();
    add(
      "catalog",
      "ok",
      `${c.rules.length} rules, ${c.patterns.length} patterns (nervo ${packageInfo().version})`,
    );
  } catch (e) {
    add("catalog", "fail", `Can't load the rule catalog: ${errorMessage(e)}`);
  }

  const pluginFiles = [
    ".claude-plugin/plugin.json",
    "hooks/hooks.json",
    "skills/nervo-design/SKILL.md",
  ];
  const missing = pluginFiles.filter((f) => !existsSync(join(PACKAGE_ROOT, f)));
  add(
    "plugin files",
    missing.length === 0 ? "ok" : "fail",
    missing.length === 0
      ? "plugin manifest, hooks and skill present"
      : `missing: ${missing.join(", ")}`,
  );

  const root = findProjectRoot(cwd);
  if (!root) {
    add(
      "project",
      "warn",
      `No project found from ${cwd} (no package.json, .git or nervo.config.json)`,
    );
    return checks;
  }
  add("project", "info", root);

  try {
    const p = loadProject(root, shippedCatalog());
    add(
      "config",
      p.hasConfig ? "ok" : "warn",
      p.hasConfig
        ? `nervo.config.json valid (mode ${p.config.mode})`
        : "no nervo.config.json (defaults apply; run nervo init)",
    );
  } catch (e) {
    add("config", "fail", errorMessage(e));
  }

  const tokensPath = join(root, "design.tokens.json");
  if (!existsSync(tokensPath)) add("tokens", "warn", "no design.tokens.json (run nervo init)");
  else {
    try {
      const issues = validateDtcg(JSON.parse(readFileSync(tokensPath, "utf8")));
      add(
        "tokens",
        issues.length === 0 ? "ok" : "fail",
        issues.length === 0
          ? "design.tokens.json is valid DTCG"
          : `${issues.length} problem(s); run nervo lint design.tokens.json`,
      );
    } catch (e) {
      add("tokens", "fail", `design.tokens.json isn't valid JSON: ${errorMessage(e)}`);
    }
  }

  const nervoDir = join(root, ".nervo");
  if (!existsSync(nervoDir))
    add("event log", "warn", "no .nervo/ folder, so signals aren't recorded (run nervo init)");
  else {
    try {
      // access() can disagree with real writes on Windows drives mounted in
      // WSL, so probe with a real file inside Nervo's own folder.
      const probe = join(nervoDir, `.doctor-probe-${process.pid}`);
      writeFileSync(probe, "");
      rmSync(probe, { force: true });
      const log = eventLogPath(root);
      if (existsSync(log)) {
        const last = readLastSignals(log, 1)[0];
        const kb = Math.round(statSync(log).size / 1024);
        add(
          "event log",
          "ok",
          `.nervo/events.jsonl, ${kb} KB${last ? `, last signal ${last.nerve} at ${last.ts}` : ""}`,
        );
      } else add("event log", "ok", ".nervo/ is writable; no signals yet");
    } catch {
      add("event log", "fail", ".nervo/ is not writable");
    }
    const gi = join(root, ".gitignore");
    const ignored = existsSync(gi) && /^\/?\.nervo\/?$/m.test(readFileSync(gi, "utf8"));
    if (!ignored)
      add("gitignore", "warn", ".nervo/ is not in .gitignore; the event log could be committed");
  }
  return checks;
}

const MARK: Record<Status, [string, "green" | "yellow" | "red" | "gray"]> = {
  ok: ["ok  ", "green"],
  warn: ["warn", "yellow"],
  fail: ["FAIL", "red"],
  info: ["    ", "gray"],
};

function print(io: Io, checks: Check[]): void {
  for (const c of checks) {
    const [mark, style] = MARK[c.status];
    io.out(`${paint(io, style, mark)}  ${c.name.padEnd(13)} ${c.detail}`);
  }
}

export const doctorCommand: Command = {
  name: "doctor",
  summary: "Check that Nervo and this project are set up correctly",
  usage: `nervo doctor [--json]

Checks Node.js, the rule catalog, the plugin files, and the project's config,
tokens and event log. Changes nothing (it only writes and removes a probe
file in .nervo/ to test it). Exit 1 if any check fails.`,
  run(argv, io) {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { json: { type: "boolean", default: false } },
    });
    if (positionals.length > 0) throw new UsageError("nervo doctor takes no arguments");
    const checks = runDoctor(io.cwd);
    if (values.json) io.out(JSON.stringify({ checks }, null, 2));
    else print(io, checks);
    return checks.some((c) => c.status === "fail") ? EXIT.findings : EXIT.ok;
  },
};
