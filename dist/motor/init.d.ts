import { type Mode } from "../memory/schema.js";
/**
 * `nervo init`: adds Nervo's files to a project. Never overwrites a file
 * (writes use the "wx" flag, so even a race can't clobber one), never
 * touches anything outside the project, and never edits Claude Code's
 * settings: the user installs the plugin themselves.
 */
export declare const FRAMEWORKS: readonly ["next", "astro", "vite", "static", "other"];
export type Framework = (typeof FRAMEWORKS)[number];
export interface InitOptions {
    root: string;
    mode?: Mode;
    dryRun?: boolean;
}
export interface InitResult {
    root: string;
    framework: Framework;
    mode: Mode;
    created: string[];
    skipped: string[];
    gitignore: "created" | "added" | "present";
    /** Things the user should know, e.g. that --mode was ignored. */
    notes: string[];
}
/** Guesses the framework from package.json, to pick sensible include globs. */
export declare function detectFramework(root: string): Framework;
export declare function includeFor(framework: Framework): string[];
export declare function initProject(opts: InitOptions): InitResult;
