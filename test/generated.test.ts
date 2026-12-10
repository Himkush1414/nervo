import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog } from "../src/memory/catalog.js";
import {
  estimateTokens,
  FILES_WITH_BLOCKS,
  fillGeneratedBlocks,
  generateAll,
  skillBlocks,
} from "../src/memory/generate.js";

const root = join(import.meta.dirname, "..");
const catalog = loadCatalog(join(root, "catalog"));
const files = generateAll(catalog);
for (const rel of FILES_WITH_BLOCKS) {
  files.set(rel, fillGeneratedBlocks(readFileSync(join(root, rel), "utf8"), skillBlocks(catalog)));
}

describe("generated files", () => {
  it("are committed and up to date (run `npm run gen` if this fails)", () => {
    const stale = [...files].filter(([rel, content]) => {
      const abs = join(root, rel);
      return !existsSync(abs) || readFileSync(abs, "utf8") !== content;
    });
    expect(stale.map(([rel]) => rel)).toEqual([]);
  });

  it("keep every skill reference within the 2,500-token context budget", () => {
    const over = [...files]
      .filter(([rel]) => rel.startsWith("skills/nervo-design/references/"))
      .map(([rel, content]) => [rel, estimateTokens(content)] as const)
      .filter(([, tokens]) => tokens > 2500);
    expect(over).toEqual([]);
  });

  it("keep SKILL.md within its budgets: under 150 lines, body ≤ 2,000 tokens, front matter ≤ 120", () => {
    const skill = files.get("skills/nervo-design/SKILL.md") ?? "";
    const [, front = "", body = ""] = skill.split(/^---$/m);
    expect(skill.split("\n").length).toBeLessThan(150);
    expect(estimateTokens(body)).toBeLessThanOrEqual(2000);
    expect(estimateTokens(front)).toBeLessThanOrEqual(120);
    expect(front).toMatch(/^\nname: nervo-design\ndescription: /);
  });

  it("only rewrite inside markers and reject unknown blocks", () => {
    const text = "keep\n<!-- nervo:generated:start a -->\nold\n<!-- nervo:generated:end -->\nkeep";
    expect(fillGeneratedBlocks(text, { a: "new" })).toBe(
      "keep\n<!-- nervo:generated:start a -->\nnew\n<!-- nervo:generated:end -->\nkeep",
    );
    expect(() => fillGeneratedBlocks(text, {})).toThrow('Unknown generated block "a"');
  });
});
