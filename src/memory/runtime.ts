import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../core/pkg.js";
import { type CompiledCatalog, compileCatalog, loadCatalog } from "./catalog.js";

let cached: CompiledCatalog | undefined;

/**
 * The catalog that ships with this package. Uses the prebuilt
 * dist/catalog.json when present (fast), otherwise compiles catalog/ YAML
 * (development and tests).
 */
export function shippedCatalog(): CompiledCatalog {
  if (cached) return cached;
  const built = join(PACKAGE_ROOT, "dist", "catalog.json");
  cached = existsSync(built)
    ? (JSON.parse(readFileSync(built, "utf8")) as CompiledCatalog)
    : compileCatalog(loadCatalog(join(PACKAGE_ROOT, "catalog")));
  return cached;
}
