// Compiles catalog/ into dist/catalog.json. Run after `tsc` (imports the built loader).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compileCatalog, loadCatalog } from "../dist/memory/catalog.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
try {
  const compiled = compileCatalog(loadCatalog(join(root, "catalog")));
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(join(root, "dist", "catalog.json"), `${JSON.stringify(compiled)}\n`);
  console.log(
    `catalog: ${compiled.rules.length} rules, ${compiled.patterns.length} patterns, hash ${compiled.hash}`,
  );
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
