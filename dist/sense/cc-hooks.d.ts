import type { CompiledCatalog } from "../memory/catalog.js";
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
    tool_input?: {
        file_path?: unknown;
    };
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
export declare function parseHookInput(text: string): HookInput;
export declare function defaultStateDir(): string;
/** PostToolUse on Write|Edit|MultiEdit: lint the file Claude just wrote. */
export declare function postToolUse(input: HookInput, env: HookEnv): HookResult;
/** Stop: if files written this session still have floor findings, ask Claude to fix them once. */
export declare function stop(input: HookInput, env: HookEnv): HookResult;
/** SessionStart: one short line of context. */
export declare function sessionStart(input: HookInput, env: HookEnv): HookResult;
export declare const HOOK_EVENTS: {
    readonly "post-tool-use": typeof postToolUse;
    readonly stop: typeof stop;
    readonly "session-start": typeof sessionStart;
};
export type HookEvent = keyof typeof HOOK_EVENTS;
