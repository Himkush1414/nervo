import { type Pattern, type RetiredEntry, type Rule } from "./schema.js";
export interface Catalog {
    rules: Rule[];
    patterns: Pattern[];
    retired: RetiredEntry[];
}
export interface CompiledCatalog extends Catalog {
    formatVersion: 1;
    /** sha256 of the canonical rules + patterns + retired JSON, first 16 hex chars. */
    hash: string;
}
/**
 * Loads and validates the whole catalog from a folder holding
 * `rules/<area>/<id>.yaml`, `patterns/<id>.yaml` and `retired.yaml`.
 * Collects every problem and throws them together, so one run shows all
 * mistakes instead of the first one.
 */
export declare function loadCatalog(root: string): Catalog;
/** Adds a content hash so tools can tell whether two catalogs are the same. */
export declare function compileCatalog(catalog: Catalog): CompiledCatalog;
