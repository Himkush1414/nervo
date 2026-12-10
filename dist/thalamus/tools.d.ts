import type { CompiledCatalog } from "../memory/catalog.js";
import { type Tool } from "./server.js";
export interface ToolContext {
    catalog: CompiledCatalog;
    /** Where the project lives: the folder Claude Code started in. */
    cwd: string;
}
export declare function createTools(ctx: ToolContext): Tool[];
