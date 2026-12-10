import { execFileSync, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const bin = resolve("dist/cli/index.js");

beforeAll(() => {
  execFileSync("npm", ["run", "-s", "build"], { stdio: "ignore" });
}, 120_000);

describe("built nervo binary", () => {
  it("runs --version and rules from dist with the prebuilt catalog", () => {
    const v = spawnSync(process.execPath, [bin, "--version"], { encoding: "utf8" });
    expect(v.status).toBe(0);
    expect(v.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    const r = spawnSync(process.execPath, [bin, "rules", "--json"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toHaveLength(30);
  });

  it("exits 2 on an unknown command", () => {
    const r = spawnSync(process.execPath, [bin, "nope"], { encoding: "utf8" });
    expect(r.status).toBe(2);
  });
});
