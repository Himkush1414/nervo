async function readProcessStdin() {
    if (process.stdin.isTTY)
        return "";
    const chunks = [];
    for await (const chunk of process.stdin)
        chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString("utf8");
}
export function processIo() {
    return {
        out: (t) => process.stdout.write(`${t}\n`),
        err: (t) => process.stderr.write(`${t}\n`),
        color: Boolean(process.stdout.isTTY) && !process.env.NO_COLOR,
        cwd: process.cwd(),
        stdin: readProcessStdin,
    };
}
/** Collects output in memory, for tests. */
export function bufferIo(cwd = process.cwd(), input = "") {
    const stdout = [];
    const stderr = [];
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
const CODES = { bold: 1, dim: 2, red: 31, green: 32, yellow: 33, blue: 34, gray: 90 };
export function paint(io, style, text) {
    return io.color ? `\u001b[${CODES[style]}m${text}\u001b[0m` : text;
}
/** Exit codes shared by every command. */
export const EXIT = { ok: 0, findings: 1, usage: 2 };
//# sourceMappingURL=io.js.map