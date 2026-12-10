/** Where a command writes. Tests pass a buffer; the real CLI passes process streams. */
export interface Io {
  out(text: string): void;
  err(text: string): void;
  /** Use ANSI colour? Off when NO_COLOR is set or output isn't a terminal. */
  color: boolean;
  /** Working directory for project lookups. */
  cwd: string;
}

export function processIo(): Io {
  return {
    out: (t) => process.stdout.write(`${t}\n`),
    err: (t) => process.stderr.write(`${t}\n`),
    color: Boolean(process.stdout.isTTY) && !process.env.NO_COLOR,
    cwd: process.cwd(),
  };
}

/** Collects output in memory, for tests. */
export function bufferIo(cwd = process.cwd()): Io & { stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    out: (t) => stdout.push(t),
    err: (t) => stderr.push(t),
    color: false,
    cwd,
  };
}

const CODES = { bold: 1, dim: 2, red: 31, green: 32, yellow: 33, blue: 34, gray: 90 } as const;
export type Style = keyof typeof CODES;

export function paint(io: Io, style: Style, text: string): string {
  return io.color ? `\u001b[${CODES[style]}m${text}\u001b[0m` : text;
}

/** Exit codes shared by every command. */
export const EXIT = { ok: 0, findings: 1, usage: 2 } as const;
