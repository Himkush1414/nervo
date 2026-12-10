import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bufferIo } from "../cli/io.js";
import { main } from "../cli/main.js";
import { readEventLog } from "../core/eventlog.js";
import { shippedCatalog } from "../memory/runtime.js";
import { discoverFiles, loadProject } from "../reflex/project.js";
import { runLint } from "../reflex/run.js";
import { tokenInfo } from "../reflex/tokens.js";
import { listScaffolds, newProject, packageName, SCAFFOLD_DIR } from "./scaffold.js";

const parent = () => mkdtempSync(join(tmpdir(), "nervo-new-"));
const read = (root: string, rel: string) => readFileSync(join(root, rel), "utf8");

function walk(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name), base) : [join(dir, e.name).slice(base.length + 1)],
  );
}

describe("scaffold catalog", () => {
  it("lists the v1 templates", () => {
    expect(listScaffolds().map((s) => s.name)).toEqual(["next-app", "static-site"]);
  });

  it("makes npm-safe package names", () => {
    expect(packageName("My Cool Site!")).toBe("my-cool-site");
    expect(packageName("...")).toBe("my-site");
  });

  it("keeps template CSS colours in step with the starter tokens", () => {
    const colors = tokenInfo(JSON.parse(read(SCAFFOLD_DIR, "_init/design.tokens.json"))).colors;
    for (const css of ["static-site/styles.css", "next-app/app/globals.css"]) {
      const hexes = read(SCAFFOLD_DIR, css).match(/#[0-9a-f]{6}\b/gi) ?? [];
      expect(hexes.length).toBeGreaterThan(5);
      for (const h of hexes) expect(colors, `${css} uses ${h}`).toContain(h.toLowerCase());
    }
  });
});

describe.each(listScaffolds().map((s) => s.name))("nervo new %s", (template) => {
  const root = join(parent(), "Demo App");
  const result = newProject({ template, dir: root, cwd: process.cwd() });
  const files = walk(root);

  it("writes a finished project with Nervo's files", () => {
    expect(result.root).toBe(root);
    for (const f of [
      "nervo.config.json",
      "design.tokens.json",
      "DESIGN.md",
      "PRODUCT.md",
      ".gitignore",
      "README.md",
    ]) {
      expect(files).toContain(f);
    }
    expect(
      files.some((f) => f.endsWith(".tmpl") || f.endsWith("_gitignore") || f === "scaffold.json"),
    ).toBe(false);
    for (const f of files) {
      if (!f.startsWith(".nervo/")) expect(read(root, f), f).not.toMatch(/\{\{\w+\}\}/);
    }
    expect(read(root, ".gitignore")).toContain(".nervo/");
    expect(readdirSync(join(root, ".."))).toEqual(["Demo App"]); // no temp folder left
  });

  it("passes every static rule from the start", () => {
    const catalog = shippedCatalog();
    const project = loadProject(root, catalog);
    const run = runLint({ catalog, project, files: discoverFiles(project, []) });
    expect(run.totals.files).toBeGreaterThan(1);
    expect(run.results.flatMap((r) => r.findings)).toEqual([]);
  });

  it("logs init.done and scaffold.done", () => {
    const nerves = readEventLog(join(root, ".nervo", "events.jsonl")).signals.map((s) => s.nerve);
    expect(nerves).toEqual(["init.done", "scaffold.done"]);
  });
});

describe("newProject safety", () => {
  it("names the package after the folder and applies the mode", () => {
    const root = join(parent(), "Shop Front");
    const r = newProject({ template: "next-app", dir: root, cwd: "/", mode: "persuade" });
    expect(JSON.parse(read(root, "package.json")).name).toBe("shop-front");
    expect(JSON.parse(read(root, "nervo.config.json")).mode).toBe("persuade");
    expect(r.mode).toBe("persuade");
  });

  it("uses an existing empty folder", () => {
    const root = join(parent(), "empty");
    mkdirSync(root);
    newProject({ template: "static-site", dir: root, cwd: "/" });
    expect(readdirSync(root)).toContain("index.html");
  });

  it("refuses non-empty folders, files, unknown templates and missing parents", () => {
    const p = parent();
    mkdirSync(join(p, "full"));
    writeFileSync(join(p, "full", "x.txt"), "keep me");
    expect(() => newProject({ template: "static-site", dir: "full", cwd: p })).toThrow(
      "is not empty",
    );
    expect(read(p, "full/x.txt")).toBe("keep me");
    writeFileSync(join(p, "file"), "");
    expect(() => newProject({ template: "static-site", dir: "file", cwd: p })).toThrow(
      "not a folder",
    );
    expect(() => newProject({ template: "nope", dir: "a", cwd: p })).toThrow('No scaffold "nope"');
    expect(() => newProject({ template: "static-site", dir: "no/such/dir", cwd: p })).toThrow(
      "Parent folder",
    );
  });
});

describe("nervo new (CLI)", () => {
  it("lists templates and creates a project", async () => {
    const p = parent();
    const list = bufferIo(p);
    expect(await main(["new", "--list"], list)).toBe(0);
    expect(list.stdout.join("\n")).toContain("static-site");
    const io = bufferIo(p);
    expect(await main(["new", "static-site", "site"], io)).toBe(0);
    expect(io.stdout.join("\n")).toContain("cd site");
  });

  it("returns 2 for missing arguments, bad modes and refused folders", async () => {
    const p = parent();
    expect(await main(["new", "static-site"], bufferIo(p))).toBe(2);
    expect(await main(["new", "static-site", "x", "--mode", "loud"], bufferIo(p))).toBe(2);
    mkdirSync(join(p, "full"));
    writeFileSync(join(p, "full", "a"), "");
    expect(await main(["new", "static-site", "full"], bufferIo(p))).toBe(2);
  });
});
