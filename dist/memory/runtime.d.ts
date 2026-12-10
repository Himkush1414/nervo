import { type CompiledCatalog } from "./catalog.js";
/**
 * The catalog that ships with this package. Uses the prebuilt
 * dist/catalog.json when present (fast), otherwise compiles catalog/ YAML
 * (development and tests).
 */
export declare function shippedCatalog(): CompiledCatalog;
