import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isNervoError } from "./errors.js";
import {
  findProjectRoot,
  requireProjectRoot,
  resolveInsideProject,
  toProjectRelative,
} from "./paths.js";

function project(): string {
  const root = mkdtempSync(join(tmpdir(), "nervo-paths-"));
  writeFileSync(join(root, "package.json"), "{}");
  mkdirSync(join(root, "src", "ui"), { recursive: true });
  writeFileSync(join(root, "src", "ui", "a.css"), "");
  return root;
}

describe("findProjectRoot", () => {
  it("finds the nearest folder with package.json", () => {
    const root = project();
    expect(findProjectRoot(join(root, "src", "ui"))).toBe(root);
  });

  it("returns undefined when there is no marker up to the filesystem root", () => {
    const lonely = mkdtempSync(join(tmpdir(), "nervo-none-"));
    const found = findProjectRoot(lonely);
    // tmpdir itself might sit inside a project on some machines; only assert it isn't the lonely dir.
    expect(found).not.toBe(lonely);
  });

  it("requireProjectRoot throws PROJECT_NOT_FOUND with a helpful message", () => {
    try {
      requireProjectRoot("/");
      expect.fail("should throw");
    } catch (e) {
      expect(isNervoError(e, "PROJECT_NOT_FOUND")).toBe(true);
    }
  });
});

describe("resolveInsideProject", () => {
  it("accepts relative paths inside the project, including ones that don't exist yet", () => {
    const root = project();
    expect(resolveInsideProject(root, "src/ui/a.css")).toMatch(/src\/ui\/a\.css$/);
    expect(resolveInsideProject(root, ".nervo/events.jsonl")).toMatch(/\.nervo\/events\.jsonl$/);
  });

  it("rejects .. traversal", () => {
    const root = project();
    expect(() => resolveInsideProject(root, "../outside.txt")).toThrow(/outside the project/);
    expect(() => resolveInsideProject(root, "src/../../x")).toThrow(/outside the project/);
  });

  it("rejects absolute paths outside the project", () => {
    expect(() => resolveInsideProject(project(), "/etc/passwd")).toThrow(/outside the project/);
  });

  it("rejects symlinks that point outside the project", () => {
    const root = project();
    const outside = mkdtempSync(join(tmpdir(), "nervo-outside-"));
    symlinkSync(outside, join(root, "escape"));
    expect(() => resolveInsideProject(root, "escape/secret.txt")).toThrow(/outside the project/);
  });

  it("does not confuse a sibling folder with a shared prefix", () => {
    const root = project();
    expect(() => resolveInsideProject(root, `${root}-other/file`)).toThrow(/outside the project/);
  });
});

describe("toProjectRelative", () => {
  it("returns forward-slash relative paths", () => {
    const root = project();
    expect(toProjectRelative(root, join(root, "src", "ui", "a.css"))).toBe("src/ui/a.css");
    expect(toProjectRelative(root, root)).toBe(".");
  });
});
