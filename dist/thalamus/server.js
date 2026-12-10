import { createInterface } from "node:readline";
import { z } from "zod";
import { errorMessage, isNervoError } from "../core/errors.js";
/**
 * A small MCP server over stdio: newline-delimited JSON-RPC 2.0, tools only.
 * Written in-house instead of using @modelcontextprotocol/sdk because the SDK
 * brings 17 runtime packages (HTTP servers, auth) that a read-only stdio
 * server doesn't need. Interop is tested against the official SDK client.
 */
/** Newest first. We answer with the client's version when we support it. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
/** Erases the schema type so tools with different inputs share one list. */
export function tool(t) {
    return t;
}
const ERR = {
    parse: -32700,
    invalidRequest: -32600,
    noMethod: -32601,
    invalidParams: -32602,
    internal: -32603,
};
const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({
    jsonrpc: "2.0",
    id,
    error: { code, message },
});
function inputSchema(schema) {
    const { $schema: _drop, ...rest } = z.toJSONSchema(schema, {
        target: "draft-2020-12",
        io: "input",
    });
    return rest;
}
const isId = (v) => typeof v === "string" || typeof v === "number";
export class McpServer {
    #opts;
    #tools;
    constructor(opts) {
        this.#opts = opts;
        this.#tools = new Map(opts.tools.map((t) => [t.name, t]));
    }
    /** Handles one decoded message. Returns the response, or undefined for notifications. */
    handle(message) {
        if (Array.isArray(message)) {
            if (message.length === 0)
                return fail(null, ERR.invalidRequest, "Empty batch");
            const out = message.map((m) => this.#one(m)).filter((r) => r !== undefined);
            return out.length > 0 ? out : undefined;
        }
        return this.#one(message);
    }
    #one(message) {
        if (message === null || typeof message !== "object")
            return fail(null, ERR.invalidRequest, "Invalid request");
        const m = message;
        if (m.jsonrpc !== "2.0")
            return fail(isId(m.id) ? m.id : null, ERR.invalidRequest, "Invalid request");
        if (typeof m.method !== "string") {
            // A response to a request we sent (we send none) or junk: ignore responses, reject the rest.
            return "result" in m || "error" in m
                ? undefined
                : fail(isId(m.id) ? m.id : null, ERR.invalidRequest, "Invalid request");
        }
        if (m.id === undefined)
            return undefined; // notification: initialized, cancelled, …
        if (!isId(m.id))
            return fail(null, ERR.invalidRequest, "Invalid id");
        const params = (m.params ?? {});
        switch (m.method) {
            case "initialize":
                return ok(m.id, this.#initialize(params));
            case "ping":
                return ok(m.id, {});
            case "tools/list":
                return ok(m.id, { tools: [...this.#tools.values()].map((t) => this.#describe(t)) });
            case "tools/call":
                return this.#call(m.id, params);
            default:
                return fail(m.id, ERR.noMethod, `Method not found: ${m.method}`);
        }
    }
    #initialize(params) {
        const asked = params.protocolVersion;
        const protocolVersion = PROTOCOL_VERSIONS.includes(asked)
            ? asked
            : PROTOCOL_VERSIONS[0];
        return {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: this.#opts.name, version: this.#opts.version },
            ...(this.#opts.instructions ? { instructions: this.#opts.instructions } : {}),
        };
    }
    #describe(t) {
        return {
            name: t.name,
            title: t.title,
            description: t.description,
            inputSchema: inputSchema(t.input),
            annotations: {
                title: t.title,
                readOnlyHint: true,
                destructiveHint: false,
                idempotentHint: true,
                openWorldHint: false,
            },
        };
    }
    #call(id, params) {
        const name = params.name;
        const t = typeof name === "string" ? this.#tools.get(name) : undefined;
        if (!t)
            return fail(id, ERR.invalidParams, `Unknown tool: ${String(name)}`);
        const started = performance.now();
        let result;
        const parsed = t.input.safeParse(params.arguments ?? {});
        if (!parsed.success) {
            const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(input)"}: ${i.message}`);
            result = {
                content: [{ type: "text", text: `Invalid arguments:\n- ${issues.join("\n- ")}` }],
                isError: true,
            };
        }
        else {
            try {
                const value = t.run(parsed.data);
                result = {
                    content: [
                        { type: "text", text: typeof value === "string" ? value : JSON.stringify(value) },
                    ],
                };
            }
            catch (e) {
                const text = isNervoError(e) ? `${e.code}: ${e.message}` : `Error: ${errorMessage(e)}`;
                result = { content: [{ type: "text", text }], isError: true };
            }
        }
        try {
            this.#opts.onCall?.(t.name, Math.round(performance.now() - started), !result.isError);
        }
        catch {
            // logging must never break a tool call
        }
        return ok(id, result);
    }
    /** Reads requests line by line from `input` and writes responses to `output` until input ends. */
    async serve(input, output) {
        const lines = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
        for await (const line of lines) {
            if (line.trim() === "")
                continue;
            let response;
            try {
                response = this.handle(JSON.parse(line));
            }
            catch (e) {
                response =
                    e instanceof SyntaxError
                        ? fail(null, ERR.parse, "Parse error")
                        : fail(null, ERR.internal, errorMessage(e));
            }
            if (response !== undefined)
                output.write(`${JSON.stringify(response)}\n`);
        }
    }
}
//# sourceMappingURL=server.js.map