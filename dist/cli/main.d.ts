import { type Io } from "./io.js";
/** Runs the CLI and returns the exit code: 0 ok, 1 findings, 2 usage or other errors. */
export declare function main(argv: string[], io: Io): Promise<number>;
