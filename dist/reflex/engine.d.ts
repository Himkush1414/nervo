import type { CompiledCatalog } from "../memory/catalog.js";
import { type NervoConfig } from "../memory/schema.js";
import type { Check, Finding, Lang, ProjectInfo } from "./types.js";
export interface LintOptions {
    catalog: CompiledCatalog;
    config: Pick<NervoConfig, "mode" | "rules">;
    project: ProjectInfo;
    /** Run only these rule ids (tests, `--rule`). */
    only?: string[];
    checks?: ReadonlyMap<string, Check>;
}
export interface FileResult {
    file: string;
    findings: Finding[];
    /** Ignored waivers, crashed checks and other things the author should see. */
    notes: string[];
}
/** Lints one file's text. Pure apart from the catalog: no disk access. */
export declare function lintSource(path: string, text: string, lang: Lang, opts: LintOptions): FileResult;
export interface Totals {
    files: number;
    floor: number;
    reflex: number;
    polish: number;
    waived: number;
}
/** Adds up findings; waived findings are counted apart and never fail anything. */
export declare function totals(results: FileResult[]): Totals;
