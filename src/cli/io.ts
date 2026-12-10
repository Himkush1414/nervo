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

async function readProcessStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

export function processIo(): Io {
  return {
    out: (t) => process.stdout.write(`${t}\n`),
    err: (t) => process.stderr.write(`${t}\n`),
    color: Boolean(process.stdout.isTTY) && !process.env.NO_COLOR,
    cwd: process.cwd(),
    stdin: readProcessStdin,
  };
}

/** Collects output in memory, for tests. */
export function bufferIo(
  cwd = process.cwd(),
  input = "",
): Io & { stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    out: (t) => stdout.push(t),
    err: (t) => stderr.push(t),
    color: false,
    cwd,
    stdin: async () => input,
  };
}

const CODES = { bold: 1, dim: 2, red: 31, green: 32, yellow: 33, blue: 34, gray: 90 } as const;
export type Style = keyof typeof CODES;

export function paint(io: Io, style: Style, text: string): string {
  return io.color ? `\u001b[${CODES[style]}m${text}\u001b[0m` : text;
}

/** Exit codes shared by every command. */
export const EXIT = { ok: 0, findings: 1, usage: 2 } as const;
