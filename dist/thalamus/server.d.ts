import type { Readable, Writable } from "node:stream";
import { z } from "zod";
/**
 * A small MCP server over stdio: newline-delimited JSON-RPC 2.0, tools only.
 * Written in-house instead of using @modelcontextprotocol/sdk because the SDK
 * brings 17 runtime packages (HTTP servers, auth) that a read-only stdio
 * server doesn't need. Interop is tested against the official SDK client.
 */
/** Newest first. We answer with the client's version when we support it. */
export declare const PROTOCOL_VERSIONS: readonly ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export interface Tool<S extends z.ZodObject = z.ZodObject> {
    name: string;
    title: string;
    description: string;
    input: S;
    run(args: z.infer<S>): unknown;
}
/** Erases the schema type so tools with different inputs share one list. */
export declare function tool<S extends z.ZodObject>(t: Tool<S>): Tool;
export interface ServerOptions {
    name: string;
    version: string;
    instructions?: string;
    tools: Tool[];
    /** Called after every tool call, for the event log. Must not throw. */
    onCall?: (tool: string, durationMs: number, ok: boolean) => void;
}
type Id = string | number;
interface Response {
    jsonrpc: "2.0";
    id: Id | null;
    result?: unknown;
    error?: {
        code: number;
        message: string;
        data?: unknown;
    };
}
export declare class McpServer {
    #private;
    constructor(opts: ServerOptions);
    /** Handles one decoded message. Returns the response, or undefined for notifications. */
    handle(message: unknown): Response | Response[] | undefined;
    /** Reads requests line by line from `input` and writes responses to `output` until input ends. */
    serve(input: Readable, output: Writable): Promise<void>;
}
export {};
