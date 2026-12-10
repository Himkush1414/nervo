import { describe, expect, it } from "vitest";
import { bufferIo } from "./io.js";
import { main } from "./main.js";

async function run(...argv: string[]) {
  const io = bufferIo();
  const code = await main(argv, io);
  return { code, out: io.stdout.join("\n"), err: io.stderr.join("\n") };
}

describe("cli", () => {
  it("prints help with no arguments", async () => {
    const r = await run();
    expect(r.code).toBe(0);
    expect(r.out).toContain("Usage: nervo <command>");
    expect(r.out).toContain("rules");
  });

  it("prints the package version", async () => {
    const r = await run("--version");
    expect(r.out).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("rejects unknown commands with exit 2", async () => {
    const r = await run("fly");
    expect(r.code).toBe(2);
    expect(r.err).toContain('Unknown command "fly"');
  });

  it("shows command help", async () => {
    const r = await run("rules", "--help");
    expect(r.out).toContain("nervo rules show <id>");
  });
});

describe("nervo rules", () => {
  it("lists all 30 rules", async () => {
    const r = await run("rules");
    expect(r.code).toBe(0);
    expect(r.out).toContain("30 rule(s)");
  });

  it("filters by severity and area, and outputs JSON", async () => {
    const r = await run("rules", "--severity", "floor", "--json");
    const rows = JSON.parse(r.out) as { severity: string }[];
    expect(rows).toHaveLength(12);
    expect(rows.every((x) => x.severity === "floor")).toBe(true);
    const a11y = JSON.parse((await run("rules", "--area", "a11y", "--json")).out) as unknown[];
    expect(a11y).toHaveLength(8);
  });

  it("searches by text", async () => {
    const r = await run("rules", "search", "contrast");
    expect(r.out.split("\n")[0]).toContain("a11y-contrast");
  });

  it("shows one rule and suggests ids for typos", async () => {
    const r = await run("rules", "show", "a11y-img-alt");
    expect(r.out).toContain("Every image has a text alternative");
    expect(r.out).toContain("https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html");
    const typo = await run("rules", "show", "a11y-img-alts");
    expect(typo.code).toBe(2);
    expect(typo.err).toContain("Did you mean: a11y-img-alt");
  });

  it("reports bad filter values and unknown flags as usage errors", async () => {
    expect((await run("rules", "--severity", "huge")).code).toBe(2);
    const r = await run("rules", "--colour");
    expect(r.code).toBe(2);
    expect(r.err).toContain("nervo rules show <id>");
  });
});
