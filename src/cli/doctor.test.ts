import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runDoctor } from "./commands/doctor.js";
import { bufferIo } from "./io.js";
import { main } from "./main.js";

const dir = () => mkdtempSync(join(tmpdir(), "nervo-doc-"));
const byName = (checks: ReturnType<typeof runDoctor>) =>
  Object.fromEntries(checks.map((c) => [c.name, c.status]));

describe("nervo doctor", () => {
  it("passes on a project set up with nervo init", async () => {
    const root = dir();
    writeFileSync(join(root, "package.json"), "{}");
    expect(await main(["init"], bufferIo(root))).toBe(0);
    const io = bufferIo(root);
    expect(await main(["doctor"], io)).toBe(0);
    expect(byName(runDoctor(root))).toMatchObject({
      node: "ok",
      catalog: "ok",
      "plugin files": "ok",
      config: "ok",
      tokens: "ok",
      "event log": "ok",
    });
    expect(io.stdout.join("\n")).toContain("init.done");
  });

  it("warns about a bare project and fails on broken config, tokens and old Node", () => {
    const bare = dir();
    writeFileSync(join(bare, "package.json"), "{}");
    expect(byName(runDoctor(bare))).toMatchObject({
      config: "warn",
      tokens: "warn",
      "event log": "warn",
    });

    const broken = dir();
    writeFileSync(join(broken, "nervo.config.json"), '{"mode":"loud"}');
    writeFileSync(join(broken, "design.tokens.json"), "{");
    mkdirSync(join(broken, ".nervo"));
    const r = byName(runDoctor(broken, "20.11.0"));
    expect(r).toMatchObject({ node: "fail", config: "fail", tokens: "fail", gitignore: "warn" });
  });

  it("exits 1 on failures and prints JSON", async () => {
    const root = dir();
    writeFileSync(join(root, "nervo.config.json"), "{");
    const io = bufferIo(root);
    expect(await main(["doctor", "--json"], io)).toBe(1);
    expect(JSON.parse(io.stdout.join("\n")).checks[0].name).toBe("node");
    expect(await main(["doctor", "extra"], bufferIo(root))).toBe(2);
  });

  // Windows drives mounted in WSL (/mnt/*) apply chmod inconsistently, so this
  // runs only on real Linux/macOS filesystems (CI, or TMPDIR in the WSL home).
  it.skipIf(tmpdir().startsWith("/mnt/"))("reports an unwritable .nervo/", () => {
    const root = dir();
    writeFileSync(join(root, "package.json"), "{}");
    mkdirSync(join(root, ".nervo"));
    chmodSync(join(root, ".nervo"), 0o500);
    const status = byName(runDoctor(root))["event log"];
    if (process.getuid?.() === 0)
      expect(status).toBe("ok"); // root ignores permissions
    else expect(status).toBe("fail");
    chmodSync(join(root, ".nervo"), 0o700);
  });
});
