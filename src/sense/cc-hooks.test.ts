import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bufferIo } from "../cli/io.js";
import { main } from "../cli/main.js";
import { readEventLog } from "../core/eventlog.js";

let data: string;
beforeEach(() => {
  data = mkdtempSync(join(tmpdir(), "nervo-data-"));
  vi.stubEnv("CLAUDE_PLUGIN_DATA", data);
});
afterEach(() => vi.unstubAllEnvs());

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "nervo-hook-"));
  writeFileSync(join(root, "package.json"), "{}");
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}

async function hook(event: string, input: unknown, cwd = process.cwd()) {
  const io = bufferIo(cwd, typeof input === "string" ? input : JSON.stringify(input));
  const code = await main(["hook", event], io);
  return { code, out: io.stdout.join("\n"), err: io.stderr.join("\n") };
}

const write = (root: string, rel: string, session = "s1") => ({
  session_id: session,
  cwd: root,
  hook_event_name: "PostToolUse",
  tool_name: "Write",
  tool_input: { file_path: join(root, rel) },
});

describe("nervo hook post-tool-use", () => {
  it("blocks with the findings when a written UI file breaks floor or reflex rules", async () => {
    const root = project({ "src/a.html": `<img src="x.png">` });
    const r = await hook("post-tool-use", write(root, "src/a.html"));
    expect(r.code).toBe(0);
    const out = JSON.parse(r.out);
    expect(out.decision).toBe("block");
    expect(out.reason).toContain("src/a.html:1:1 floor a11y-img-alt");
    expect(out.reason).toContain("perf-img-dimensions");
  });

  it("prints nothing for a clean file, a non-UI file or a file outside the project", async () => {
    const root = project({
      "src/ok.html": `<img src="x.png" alt="Logo" width="1" height="1">`,
      "src/x.ts": "export const a = 1;",
    });
    expect((await hook("post-tool-use", write(root, "src/ok.html"))).out).toBe("");
    expect((await hook("post-tool-use", write(root, "src/x.ts"))).out).toBe("");
    const other = project({ "a.html": `<img src="x.png">` });
    const outside = { ...write(root, "a.html"), tool_input: { file_path: join(other, "a.html") } };
    expect((await hook("post-tool-use", outside)).out).toBe("");
  });

  it("gives polish-only findings as context, not a block", async () => {
    const css =
      ".a { transition: opacity 2000ms; }\n@media (prefers-reduced-motion: reduce) { .a { transition: none; } }";
    const root = project({ "src/a.css": css });
    const out = JSON.parse((await hook("post-tool-use", write(root, "src/a.css"))).out);
    expect(out.decision).toBeUndefined();
    expect(out.hookSpecificOutput.hookEventName).toBe("PostToolUse");
    expect(out.hookSpecificOutput.additionalContext).toContain("motion-duration-range");
  });

  it("fails open on bad input and invalid config, always exit 0", async () => {
    const bad = await hook("post-tool-use", "{not json");
    expect(bad.code).toBe(0);
    expect(bad.out).toBe("");
    expect(bad.err).toContain("nervo hook post-tool-use");
    const root = project({ "nervo.config.json": "{", "src/a.html": `<img src="x.png">` });
    const r = await hook("post-tool-use", write(root, "src/a.html"));
    expect(r.code).toBe(0);
    expect(r.out).toBe("");
  });

  it("rejects unknown events with a usage error", async () => {
    expect((await hook("nope", {})).code).toBe(2);
  });
});

describe("nervo hook stop", () => {
  it("blocks once when files written this session still have floor findings", async () => {
    const root = project({ "src/a.html": `<img src="x.png">` });
    await hook("post-tool-use", write(root, "src/a.html", "sess-a"));
    const first = JSON.parse(
      (await hook("stop", { session_id: "sess-a", stop_hook_active: false })).out,
    );
    expect(first.decision).toBe("block");
    expect(first.reason).toContain("a11y-img-alt");
    expect(first.reason).not.toContain("perf-img-dimensions"); // reflex doesn't gate stopping
    const second = JSON.parse(
      (await hook("stop", { session_id: "sess-a", stop_hook_active: true })).out,
    );
    expect(second.decision).toBeUndefined();
    expect(second.systemMessage).toContain("1 floor issue");
  });

  it("lets Claude stop once the floor issues are fixed, or when nothing was written", async () => {
    const root = project({ "src/a.html": `<img src="x.png">` });
    await hook("post-tool-use", write(root, "src/a.html", "sess-b"));
    writeFileSync(join(root, "src/a.html"), `<img src="x.png" alt="">`);
    expect((await hook("stop", { session_id: "sess-b" })).out).toBe("");
    expect((await hook("stop", { session_id: "never-wrote" })).out).toBe("");
    expect((await hook("stop", {})).out).toBe("");
  });

  it("keeps sessions apart", async () => {
    const root = project({ "src/a.html": `<img src="x.png">` });
    await hook("post-tool-use", write(root, "src/a.html", "one"));
    expect((await hook("stop", { session_id: "two" })).out).toBe("");
  });
});

describe("nervo hook session-start", () => {
  it("prints one short line of context", async () => {
    const root = project({});
    const r = await hook("session-start", { session_id: "s", cwd: root, source: "startup" });
    expect(r.out).toMatch(
      /^Nervo is active \(mode persuade, \d+ design rules, \d+ of them floor\)/,
    );
    expect(r.out.length).toBeLessThan(400); // about 60 tokens; budget is 100
  });

  it("reports a broken config instead of failing", async () => {
    const root = project({ "nervo.config.json": JSON.stringify({ mode: "nope" }) });
    const r = await hook("session-start", { cwd: root });
    expect(r.code).toBe(0);
    expect(r.out).toContain("nervo.config.json has problems");
  });
});

describe("hook signals", () => {
  it("writes cc.* and lint signals when the project has .nervo/", async () => {
    const root = project({ "src/a.html": `<img src="x.png">` });
    mkdirSync(join(root, ".nervo"));
    await hook("session-start", { session_id: "z", cwd: root });
    await hook("post-tool-use", write(root, "src/a.html", "z"));
    await hook("stop", { session_id: "z" });
    const nerves = readEventLog(join(root, ".nervo", "events.jsonl")).signals.map((s) => s.nerve);
    expect(nerves).toEqual(
      expect.arrayContaining([
        "cc.session.start",
        "cc.file.written",
        "lint.request",
        "lint.finding",
        "cc.stop",
      ]),
    );
  });
});
