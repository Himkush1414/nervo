import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const script = resolve("scripts/precommit-check.sh");

function repoWith(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "nervo-precommit-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  for (const [name, body] of Object.entries(files)) {
    writeFileSync(join(dir, name), body);
    execFileSync("git", ["add", "-f", name], { cwd: dir });
  }
  return dir;
}

function run(dir: string): number {
  return spawnSync("bash", [script], { cwd: dir }).status ?? -1;
}

describe("precommit-check", () => {
  it("passes for ordinary files", () => {
    expect(run(repoWith({ "a.ts": "export const a = 1;\n" }))).toBe(0);
  });

  it("refuses a staged .env.local file", () => {
    expect(run(repoWith({ ".env.local": "X=1\n" }))).toBe(1);
  });

  it("refuses a staged GitHub token pattern", () => {
    const fake = `github_pat_${"A".repeat(30)}`;
    expect(run(repoWith({ "notes.txt": `token ${fake}\n` }))).toBe(1);
  });
});
