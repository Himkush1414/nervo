import { describe, expect, it } from "vitest";
import { scrub } from "./scrub.js";

// Planted, made-up secrets: the right shape, never real keys. Built from
// pieces so the repo's own pre-commit secret check doesn't flag this file.
const PEM = (edge: string, kind = "") => `-----${edge} ${kind}PRIVATE KEY-----`;
const fake = (prefix: string, n: number) => prefix + "a1B2c3D4e5".repeat(10).slice(0, n);

describe("secret scrubber", () => {
  it.each([
    ["anthropic-key", fake("sk-ant-api03-", 60)],
    ["openai-style-key", fake("sk-proj-", 40)],
    ["github-token", fake("ghp_", 36)],
    ["github-token", fake("github_pat_", 60)],
    ["google-api-key", fake("AIza", 35)],
    ["slack-token", fake("xoxb-", 30)],
    ["supabase-key", fake("sb_secret_", 30)],
    ["vercel-token", fake("vcp_", 30)],
    ["aws-access-key", "AKIAABCDEFGHIJKLMNOP"],
    ["groq-key", fake("gsk_", 40)],
    ["huggingface-token", fake("hf_", 34)],
    ["jwt", `eyJ${fake("", 20)}.eyJ${fake("", 30)}.${fake("", 40)}`],
  ])("removes a %s", (kind, secret) => {
    const r = scrub(`use ${secret} please`);
    expect(r.text).toBe(`use [REDACTED:${kind}] please`);
    expect(r.text).not.toContain(secret);
    expect(r.kinds).toEqual([kind]);
  });

  it("removes PEM private keys, even cut off", () => {
    const pem = `${PEM("BEGIN", "RSA ")}\nMIIEow\nabc\n${PEM("END", "RSA ")}`;
    expect(scrub(`a\n${pem}\nb`).text).toBe("a\n[REDACTED:private-key]\nb");
    expect(scrub(`x ${PEM("BEGIN")}\nMIIE half`).text).toBe("x [REDACTED:private-key]");
  });

  it("keeps the name of a secret-looking assignment and drops its value", () => {
    const env = [
      "GITHUB_TOKEN=abc123def456",
      'export SUPABASE_SERVICE_ROLE_KEY="xyzxyzxyz"',
      "db_password: hunter2hunter2",
      "PORT=4747",
      "TOKEN_COUNT=",
    ].join("\n");
    expect(scrub(env).text).toBe(
      [
        "GITHUB_TOKEN=[REDACTED:env-assignment]",
        "export SUPABASE_SERVICE_ROLE_KEY=[REDACTED:env-assignment]",
        "db_password: [REDACTED:env-assignment]",
        "PORT=4747",
        "TOKEN_COUNT=",
      ].join("\n"),
    );
  });

  it("removes KEY=value inside a sentence, but not prose with a colon", () => {
    expect(scrub("deploy with GITHUB_TOKEN=abc123def456ghi now").text).toBe(
      "deploy with GITHUB_TOKEN=[REDACTED:env-assignment] now",
    );
    expect(scrub("run (api_key=zzzzzzzz) then").text).toBe(
      "run (api_key=[REDACTED:env-assignment]) then",
    );
    expect(scrub('curl -H "x" MY_SECRET="s3cr3t-value"').text).toBe(
      'curl -H "x" MY_SECRET=[REDACTED:env-assignment]',
    );
    const prose = "My monkey: Georgina123 likes the token= field and KEY=short.";
    expect(scrub(prose).text).toBe(prose);
  });

  it("removes known values first, longest first, and ignores very short ones", () => {
    const r = scrub("key one-two-three-four and one-two-three and abc", [
      "one-two-three",
      "one-two-three-four",
      "abc",
    ]);
    expect(r.text).toBe("key [REDACTED:known-secret] and [REDACTED:known-secret] and abc");
    expect(r.redactions).toBe(2);
  });

  it("leaves ordinary text alone", () => {
    const text =
      "Make the hero 48px, use sk-tight spacing, see https://example.com/a?token=short and ask Sam.";
    expect(scrub(text)).toEqual({ text, redactions: 0, kinds: [] });
  });

  it("is idempotent", () => {
    const once = scrub(`GITHUB_TOKEN=${fake("ghp_", 36)}\n${fake("sk-ant-", 40)}`).text;
    expect(scrub(once).text).toBe(once);
  });
});
