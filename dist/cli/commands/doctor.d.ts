import type { Command } from "./types.js";
export type Status = "ok" | "warn" | "fail" | "info";
export interface Check {
    name: string;
    status: Status;
    detail: string;
}
/** Runs every check. Reads files; the only write is a probe file in .nervo/, removed at once. */
export declare function runDoctor(cwd: string, nodeVersion?: string): Check[];
export declare const doctorCommand: Command;
