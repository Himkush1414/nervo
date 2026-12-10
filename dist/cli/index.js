#!/usr/bin/env node
// Checked before anything else loads, so old Node versions get a clear message
// instead of a syntax or API error from deep inside the code.
const major = Number(process.versions.node.split(".")[0]);
if (major < 22) {
    process.stderr.write(`Nervo needs Node.js 22 or newer; this is ${process.version}. Update from https://nodejs.org\n`);
    process.exit(2);
}
const { processIo } = await import("./io.js");
const { main } = await import("./main.js");
process.exitCode = await main(process.argv.slice(2), processIo());
export {};
//# sourceMappingURL=index.js.map