import { z } from "zod";

export const AREAS = [
  "a11y",
  "motion",
  "typography",
  "color",
  "tokens",
  "effects",
  "layout",
  "content",
  "states",
  "performance",
] as const;
export const SEVERITIES = ["floor", "reflex", "polish"] as const;
export const MODES = ["persuade", "operate", "read", "experience"] as const;
export const CHECK_KINDS = ["static", "render", "judge"] as const;

export const areaSchema = z.enum(AREAS);
export const severitySchema = z.enum(SEVERITIES);
export const modeSchema = z.enum(MODES);
export type Area = z.infer<typeof areaSchema>;
export type Severity = z.infer<typeof severitySchema>;
export type Mode = z.infer<typeof modeSchema>;

const kebabId = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/, {
  message: "must be kebab-case with at least two words",
});
const semver = z.string().regex(/^\d+\.\d+\.\d+$/, { message: "must be x.y.z" });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "must be YYYY-MM-DD" });
const sentence = z.string().trim().min(10);
const implName = z.string().regex(/^[a-z][a-z0-9-]*$/, { message: "must be lowercase-dashed" });

export const sourceSchema = z.object({
  title: z.string().min(3),
  url: z.url({ protocol: /^https$/ }),
  /** Date the URL was opened and found to support the rule. */
  checked: isoDate,
});

export const checkSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("static"),
    /** Name of the check implementation in src/reflex/checks/. */
    impl: implName,
    params: z.record(z.string(), z.unknown()).default({}),
    /** Items Claude still checks by eye when the static check can't decide. */
    judge: z.array(sentence).optional(),
  }),
  z.object({
    kind: z.literal("render"),
    impl: implName,
    params: z.record(z.string(), z.unknown()).default({}),
    /** Checklist items used until the render check ships. */
    judge: z.array(sentence).min(1),
  }),
  z.object({
    kind: z.literal("judge"),
    /** What Claude checks by eye, as yes/no questions or statements. */
    judge: z.array(sentence).min(1),
  }),
]);

export const ruleSchema = z
  .object({
    id: kebabId,
    title: z.string().min(5).max(80),
    area: areaSchema,
    severity: severitySchema,
    modes: z.union([z.tuple([z.literal("all")]), z.array(modeSchema).min(1)]),
    why: sentence,
    do: z.array(sentence).min(1),
    dont: z.array(sentence).min(1),
    check: checkSchema,
    /** Primary sources. Craft rules may have none and rely on `why`. */
    sources: z.array(sourceSchema).default([]),
    examples: z.object({ bad: z.string().min(1), good: z.string().min(1) }).optional(),
    since: semver,
    status: z.enum(["active", "experimental"]),
  })
  .superRefine((rule, ctx) => {
    if (rule.check.kind === "static" && !rule.examples) {
      ctx.addIssue({
        code: "custom",
        path: ["examples"],
        message: "static rules need good and bad fixtures",
      });
    }
    if (rule.severity === "floor" && rule.sources.length === 0 && !rule.id.startsWith("content-")) {
      ctx.addIssue({
        code: "custom",
        path: ["sources"],
        message: "floor rules need at least one primary source",
      });
    }
  });
export type Rule = z.infer<typeof ruleSchema>;
export type RuleCheck = Rule["check"];

/** Does a rule apply to a project or file mode? */
export function ruleAppliesTo(rule: Pick<Rule, "modes">, mode: Mode): boolean {
  return rule.modes[0] === "all" || (rule.modes as Mode[]).includes(mode);
}

export const patternSchema = z.object({
  id: kebabId,
  title: z.string().min(5).max(80),
  modes: z.union([z.tuple([z.literal("all")]), z.array(modeSchema).min(1)]),
  problem: sentence,
  solution: sentence,
  structure: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).min(1),
  /** DTCG references the pattern relies on, e.g. {"space.section": "{space.12}"}. */
  tokens: z.record(z.string(), z.string()).default({}),
  /** Rule ids this pattern helps satisfy. Checked against the catalog. */
  rules: z.array(kebabId).default([]),
  avoid: z.array(sentence).default([]),
  inspired_by: z
    .array(z.object({ url: z.url({ protocol: /^https$/ }), checked: isoDate, note: z.string() }))
    .default([]),
  status: z.enum(["draft", "core"]),
});
export type Pattern = z.infer<typeof patternSchema>;

export const retiredSchema = z.array(
  z.object({ id: kebabId, retired: semver, reason: sentence, replacedBy: kebabId.optional() }),
);
export type RetiredEntry = z.infer<typeof retiredSchema>[number];

/** Per-rule override in nervo.config.json. Floor rules can't be overridden (checked against the catalog). */
export const ruleOverrideSchema = z.enum(["off", "polish", "reflex"]);

export const configSchema = z
  .object({
    $schema: z.string().optional(),
    mode: modeSchema.default("persuade"),
    include: z
      .array(z.string().min(1))
      .default(["src/**", "app/**", "pages/**", "components/**", "*.html"]),
    exclude: z.array(z.string().min(1)).default([]),
    rules: z.record(kebabId, ruleOverrideSchema).default({}),
  })
  .strict();
export type NervoConfig = z.infer<typeof configSchema>;

/**
 * Checks config overrides against the catalog. Returns problems as messages:
 * unknown rule ids, and any attempt to weaken a floor rule.
 */
export function configProblems(
  config: NervoConfig,
  rules: Pick<Rule, "id" | "severity">[],
): string[] {
  const byId = new Map(rules.map((r) => [r.id, r]));
  const problems: string[] = [];
  for (const [id, override] of Object.entries(config.rules)) {
    const rule = byId.get(id);
    if (!rule) problems.push(`Unknown rule "${id}" in nervo.config.json rules.`);
    else if (rule.severity === "floor") {
      problems.push(
        `"${id}" is a floor rule and can't be set to "${override}". Floor rules can't be turned off or weakened.`,
      );
    }
  }
  return problems;
}
