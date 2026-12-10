import type { Catalog } from "./catalog.js";
import { type Area, type Pattern, type Rule } from "./schema.js";
/** Banner at the top of every generated file. */
export declare const GENERATED_BANNER = "<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->";
/** docs/rules/<id>.md: the full human-readable page for one rule. */
export declare function ruleDoc(rule: Rule): string;
/** docs/rules/README.md: index of every rule. */
export declare function rulesIndex(rules: Rule[]): string;
/** skills/nervo-design/references/<area>.md: compact rules for Claude, one file per area. */
export declare function skillReference(area: Area, rules: Rule[]): string;
/** skills/nervo-design/references/patterns.md: all patterns, compact. */
export declare function patternsReference(patterns: Pattern[]): string;
/** skills/nervo-design/references/checklist.md: what to check by eye before calling work done. */
export declare function reviewChecklist(rules: Rule[]): string;
/** JSON Schemas for editors, generated from the Zod schemas. */
export declare function jsonSchemas(): Record<string, unknown>;
/** Every generated file, keyed by repo-relative path. */
export declare function generateAll(catalog: Catalog): Map<string, string>;
/**
 * Rewrites only the text between `<!-- nervo:generated:start <name> -->` and
 * `<!-- nervo:generated:end -->` markers in a hand-written file. Throws if a
 * marker names a block we don't generate, so typos can't go unnoticed.
 */
export declare function fillGeneratedBlocks(text: string, blocks: Record<string, string>): string;
/** The generated parts of skills/nervo-design/SKILL.md. */
export declare function skillBlocks(catalog: Catalog): Record<string, string>;
/** Hand-written files with generated blocks, keyed by repo-relative path. */
export declare const FILES_WITH_BLOCKS: readonly ["skills/nervo-design/SKILL.md"];
/** Rough token estimate used for context budgets (characters / 4). */
export declare function estimateTokens(text: string): number;
