/** Where a command writes. Tests pass a buffer; the real CLI passes process streams. */
export interface Io {
    out(text: string): void;
    err(text: string): void;
    /** Use ANSI colour? Off when NO_COLOR is set or output isn't a terminal. */
    color: boolean;
    /** Working directory for project lookups. */
    cwd: string;
    /** Reads all of standard input (hook commands get JSON there). */
    stdin(): Promise<string>;
}
export declare function processIo(): Io;
/** Collects output in memory, for tests. */
export declare function bufferIo(cwd?: string, input?: string): Io & {
    stdout: string[];
    stderr: string[];
};
declare const CODES: {
    readonly bold: 1;
    readonly dim: 2;
    readonly red: 31;
    readonly green: 32;
    readonly yellow: 33;
    readonly blue: 34;
    readonly gray: 90;
};
export type Style = keyof typeof CODES;
export declare function paint(io: Io, style: Style, text: string): string;
/** Exit codes shared by every command. */
export declare const EXIT: {
    readonly ok: 0;
    readonly findings: 1;
    readonly usage: 2;
};
export {};
