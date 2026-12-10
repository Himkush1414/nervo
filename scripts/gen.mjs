// Writes every file generated from catalog/ (docs, skill references, JSON Schemas).
// `node scripts/gen.mjs --check` writes nothing and exits 1 if any file is stale.
// Imports the built code, so run `tsc` first (npm run gen does).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "../dist/memory/catalog.js";
import {
  FILES_WITH_BLOCKS,
  fillGeneratedBlocks,
  generateAll,
  skillBlocks,
} from "../dist/memory/generate.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const catalog = loadCatalog(join(root, "catalog"));
const files = generateAll(catalog);
for (const rel of FILES_WITH_BLOCKS) {
  files.set(rel, fillGeneratedBlocks(readFileSync(join(root, rel), "utf8"), skillBlocks(catalog)));
}

const stale = [];
for (const [rel, content] of files) {
  const abs = join(root, rel);
  const current = existsSync(abs) ? readFileSync(abs, "utf8") : undefined;
  if (current === content) continue;
  stale.push(rel);
  if (!check) {
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
}

// Generated rule pages for rules that no longer exist.
const rulesDir = join(root, "docs", "rules");
if (existsSync(rulesDir)) {
  for (const name of readdirSync(rulesDir)) {
    const rel = `docs/rules/${name}`;
    if (name.endsWith(".md") && !files.has(rel)) {
      stale.push(`${rel} (orphan)`);
      if (!check) rmSync(join(root, rel));
    }
  }
}

if (check && stale.length > 0) {
  console.error(`Generated files are out of date. Run \`npm run gen\`:\n- ${stale.join("\n- ")}`);
  process.exit(1);
}
console.log(
  check
    ? `gen:check: ${files.size} files up to date`
    : `gen: ${stale.length} of ${files.size} files written`,
);
