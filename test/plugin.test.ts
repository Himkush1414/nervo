import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HOOK_EVENTS } from "../src/sense/cc-hooks.js";

const root = join(import.meta.dirname, "..");
const json = (rel: string) => JSON.parse(readFileSync(join(root, rel), "utf8"));
const pkg = json("package.json");

interface HookHandler {
  type: string;
  command: string;
  args?: string[];
  timeout?: number;
}

describe("Claude Code plugin files", () => {
  it("plugin.json matches package.json", () => {
    const plugin = json(".claude-plugin/plugin.json");
    expect(plugin.name).toBe("nervo");
    expect(plugin.version).toBe(pkg.version);
    expect(plugin.license).toBe(pkg.license);
  });

  it("declares the MCP server inline, running the packaged CLI", () => {
    const plugin = json(".claude-plugin/plugin.json");
    expect(plugin.mcpServers).toEqual({
      nervo: { command: "node", args: [`\${CLAUDE_PLUGIN_ROOT}/${pkg.bin.nervo}`, "mcp"] },
    });
    expect(existsSync(join(root, ".mcp.json"))).toBe(false);
  });

  it("the marketplace installs the plugin from the release branch", () => {
    const market = json(".claude-plugin/marketplace.json");
    expect(market.plugins).toEqual([
      expect.objectContaining({
        name: "nervo",
        source: { source: "github", repo: "Himkush1414/nervo", ref: "release" },
      }),
    ]);
  });

  it("every hook runs the packaged CLI in exec form with a known event and a timeout", () => {
    const { hooks } = json("hooks/hooks.json") as {
      hooks: Record<string, { matcher?: string; hooks: HookHandler[] }[]>;
    };
    const handlers = Object.values(hooks).flatMap((groups) => groups.flatMap((g) => g.hooks));
    expect(handlers.length).toBe(3);
    for (const h of handlers) {
      expect(h).toMatchObject({ type: "command", command: "node" });
      expect(h.args?.[0]).toBe(`\${CLAUDE_PLUGIN_ROOT}/${pkg.bin.nervo}`);
      expect(h.args?.[1]).toBe("hook");
      expect(Object.keys(HOOK_EVENTS)).toContain(h.args?.[2]);
      expect(h.timeout).toBeLessThanOrEqual(15);
    }
  });

  it("ships bin/nervo, executable, and every plugin folder in the package", () => {
    accessSync(join(root, "bin", "nervo"), constants.X_OK);
    for (const entry of ["bin", "skills", "hooks", ".claude-plugin", "dist", "catalog"]) {
      expect(pkg.files).toContain(entry);
    }
    expect(existsSync(join(root, "skills", "nervo-design", "SKILL.md"))).toBe(true);
  });
});
