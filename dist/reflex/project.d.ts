import type { CompiledCatalog } from "../memory/catalog.js";
import { type NervoConfig } from "../memory/schema.js";
import type { ProjectInfo } from "./types.js";
export interface LoadedProject {
    root: string;
    config: NervoConfig;
    info: ProjectInfo;
    /** True when nervo.config.json exists. */
    hasConfig: boolean;
}
/** Reads nervo.config.json and design.tokens.json. Throws INVALID_CONFIG with every problem. */
export declare function loadProject(cwd: string, catalog: CompiledCatalog): LoadedProject;
/**
 * Lists project-relative files to lint. With explicit paths, lints those
 * (files or folders) inside the project. Without, uses the config include
 * and exclude lists, plus design.tokens.json.
 */
export declare function discoverFiles(project: LoadedProject, paths: string[]): string[];
