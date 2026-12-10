import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bufferIo } from "../cli/io.js";
import { main } from "../cli/main.js";
import { readEventLog } from "../core/eventlog.js";
import { configSchema } from "../memory/schema.js";
import { validateDtcg } from "../reflex/tokens.js";
import { detectFramework, includeFor, initProject } from "./init.js";

function dir(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "nervo-init-"));
  for (const [rel, body] of Object.entries(files)) writeFileSync(join(root, rel), body);
  return root;
}
const read = (root: string, rel: string) => readFileSync(join(root, rel), "utf8");

describe("detectFramework", () => {
  it("reads package.json dependencies", () => {
    expect(detectFramework(dir({ "package.json": '{"dependencies":{"next":"16"}}' }))).toBe("next");
    expect(detectFramework(dir({ "package.json": '{"devDependencies":{"astro":"5"}}' }))).toBe(
      "astro",
    );
    expect(detectFramework(dir({ "package.json": '{"devDependencies":{"vite":"7"}}' }))).toBe(
      "vite",
    );
    expect(detectFramework(dir({ "package.json": '{"dependencies":{"express":"5"}}' }))).toBe(
      "other",
    );
    expect(detectFramework(dir({ "package.json": "{}" }))).toBe("static");
    expect(detectFramework(dir({ "package.json": "{oops" }))).toBe("other");
    expect(detectFramework(dir())).toBe("static");
  });
});

describe("initProject", () => {
  it("writes valid config, tokens and docs, creates .nervo/ and a .gitignore", () => {
    const root = dir({ "package.json": '{"dependencies":{"next":"16"}}' });
    const r = initProject({ root, mode: "operate" });
    expect(r.created).toEqual([
      "nervo.config.json",
      "design.tokens.json",
      "DESIGN.md",
      "PRODUCT.md",
      ".nervo/",
    ]);
    expect(r.gitignore).toBe("created");
    const config = configSchema.parse(JSON.parse(read(root, "nervo.config.json")));
    expect(config).toMatchObject({ mode: "operate", include: includeFor("next") });
    expect(validateDtcg(JSON.parse(read(root, "design.tokens.json")))).toEqual([]);
    expect(read(root, "DESIGN.md")).toContain("`operate`");
    expect(read(root, ".gitignore")).toBe("# Nervo's local event log\n.nervo/\n");
    const signals = readEventLog(join(root, ".nervo", "events.jsonl")).signals;
    expect(signals.map((s) => s.nerve)).toEqual(["init.done"]);
  });

  it("never overwrites, and reports the existing mode", () => {
    const root = dir({
      "DESIGN.md": "mine",
      "nervo.config.json": '{"mode":"read"}',
      ".gitignore": "dist\n/.nervo\n",
    });
    mkdirSync(join(root, ".nervo"));
    const r = initProject({ root, mode: "operate" });
    expect(r.skipped).toEqual(["nervo.config.json", "DESIGN.md", ".nervo/"]);
    expect(r.created).toEqual(["design.tokens.json", "PRODUCT.md"]);
    expect(read(root, "DESIGN.md")).toBe("mine");
    expect(read(root, "nervo.config.json")).toBe('{"mode":"read"}');
    expect(r.mode).toBe("read");
    expect(r.notes[0]).toContain("--mode operate was not applied");
    expect(r.gitignore).toBe("present");
    expect(read(root, ".gitignore")).toBe("dist\n/.nervo\n");
  });

  it("appends to a .gitignore without a trailing newline", () => {
    const root = dir({ ".gitignore": "node_modules" });
    expect(initProject({ root }).gitignore).toBe("added");
    expect(read(root, ".gitignore")).toBe("node_modules\n\n# Nervo's local event log\n.nervo/\n");
  });

  it("writes nothing on a dry run", () => {
    const root = dir();
    const r = initProject({ root, dryRun: true });
    expect(r.created).toHaveLength(5);
    expect(() => read(root, "nervo.config.json")).toThrow();
    expect(() => read(root, ".gitignore")).toThrow();
  });
});

describe("nervo init", () => {
  it("prints what it did, a first check and the next steps", async () => {
    const root = dir({
      "package.json": "{}",
      "index.html": '<html lang="en"><body><main><h1>Hi</h1></main></body></html>',
    });
    const io = bufferIo(root);
    expect(await main(["init"], io)).toBe(0);
    const out = io.stdout.join("\n");
    expect(out).toContain("framework: static, mode: persuade");
    expect(out).toMatch(/First check: 0 floor, \d+ reflex/);
    expect(out).toContain("/plugin install nervo@nervo");
  });

  it("supports --json and rejects bad options", async () => {
    const root = dir({ "package.json": "{}" });
    const io = bufferIo(root);
    expect(await main(["init", "--json", "--dry-run"], io)).toBe(0);
    expect(JSON.parse(io.stdout.join("\n"))).toMatchObject({ dryRun: true, framework: "static" });
    expect(await main(["init", "--mode", "loud"], bufferIo(root))).toBe(2);
    expect(await main(["init", "somewhere"], bufferIo(root))).toBe(2);
  });
});
