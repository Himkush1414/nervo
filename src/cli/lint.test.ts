import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { readEventLog } from "../core/eventlog.js";
import { bufferIo } from "./io.js";
import { main } from "./main.js";

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "nervo-lint-"));
  writeFileSync(join(root, "package.json"), "{}");
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}

async function lint(root: string, ...argv: string[]) {
  const io = bufferIo(root);
  const code = await main(["lint", ...argv], io);
  return { code, out: io.stdout.join("\n"), err: io.stderr.join("\n") };
}

const clean = `<!doctype html>\n<html lang="en"><body><img src="a.png" alt="A chart" width="10" height="10"></body></html>`;

describe("nervo lint", () => {
  it("exits 0 for a clean project and prints the summary", async () => {
    const r = await lint(project({ "src/index.html": clean }));
    expect(r.code).toBe(0);
    expect(r.out).toContain("0 floor · 0 reflex · 0 polish · 0 waived in 1 file");
  });

  it("exits 1 on floor findings, with positions and fix hints", async () => {
    const r = await lint(project({ "src/a.html": `<img src="x.png" width="1" height="1">` }));
    expect(r.code).toBe(1);
    expect(r.out).toContain("src/a.html");
    expect(r.out).toMatch(/1:1\s+floor\s+a11y-img-alt/);
    expect(r.out).toContain("→ Add alt=");
  });

  it("respects --fail-on and --rule", async () => {
    const root = project({ "src/a.html": `<img src="x.png" alt="x">` });
    expect((await lint(root, "--fail-on", "floor")).code).toBe(0);
    expect((await lint(root, "--fail-on", "none")).code).toBe(0);
    expect((await lint(root)).code).toBe(1);
    const only = await lint(root, "--rule", "a11y-img-alt");
    expect(only.code).toBe(0);
    expect((await lint(root, "--rule", "nope")).code).toBe(2);
  });

  it("prints JSON", async () => {
    const r = await lint(project({ "src/a.html": `<img src="x.png">` }), "--json");
    const json = JSON.parse(r.out);
    expect(json.totals).toMatchObject({ files: 1, floor: 1, reflex: 1 });
    expect(json.results[0].findings[0]).toMatchObject({
      ruleId: "a11y-img-alt",
      file: "src/a.html",
      line: 1,
    });
  });

  it("uses include and exclude from nervo.config.json and lints explicit paths", async () => {
    const root = project({
      "nervo.config.json": JSON.stringify({ include: ["web/**"], exclude: ["web/vendor/**"] }),
      "web/a.html": `<img src="x.png">`,
      "web/vendor/b.html": `<img src="x.png">`,
      "src/c.html": `<img src="x.png">`,
    });
    const json = JSON.parse((await lint(root, "--json")).out);
    expect(json.results.map((r: { file: string }) => r.file)).toEqual(["web/a.html"]);
    const explicit = JSON.parse((await lint(root, "--json", "src")).out);
    expect(explicit.results.map((r: { file: string }) => r.file)).toEqual(["src/c.html"]);
  });

  it("reports config problems and paths outside the project as errors", async () => {
    const bad = await lint(
      project({ "nervo.config.json": JSON.stringify({ rules: { "a11y-img-alt": "off" } }) }),
    );
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("floor rule");
    const outside = await lint(project({}), "../etc");
    expect(outside.code).toBe(2);
    expect(outside.err).toContain("outside the project");
  });

  it("lints design.tokens.json and uses tokens for token rules", async () => {
    const root = project({
      "design.tokens.json": JSON.stringify({
        color: { brand: { $type: "color", $value: "#123456" } },
      }),
      "src/a.css": ".a { color: #123456; }",
    });
    const json = JSON.parse((await lint(root, "--json")).out);
    const ids = json.results.flatMap((r: { findings: { ruleId: string }[] }) =>
      r.findings.map((f) => f.ruleId),
    );
    expect(ids).toEqual(expect.arrayContaining(["tokens-dtcg-valid", "color-tokens-not-hex"]));
  });

  it("writes lint signals only when the project has a .nervo folder", async () => {
    const root = project({ "src/a.html": `<img src="x.png">` });
    await lint(root);
    expect(readEventLog(join(root, ".nervo", "events.jsonl")).signals).toEqual([]);
    mkdirSync(join(root, ".nervo"));
    await lint(root);
    const nerves = readEventLog(join(root, ".nervo", "events.jsonl")).signals.map((s) => s.nerve);
    expect(nerves[0]).toBe("lint.request");
    expect(nerves).toContain("lint.finding");
    expect(nerves[nerves.length - 1]).toBe("lint.summary");
  });
});
