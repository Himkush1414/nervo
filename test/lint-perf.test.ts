import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const bin = resolve("dist/cli/index.js");

describe("lint performance", () => {
  // The budget covers the lint step only (the CLI's own `durationMs`), not Node
  // and CLI start-up: on a Windows drive under WSL (/mnt/d, 9p) start-up alone
  // takes 2-4 s while the lint itself stays fast (D-049).
  it("lints a 500-line CSS file and a 500-line TSX file in under 1.5 s each", () => {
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
      const wall = Math.round(performance.now() - started);
      expect(r.status, `signal ${r.signal}; stderr: ${r.stderr}`).not.toBe(2);
      expect(r.stdout, `status ${r.status}, signal ${r.signal}; stderr: ${r.stderr}`).not.toBe("");
      const report = JSON.parse(r.stdout) as { durationMs: number; totals: { files: number } };
      expect(report.totals.files).toBe(1);
      expect(report.durationMs).toBeLessThan(1500);
      console.log(
        `lint ${file} (500 lines): ${report.durationMs} ms lint, ${wall} ms with start-up`,
      );
    }
  }, 60_000);
});
