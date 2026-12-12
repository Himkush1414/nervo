/**
 * Removes secrets from text before it reaches a model, a chat store or a log
 * line (round 3 security plan S2). Two layers: exact values the caller knows
 * (for example keys loaded later from the owner's env file), then patterns for
 * common credential shapes. What it can't recognise it can't remove, so this
 * is a safety net, not permission to paste secrets.
 */

export interface ScrubResult {
  text: string;
  /** How many things were replaced. */
  redactions: number;
  /** Which kinds were found (never the values). */
  kinds: string[];
}

const PATTERNS: Array<[kind: string, re: RegExp]> = [
  [
    "private-key",
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  ],
  ["jwt", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g],
  ["anthropic-key", /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
  ["openai-style-key", /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}/g],
  ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/g],
  ["google-api-key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["slack-token", /\bxox[abposr]-[A-Za-z0-9-]{10,}/g],
  ["supabase-key", /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{20,}/g],
  ["vercel-token", /\bvcp_[A-Za-z0-9]{20,}/g],
  ["aws-access-key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["groq-key", /\bgsk_[A-Za-z0-9]{20,}/g],
  ["huggingface-token", /\bhf_[A-Za-z0-9]{30,}/g],
  // KEY=value or KEY: value at the start of a line (env files, YAML)...
  [
    "env-assignment",
    /^([ \t]*(?:export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIALS?)[A-Za-z0-9_]*[ \t]*[=:][ \t]*)(?!\[REDACTED)(["']?)[^\s"'#]{6,}\2/gim,
  ],
  // ...and KEY=value inside a sentence ("deploy with API_KEY=abc123"). Only
  // "=" here: "monkey: Georgina" in prose is not a secret.
  [
    "env-assignment",
    /((?:^|[\s(;,'"`])[A-Za-z_][A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIALS?)[A-Za-z0-9_]*=)(?!\[REDACTED)(["']?)[^\s"'#;,)`]{6,}\2/gi,
  ],
];

/** Shortest known value worth matching; shorter ones would hit ordinary words. */
const MIN_KNOWN = 8;

export function scrub(input: string, known: Iterable<string> = []): ScrubResult {
  let text = input;
  let redactions = 0;
  const kinds = new Set<string>();
  const values = [...new Set(known)].filter((v) => v.length >= MIN_KNOWN);
  values.sort((a, b) => b.length - a.length);
  for (const v of values) {
    const parts = text.split(v);
    if (parts.length > 1) {
      redactions += parts.length - 1;
      kinds.add("known-secret");
      text = parts.join("[REDACTED:known-secret]");
    }
  }
  for (const [kind, re] of PATTERNS) {
    text = text.replace(re, (...m: string[]) => {
      redactions += 1;
      kinds.add(kind);
      return kind === "env-assignment" ? `${m[1]}[REDACTED:${kind}]` : `[REDACTED:${kind}]`;
    });
  }
  return { text, redactions, kinds: [...kinds] };
}
