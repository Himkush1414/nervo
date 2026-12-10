import type { CompiledCatalog } from "./catalog.js";
import { type Area, type Mode, type Pattern, type Rule, type Severity } from "./schema.js";
export interface RuleQuery {
    /** Free text matched against id, title, why, do and don't. */
    text?: string;
    area?: Area;
    severity?: Severity;
    mode?: Mode;
    limit?: number;
}
export interface Scored<T> {
    item: T;
    score: number;
}
/** Searches rules by filters and text. Results are ordered by score, then severity, then id. */
export declare function searchRules(catalog: CompiledCatalog, q?: RuleQuery): Scored<Rule>[];
export declare function getRule(catalog: CompiledCatalog, id: string): Rule | undefined;
export interface PatternQuery {
    text?: string;
    mode?: Mode;
    limit?: number;
}
export declare function searchPatterns(catalog: CompiledCatalog, q?: PatternQuery): Scored<Pattern>[];
export declare function getPattern(catalog: CompiledCatalog, id: string): Pattern | undefined;
/** Suggests close ids for a typo, e.g. "a11y-img-alts" → "a11y-img-alt". */
export declare function suggestIds(ids: string[], wanted: string, max?: number): string[];
