import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// What `npm pack` would put in the package (dist/ is built by the global setup).
const root = join(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const [packed] = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: root,
    encoding: "utf8",
  }),
) as { files: { path: string }[]; size: number; unpackedSize: number }[];
const files = (packed?.files ?? []).map((f) => f.path);

describe("published package contents", () => {
  it("contains the CLI, catalog, viewer, plugin and scaffolds", () => {
    for (const f of [
      "dist/cli/index.js",
      "dist/catalog.json",
      "dist/viewer/index.html",
      "dist/viewer/app.js",
      "bin/nervo",
      ".claude-plugin/plugin.json",
      "hooks/hooks.json",
      "skills/nervo-design/SKILL.md",
      "scaffolds/_init/design.tokens.json",
      "scaffolds/next-app/_gitignore",
      "scaffolds/static-site/index.html.tmpl",
      "LICENSE",
      "README.md",
    ]) {
      expect(files).toContain(f);
    }
  });

  it("leaves out secrets, private notes, docs and README assets, sources, tests and dev files", () => {
    const bad = files.filter(
      (f) =>
        /(^|\/)\.env/.test(f) ||
        f.startsWith("private/") ||
        f.startsWith("docs/") ||
        f.startsWith("src/") ||
        f.startsWith("test/") ||
        f.startsWith("node_modules/") ||
        f.startsWith("coverage/") ||
        f.startsWith(".nervo/") ||
        /\.test\.(js|ts)$/.test(f) ||
        f.endsWith(".tsbuildinfo"),
    );
    expect(bad).toEqual([]);
  });

  it("has no install scripts and stays small", () => {
    for (const hook of ["preinstall", "install", "postinstall", "prepare"])
      expect(pkg.scripts?.[hook]).toBeUndefined();
    expect(packed?.size).toBeLessThan(1_000_000);
    expect(Object.keys(pkg.dependencies)).toEqual(["yaml", "zod"]);
  });
});
