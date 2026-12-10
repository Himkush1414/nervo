import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readEventLog } from "../src/core/eventlog.js";

// Talks to the built `nervo mcp` with the official MCP SDK client over real stdio.
const bin = resolve("dist/cli/index.js");
let root: string;
let client: Client;

const text = (r: unknown) => {
  const content = (r as { content: { type: string; text: string }[] }).content;
  return content[0]?.text ?? "";
};
const json = (r: unknown) => JSON.parse(text(r));

beforeAll(async () => {
  execFileSync("npm", ["run", "-s", "build"], { stdio: "ignore" });
  root = mkdtempSync(join(tmpdir(), "nervo-mcp-"));
  writeFileSync(join(root, "package.json"), "{}");
  mkdirSync(join(root, "src"));
  mkdirSync(join(root, ".nervo"));
  writeFileSync(join(root, "src", "a.html"), `<img src="x.png">`);
  writeFileSync(
    join(root, "design.tokens.json"),
    JSON.stringify({
      color: {
        brand: { $type: "color", $value: { colorSpace: "srgb", components: [0, 0.2, 0.4] } },
      },
    }),
  );
  client = new Client({ name: "nervo-test", version: "0.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [bin, "mcp"],
      cwd: root,
      env: { ...(process.env as Record<string, string>), CLAUDE_PROJECT_DIR: root },
      stderr: "pipe",
    }),
  );
}, 120_000);

afterAll(async () => {
  await client?.close();
});

describe("nervo mcp with the official SDK client", () => {
  it("initializes with server info and instructions", () => {
    expect(client.getServerVersion()).toMatchObject({ name: "nervo" });
    expect(client.getInstructions()).toContain("floor");
  });

  it("lists the six read-only tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "lint",
      "pattern_get",
      "patterns_search",
      "rule_get",
      "rules_search",
      "tokens_get",
    ]);
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(true);
  });

  it("searches and reads rules and patterns", async () => {
    const found = json(
      await client.callTool({ name: "rules_search", arguments: { text: "contrast", limit: 3 } }),
    );
    expect(found.rules[0].id).toMatch(/contrast/);
    const rule = json(
      await client.callTool({ name: "rule_get", arguments: { id: "a11y-img-alt" } }),
    );
    expect(rule).toMatchObject({ id: "a11y-img-alt", severity: "floor" });
    const missing = await client.callTool({ name: "rule_get", arguments: { id: "a11y-img-alts" } });
    expect(missing.isError).toBe(true);
    expect(text(missing)).toContain("Did you mean: a11y-img-alt");
    const pats = json(
      await client.callTool({ name: "patterns_search", arguments: { text: "pricing" } }),
    );
    expect(pats.patterns[0].id).toBe("pricing-honest-tiers");
    const pat = json(
      await client.callTool({ name: "pattern_get", arguments: { id: "nav-skip-link" } }),
    );
    expect(pat.structure[0]).toBe("skip-link");
  });

  it("lints project files and refuses paths outside the project", async () => {
    const res = json(await client.callTool({ name: "lint", arguments: { paths: ["src"] } }));
    expect(res.floorClean).toBe(false);
    expect(res.findings.map((f: { ruleId: string }) => f.ruleId)).toContain("a11y-img-alt");
    const outside = await client.callTool({ name: "lint", arguments: { paths: ["../"] } });
    expect(outside.isError).toBe(true);
    expect(text(outside)).toContain("PATH_OUTSIDE_PROJECT");
    const bad = await client.callTool({ name: "lint", arguments: { paths: "src" } });
    expect(bad.isError).toBe(true);
  });

  it("reads the project's tokens", async () => {
    const res = json(await client.callTool({ name: "tokens_get", arguments: {} }));
    expect(res).toMatchObject({ exists: true, valid: true, summary: { colors: ["#003366"] } });
  });

  it("logs every call as mcp.call in the project's event log", () => {
    const calls = readEventLog(join(root, ".nervo", "events.jsonl")).signals.filter(
      (s) => s.nerve === "mcp.call",
    );
    expect(calls.length).toBeGreaterThanOrEqual(8);
    expect(calls.some((s) => (s.payload as { ok: boolean }).ok === false)).toBe(true);
  });
});
