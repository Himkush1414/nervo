import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog } from "../src/memory/catalog.js";
import { estimateTokens, generateAll } from "../src/memory/generate.js";

const root = join(import.meta.dirname, "..");
const files = generateAll(loadCatalog(join(root, "catalog")));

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
});
