import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { isAbsolute, join } from "node:path";
import { errorMessage } from "../core/errors.js";
import { withFileLock } from "../core/lock.js";
import { toProjectRelative } from "../core/paths.js";
import { projectBus } from "../core/project-bus.js";
import type { CompiledCatalog } from "../memory/catalog.js";
import type { FileResult } from "../reflex/engine.js";
import { matchesAny } from "../reflex/glob.js";
import { detectLang } from "../reflex/parse.js";
import { type LoadedProject, loadProject } from "../reflex/project.js";
import { runLint } from "../reflex/run.js";
import type { Finding } from "../reflex/types.js";

/**
 * Claude Code hook handlers (the "touch" sense). Each one reads the hook's
 * JSON input and returns what to print. The contract is from the official
 * hooks reference (checked 2026-12-10, see DECISIONS D-026):
 * - PostToolUse: `{"decision":"block","reason":…}` puts the reason next to
 *   the tool result for Claude; `hookSpecificOutput.additionalContext` adds
 *   softer context.
 * - Stop: `{"decision":"block","reason":…}` keeps Claude working;
 *   `stop_hook_active` is true when Claude is already continuing because of
 *   a stop hook, and then we let it stop (one re-prompt at most).
 * - SessionStart: plain stdout becomes context for Claude.
 * Hooks fail open: an internal error never blocks Claude Code.
 */

export interface HookInput {
  session_id?: string;
  cwd?: string;
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: { file_path?: unknown };
  stop_hook_active?: boolean;
  source?: string;
}

export interface HookResult {
  /** Text for stdout: a JSON object or plain text. Empty prints nothing. */
  stdout: string;
  /** Diagnostics for stderr (Claude never sees these on exit 0). */
  stderr?: string;
}

export interface HookEnv {
  catalog: CompiledCatalog;
  /** Where per-session state lives. Defaults to $CLAUDE_PLUGIN_DATA or a temp folder. */
  stateDir?: string;
  cwd: string;
}

const SOURCE = "sense.cc-hooks";
const MAX_LINES = 10;
const MAX_SESSION_FILES = 200;
const STATE_TTL_MS = 7 * 24 * 3600 * 1000;

export function parseHookInput(text: string): HookInput {
  if (text.trim() === "") return {};
  const value: unknown = JSON.parse(text);
  return value !== null && typeof value === "object" ? (value as HookInput) : {};
}

export function defaultStateDir(): string {
  const data = process.env.CLAUDE_PLUGIN_DATA;
  if (data) return join(data, "sessions");
  let user = "user";
  try {
    user = userInfo().username.replace(/[^A-Za-z0-9_-]/g, "") || user;
  } catch {
    // no user name available: keep the default
  }
  return join(tmpdir(), `nervo-sessions-${user}`);
}

function sessionFile(dir: string, sessionId: string | undefined): string | undefined {
  if (!sessionId) return undefined;
  const safe = sessionId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
  return safe ? join(dir, `${safe}.json`) : undefined;
}

interface SessionState {
  root: string;
  files: string[];
}

function readState(path: string): SessionState | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const v = JSON.parse(readFileSync(path, "utf8")) as Partial<SessionState>;
    if (typeof v.root === "string" && Array.isArray(v.files)) {
      return { root: v.root, files: v.files.filter((f): f is string => typeof f === "string") };
    }
  } catch {
    // unreadable state counts as none
  }
  return undefined;
}

/** Remembers a file Claude wrote this session, for the Stop gate. */
function rememberFile(dir: string, sessionId: string | undefined, root: string, rel: string): void {
  const path = sessionFile(dir, sessionId);
  if (!path) return;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  withFileLock(path, () => {
    const prev = readState(path);
    const files = prev && prev.root === root ? prev.files : [];
    if (!files.includes(rel)) files.push(rel);
    writeFileSync(path, JSON.stringify({ root, files: files.slice(-MAX_SESSION_FILES) }), {
      mode: 0o600,
    });
  });
}

/** Deletes session state older than a week. */
function sweepState(dir: string): void {
  if (!existsSync(dir)) return;
  const now = Date.now();
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    try {
      if (now - statSync(p).mtimeMs > STATE_TTL_MS) rmSync(p, { force: true });
    } catch {
      // another process removed it
    }
  }
}

const blocking = (f: Finding) => !f.waived && (f.severity === "floor" || f.severity === "reflex");

function findingLine(f: Finding): string {
  const hint = f.fixHint ? ` Fix: ${f.fixHint}` : "";
  return `- ${f.file}:${f.line}:${f.col} ${f.severity} ${f.ruleId}: ${f.message}${hint}`;
}

function listFindings(findings: Finding[]): string {
  const lines = findings.slice(0, MAX_LINES).map(findingLine);
  if (findings.length > MAX_LINES)
    lines.push(`- …and ${findings.length - MAX_LINES} more (run: nervo lint)`);
  return lines.join("\n");
}

function counts(findings: Finding[]): string {
  const n = (s: Finding["severity"]) => findings.filter((f) => f.severity === s).length;
  return [
    ["floor", n("floor")],
    ["reflex", n("reflex")],
    ["polish", n("polish")],
  ]
    .filter(([, c]) => Number(c) > 0)
    .map(([s, c]) => `${c} ${s}`)
    .join(", ");
}

function lintable(project: LoadedProject, rel: string): boolean {
  return detectLang(rel) !== undefined && !matchesAny(rel, project.config.exclude);
}

function lint(env: HookEnv, project: LoadedProject, files: string[]): FileResult[] {
  const bus = projectBus(project.root, SOURCE);
  return runLint({ catalog: env.catalog, project, files, bus, trigger: "hook" }).results;
}

/** PostToolUse on Write|Edit|MultiEdit: lint the file Claude just wrote. */
export function postToolUse(input: HookInput, env: HookEnv): HookResult {
  const filePath = input.tool_input?.file_path;
  if (typeof filePath !== "string" || filePath === "") return { stdout: "" };
  const project = loadProject(input.cwd ?? env.cwd, env.catalog);
  let rel: string;
  try {
    rel = toProjectRelative(
      project.root,
      isAbsolute(filePath) ? filePath : join(input.cwd ?? env.cwd, filePath),
    );
  } catch {
    return { stdout: "" }; // outside the project: not ours to check
  }
  if (!lintable(project, rel) || !existsSync(join(project.root, rel))) return { stdout: "" };
  const bus = projectBus(project.root, SOURCE);
  bus.emit("cc.file.written", SOURCE, {
    path: rel,
    tool: input.tool_name ?? "unknown",
    ...(input.session_id ? { sessionId: input.session_id } : {}),
  });
  const dir = env.stateDir ?? defaultStateDir();
  rememberFile(dir, input.session_id, project.root, rel);
  const findings = lint(env, project, [rel]).flatMap((r) => r.findings);
  const open = findings.filter((f) => !f.waived);
  if (open.length === 0) return { stdout: "" };
  const hard = open.filter(blocking);
  if (hard.length > 0) {
    const reason = `Nervo design check of ${rel}: ${counts(hard)} issue(s).\n${listFindings(hard)}\nFloor issues must be fixed. A reflex issue is fixed, or waived in the file with a reason: /* nervo-waive <rule-id>: <reason> */ (CSS), {/* … */} (JSX) or <!-- … --> (HTML). Rule details: nervo rules show <rule-id>.`;
    return { stdout: JSON.stringify({ decision: "block", reason }) };
  }
  const context = `Nervo polish suggestions for ${rel} (optional):\n${listFindings(open)}`;
  return {
    stdout: JSON.stringify({
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: context },
    }),
  };
}

/** Stop: if files written this session still have floor findings, ask Claude to fix them once. */
export function stop(input: HookInput, env: HookEnv): HookResult {
  const dir = env.stateDir ?? defaultStateDir();
  const path = sessionFile(dir, input.session_id);
  const state = path ? readState(path) : undefined;
  sweepState(dir);
  if (!state || state.files.length === 0) return { stdout: "" };
  const project = loadProject(state.root, env.catalog);
  const bus = projectBus(project.root, SOURCE);
  bus.emit("cc.stop", SOURCE, input.session_id ? { sessionId: input.session_id } : {});
  const files = state.files.filter(
    (f) => existsSync(join(project.root, f)) && lintable(project, f),
  );
  const floor = lint(env, project, files)
    .flatMap((r) => r.findings)
    .filter((f) => f.severity === "floor" && !f.waived);
  if (floor.length === 0) return { stdout: "" };
  const where = [...new Set(floor.map((f) => f.file))].join(", ");
  if (input.stop_hook_active) {
    return {
      stdout: JSON.stringify({
        systemMessage: `Nervo: ${floor.length} floor issue(s) are still open in ${where}. Run "nervo lint" to see them.`,
      }),
    };
  }
  const reason = `Nervo floor check before finishing: ${floor.length} floor issue(s) remain in files changed this session.\n${listFindings(floor)}\nFloor rules protect accessibility, security and honesty and cannot be waived. Fix these, then finish.`;
  return { stdout: JSON.stringify({ decision: "block", reason }) };
}

/** SessionStart: one short line of context. */
export function sessionStart(input: HookInput, env: HookEnv): HookResult {
  let project: LoadedProject;
  try {
    project = loadProject(input.cwd ?? env.cwd, env.catalog);
  } catch (e) {
    return {
      stdout: `Nervo: nervo.config.json has problems (${errorMessage(e).slice(0, 200)}). Run "nervo lint" for details.`,
    };
  }
  const bus = projectBus(project.root, SOURCE);
  bus.emit("cc.session.start", SOURCE, input.session_id ? { sessionId: input.session_id } : {});
  const floor = env.catalog.rules.filter((r) => r.severity === "floor").length;
  return {
    stdout: `Nervo is active (mode ${project.config.mode}, ${env.catalog.rules.length} design rules, ${floor} of them floor). UI files are checked after each edit. The nervo-design skill has the rules and patterns.`,
  };
}

export const HOOK_EVENTS = {
  "post-tool-use": postToolUse,
  stop,
  "session-start": sessionStart,
} as const;
export type HookEvent = keyof typeof HOOK_EVENTS;
