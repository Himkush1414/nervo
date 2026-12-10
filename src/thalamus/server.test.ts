import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { McpServer, PROTOCOL_VERSIONS, tool } from "./server.js";

const onCall = vi.fn();
const server = new McpServer({
  name: "t",
  version: "1.0.0",
  instructions: "hi",
  onCall,
  tools: [
    tool({
      name: "echo",
      title: "Echo",
      description: "Echoes",
      input: z.object({ text: z.string() }),
      run: ({ text }) =>
        text === "boom"
          ? (() => {
              throw new Error("broke");
            })()
          : { text },
    }),
  ],
});
const req = (id: number, method: string, params?: unknown) => ({
  jsonrpc: "2.0",
  id,
  method,
  params,
});

describe("McpServer", () => {
  it("negotiates the protocol version", () => {
    expect(server.handle(req(1, "initialize", { protocolVersion: "2025-06-18" }))).toMatchObject({
      result: { protocolVersion: "2025-06-18", serverInfo: { name: "t" }, instructions: "hi" },
    });
    expect(server.handle(req(2, "initialize", { protocolVersion: "1999-01-01" }))).toMatchObject({
      result: { protocolVersion: PROTOCOL_VERSIONS[0] },
    });
  });

  it("lists tools with a JSON Schema and read-only annotations", () => {
    const res = server.handle(req(1, "tools/list")) as {
      result: { tools: Record<string, unknown>[] };
    };
    expect(res.result.tools[0]).toMatchObject({
      name: "echo",
      inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
      annotations: { readOnlyHint: true },
    });
    expect(res.result.tools[0]?.inputSchema).not.toHaveProperty("$schema");
  });

  it("runs tools; bad arguments and thrown errors become isError results", () => {
    expect(
      server.handle(req(1, "tools/call", { name: "echo", arguments: { text: "a" } })),
    ).toMatchObject({
      result: { content: [{ type: "text", text: '{"text":"a"}' }] },
    });
    expect(server.handle(req(2, "tools/call", { name: "echo", arguments: {} }))).toMatchObject({
      result: { isError: true, content: [{ text: expect.stringContaining("Invalid arguments") }] },
    });
    expect(
      server.handle(req(3, "tools/call", { name: "echo", arguments: { text: "boom" } })),
    ).toMatchObject({
      result: { isError: true, content: [{ text: "Error: broke" }] },
    });
    expect(onCall).toHaveBeenCalledWith("echo", expect.any(Number), false);
  });

  it("returns JSON-RPC errors for unknown tools, methods and bad messages", () => {
    expect(server.handle(req(1, "tools/call", { name: "nope" }))).toMatchObject({
      error: { code: -32602 },
    });
    expect(server.handle(req(2, "resources/list"))).toMatchObject({
      id: 2,
      error: { code: -32601 },
    });
    expect(server.handle({ id: 3, method: "ping" })).toMatchObject({ error: { code: -32600 } });
    expect(server.handle("x")).toMatchObject({ id: null, error: { code: -32600 } });
    expect(server.handle([])).toMatchObject({ error: { code: -32600 } });
  });

  it("answers ping, ignores notifications and responses, handles batches", () => {
    expect(server.handle(req(1, "ping"))).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    expect(server.handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeUndefined();
    expect(server.handle({ jsonrpc: "2.0", id: 9, result: {} })).toBeUndefined();
    expect(
      server.handle([req(1, "ping"), { jsonrpc: "2.0", method: "x" }, req(2, "ping")]),
    ).toHaveLength(2);
  });
});
