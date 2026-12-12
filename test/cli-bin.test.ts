import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const bin = resolve("dist/cli/index.js");

describe("built nervo binary", () => {
  it("runs --version and rules from dist with the prebuilt catalog", () => {
    const v = spawnSync(process.execPath, [bin, "--version"], { encoding: "utf8" });
    expect(v.status, `signal ${v.signal}; stderr: ${v.stderr}`).toBe(0);
    expect(v.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    const r = spawnSync(process.execPath, [bin, "rules", "--json"], { encoding: "utf8" });
    expect(r.status, `signal ${r.signal}; stderr: ${r.stderr}`).toBe(0);
    expect(JSON.parse(r.stdout)).toHaveLength(30);
  });

  it("exits 2 on an unknown command", () => {
    const r = spawnSync(process.execPath, [bin, "nope"], { encoding: "utf8" });
    expect(r.status, `signal ${r.signal}; stderr: ${r.stderr}`).toBe(2);
  });
});
