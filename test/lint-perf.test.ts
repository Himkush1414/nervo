import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const bin = resolve("dist/cli/index.js");

beforeAll(() => {
  execFileSync("npm", ["run", "-s", "build"], { stdio: "ignore" });
}, 120_000);

describe("lint performance", () => {
  it("lints a 500-line CSS file and a 500-line TSX file end to end in under 1.5 s each", () => {
    const root = mkdtempSync(join(tmpdir(), "nervo-perf-"));
    writeFileSync(join(root, "package.json"), "{}");
    mkdirSync(join(root, "src"));
    const css = Array.from(
      { length: 100 },
      (_, i) => `.c${i} {\n  color: #333;\n  background: #fff;\n  transition: opacity 200ms;\n}`,
    ).join("\n");
    const tsx = `export function Page() {\n  return (\n    <main>\n${Array.from({ length: 494 }, (_, i) => `      <p className="text-base max-w-prose">Line ${i}</p>`).join("\n")}\n    </main>\n  );\n}\n`;
    writeFileSync(join(root, "src", "big.css"), css);
    writeFileSync(join(root, "src", "big.tsx"), tsx);
    for (const file of ["src/big.css", "src/big.tsx"]) {
      const started = performance.now();
      const r = spawnSync(process.execPath, [bin, "lint", file, "--json"], {
        cwd: root,
        encoding: "utf8",
      });
      const ms = performance.now() - started;
      expect(r.status, r.stderr).not.toBe(2);
      expect(ms).toBeLessThan(1500);
      console.log(`lint ${file} (500 lines): ${Math.round(ms)} ms end to end`);
    }
  }, 60_000);
});
