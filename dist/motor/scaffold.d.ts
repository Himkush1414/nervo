import { z } from "zod";
import { type Mode } from "../memory/schema.js";
/**
 * `nervo new <template> <dir>`: copies a scaffold into a new folder. The copy
 * is built in a temporary sibling folder and renamed into place at the end,
 * so a failure never leaves a half-written project. Refuses a folder that
 * already has files in it.
 */
export declare const SCAFFOLD_DIR: string;
declare const metaSchema: z.ZodObject<{
    description: z.ZodString;
    mode: z.ZodEnum<{
        experience: "experience";
        operate: "operate";
        persuade: "persuade";
        read: "read";
    }>;
    start: z.ZodString;
}, z.core.$strip>;
export type ScaffoldMeta = z.infer<typeof metaSchema>;
export interface ScaffoldInfo extends ScaffoldMeta {
    name: string;
}
export declare function listScaffolds(dir?: string): ScaffoldInfo[];
/** An npm-safe package name from a folder name. */
export declare function packageName(folder: string): string;
export interface NewOptions {
    template: string;
    /** Target folder, absolute or relative to cwd. */
    dir: string;
    cwd: string;
    mode?: Mode;
    /** Where scaffolds live (tests). */
    scaffoldDir?: string;
}
export interface NewResult {
    root: string;
    template: string;
    mode: Mode;
    files: string[];
    start: string;
    durationMs: number;
}
export declare function newProject(opts: NewOptions): NewResult;
export {};
