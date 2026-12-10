import { z } from "zod";
import type { Catalog } from "./catalog.js";
import {
  AREAS,
  type Area,
  configSchema,
  type Pattern,
  patternSchema,
  type Rule,
  ruleSchema,
} from "./schema.js";

/** Banner at the top of every generated file. */
export const GENERATED_BANNER =
  "<!-- Generated from catalog/ by `npm run gen`. Don't edit by hand: change the YAML and regenerate. -->";

const SEVERITY_LABEL: Record<Rule["severity"], string> = {
  floor: "floor (never break)",
  reflex: "reflex (overrule only with a written reason)",
  polish: "polish (advisory)",
};

const AREA_TITLE: Record<Area, string> = {
  a11y: "Accessibility",
  motion: "Motion",
  typography: "Typography",
  color: "Colour",
  tokens: "Design tokens",
  effects: "Effects",
  layout: "Layout",
  content: "Content",
  states: "States",
  performance: "Performance",
};

const SEVERITY_ORDER = { floor: 0, reflex: 1, polish: 2 } as const;

function modes(m: Rule["modes"] | Pattern["modes"]): string {
  return m.join(", ");
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function judgeItems(rule: Rule): string[] {
  return "judge" in rule.check && rule.check.judge ? rule.check.judge : [];
}

function checkLabel(rule: Rule): string {
  const c = rule.check;
  if (c.kind === "judge") return "judge (checked by review, no code)";
  if (c.kind === "render") return `render \`${c.impl}\` (planned; judged by review until then)`;
  return `static \`${c.impl}\``;
}

function byAreaThenSeverity(a: Rule, b: Rule): number {
  return (
    AREAS.indexOf(a.area) - AREAS.indexOf(b.area) ||
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    a.id.localeCompare(b.id)
  );
}

/** docs/rules/<id>.md: the full human-readable page for one rule. */
export function ruleDoc(rule: Rule): string {
  const lines = [
    GENERATED_BANNER,
    "",
    `# ${rule.title}`,
    "",
    `\`${rule.id}\` · **${SEVERITY_LABEL[rule.severity]}** · area: ${AREA_TITLE[rule.area]} · modes: ${modes(rule.modes)} · check: ${checkLabel(rule)}`,
    "",
    oneLine(rule.why),
    "",
    "## Do",
    "",
    ...rule.do.map((d) => `- ${d}`),
    "",
    "## Don't",
    "",
    ...rule.dont.map((d) => `- ${d}`),
  ];
  const judge = judgeItems(rule);
  if (judge.length > 0)
    lines.push("", "## Review checklist", "", ...judge.map((j) => `- [ ] ${j}`));
  if (rule.sources.length > 0) {
    lines.push(
      "",
      "## Sources",
      "",
      ...rule.sources.map((s) => `- [${s.title}](${s.url}) (checked ${s.checked})`),
    );
  }
  if (rule.severity === "reflex") {
    lines.push(
      "",
      "## Overruling",
      "",
      "This is a reflex: you may overrule it where it doesn't fit, with a reason of at least 20 characters in a comment on or above the line:",
      "",
      "```css",
      `/* nervo-waive ${rule.id}: <why this page needs an exception> */`,
      "```",
    );
  } else if (rule.severity === "floor") {
    lines.push("", "This is a floor rule. It can't be waived or turned off.");
  }
  lines.push("", `Since ${rule.since}.`, "");
  return lines.join("\n");
}

/** docs/rules/README.md: index of every rule. */
export function rulesIndex(rules: Rule[]): string {
  const sorted = [...rules].sort(byAreaThenSeverity);
  const counts = { floor: 0, reflex: 0, polish: 0 };
  for (const r of rules) counts[r.severity]++;
  const lines = [
    GENERATED_BANNER,
    "",
    "# Rules",
    "",
    `${rules.length} rules: ${counts.floor} floor, ${counts.reflex} reflex, ${counts.polish} polish.`,
    "",
    "- **floor**: never break. A floor finding means the work isn't done.",
    "- **reflex**: a default a good designer follows. Overrule it only with a written reason (`nervo-waive`).",
    "- **polish**: advisory.",
  ];
  for (const area of AREAS) {
    const inArea = sorted.filter((r) => r.area === area);
    if (inArea.length === 0) continue;
    lines.push(
      "",
      `## ${AREA_TITLE[area]}`,
      "",
      "| Rule | Severity | Modes | Check |",
      "|---|---|---|---|",
    );
    for (const r of inArea) {
      lines.push(
        `| [${r.title}](${r.id}.md) \`${r.id}\` | ${r.severity} | ${modes(r.modes)} | ${r.check.kind} |`,
      );
    }
  }
  lines.push("");
  return lines.join("\n");
}

/** skills/nervo-design/references/<area>.md: compact rules for Claude, one file per area. */
export function skillReference(area: Area, rules: Rule[]): string {
  const inArea = rules.filter((r) => r.area === area).sort(byAreaThenSeverity);
  const lines = [GENERATED_BANNER, "", `# ${AREA_TITLE[area]} rules`, ""];
  for (const r of inArea) {
    lines.push(
      `## ${r.id} · ${r.severity}${r.modes[0] === "all" ? "" : ` · ${modes(r.modes)}`}`,
      "",
    );
    lines.push(`**${r.title}.** ${oneLine(r.why)}`, "");
    lines.push(...r.do.map((d) => `- Do: ${d}`), ...r.dont.map((d) => `- Don't: ${d}`));
    const judge = judgeItems(r);
    if (judge.length > 0) lines.push(...judge.map((j) => `- Check: ${j}`));
    lines.push("");
  }
  return lines.join("\n");
}

/** skills/nervo-design/references/patterns.md: all patterns, compact. */
export function patternsReference(patterns: Pattern[]): string {
  const lines = [GENERATED_BANNER, "", "# Patterns", ""];
  for (const p of [...patterns].sort((a, b) => a.id.localeCompare(b.id))) {
    lines.push(`## ${p.id} · ${modes(p.modes)}`, "");
    lines.push(`**${p.title}.** ${oneLine(p.problem)}`, "", oneLine(p.solution), "");
    lines.push(`- Structure: ${p.structure.join(" → ")}`);
    if (p.rules.length > 0) lines.push(`- Rules: ${p.rules.join(", ")}`);
    lines.push(...p.avoid.map((a) => `- Avoid: ${a}`), "");
  }
  return lines.join("\n");
}

/** skills/nervo-design/references/checklist.md: what to check by eye before calling work done. */
export function reviewChecklist(rules: Rule[]): string {
  const lines = [
    GENERATED_BANNER,
    "",
    "# Review checklist",
    "",
    "Run `nervo lint` first: it checks the static rules. Then go through these items, which code can't fully check. Floor items must all pass.",
  ];
  for (const sev of ["floor", "reflex", "polish"] as const) {
    const items = rules
      .filter((r) => r.severity === sev && judgeItems(r).length > 0)
      .sort(byAreaThenSeverity)
      .flatMap((r) => judgeItems(r).map((j) => `- [ ] ${j} (\`${r.id}\`)`));
    if (items.length === 0) continue;
    lines.push("", `## ${sev}`, "", ...items);
  }
  lines.push("");
  return lines.join("\n");
}

/** JSON Schemas for editors, generated from the Zod schemas. */
export function jsonSchemas(): Record<string, unknown> {
  const opts = { target: "draft-2020-12", unrepresentable: "any" } as const;
  return {
    "rule.schema.json": z.toJSONSchema(ruleSchema, opts),
    "pattern.schema.json": z.toJSONSchema(patternSchema, opts),
    "config.schema.json": z.toJSONSchema(configSchema, { ...opts, io: "input" }),
  };
}

/** Every generated file, keyed by repo-relative path. */
export function generateAll(catalog: Catalog): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of catalog.rules) out.set(`docs/rules/${r.id}.md`, ruleDoc(r));
  out.set("docs/rules/README.md", rulesIndex(catalog.rules));
  for (const area of AREAS) {
    if (catalog.rules.some((r) => r.area === area)) {
      out.set(`skills/nervo-design/references/${area}.md`, skillReference(area, catalog.rules));
    }
  }
  out.set("skills/nervo-design/references/patterns.md", patternsReference(catalog.patterns));
  out.set("skills/nervo-design/references/checklist.md", reviewChecklist(catalog.rules));
  for (const [name, schema] of Object.entries(jsonSchemas())) {
    out.set(`schemas/${name}`, `${JSON.stringify(schema, null, 2)}\n`);
  }
  return out;
}

const BLOCK = /<!-- nervo:generated:start ([a-z-]+) -->\n[\s\S]*?<!-- nervo:generated:end -->/g;

/**
 * Rewrites only the text between `<!-- nervo:generated:start <name> -->` and
 * `<!-- nervo:generated:end -->` markers in a hand-written file. Throws if a
 * marker names a block we don't generate, so typos can't go unnoticed.
 */
export function fillGeneratedBlocks(text: string, blocks: Record<string, string>): string {
  return text.replace(BLOCK, (_match, name: string) => {
    const body = blocks[name];
    if (body === undefined) throw new Error(`Unknown generated block "${name}"`);
    return `<!-- nervo:generated:start ${name} -->\n${body}\n<!-- nervo:generated:end -->`;
  });
}

/** The generated parts of skills/nervo-design/SKILL.md. */
export function skillBlocks(catalog: Catalog): Record<string, string> {
  const list = (sev: Rule["severity"]) =>
    catalog.rules
      .filter((r) => r.severity === sev)
      .sort(byAreaThenSeverity)
      .map((r) => `- ${r.title} (\`${r.id}\`)`)
      .join("\n");
  const refs = AREAS.filter((a) => catalog.rules.some((r) => r.area === a)).map((a) => {
    const n = catalog.rules.filter((r) => r.area === a).length;
    return `- \`references/${a}.md\`: ${AREA_TITLE[a].toLowerCase()} (${n} rule${n === 1 ? "" : "s"})`;
  });
  refs.push(
    `- \`references/patterns.md\`: ${catalog.patterns.length} page and component patterns`,
    "- `references/checklist.md`: the review checklist",
  );
  return { floor: list("floor"), reflex: list("reflex"), references: refs.join("\n") };
}

/** Hand-written files with generated blocks, keyed by repo-relative path. */
export const FILES_WITH_BLOCKS = ["skills/nervo-design/SKILL.md"] as const;

/** Rough token estimate used for context budgets (characters / 4). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
