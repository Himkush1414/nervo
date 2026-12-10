import { z } from "zod";
export declare const AREAS: readonly ["a11y", "motion", "typography", "color", "tokens", "effects", "layout", "content", "states", "performance"];
export declare const SEVERITIES: readonly ["floor", "reflex", "polish"];
export declare const MODES: readonly ["persuade", "operate", "read", "experience"];
export declare const CHECK_KINDS: readonly ["static", "render", "judge"];
export declare const areaSchema: z.ZodEnum<{
    a11y: "a11y";
    color: "color";
    content: "content";
    effects: "effects";
    layout: "layout";
    motion: "motion";
    performance: "performance";
    states: "states";
    tokens: "tokens";
    typography: "typography";
}>;
export declare const severitySchema: z.ZodEnum<{
    floor: "floor";
    polish: "polish";
    reflex: "reflex";
}>;
export declare const modeSchema: z.ZodEnum<{
    experience: "experience";
    operate: "operate";
    persuade: "persuade";
    read: "read";
}>;
export type Area = z.infer<typeof areaSchema>;
export type Severity = z.infer<typeof severitySchema>;
export type Mode = z.infer<typeof modeSchema>;
export declare const sourceSchema: z.ZodObject<{
    title: z.ZodString;
    url: z.ZodURL;
    checked: z.ZodString;
}, z.core.$strip>;
export declare const checkSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"static">;
    impl: z.ZodString;
    params: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    judge: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>, z.ZodObject<{
    kind: z.ZodLiteral<"render">;
    impl: z.ZodString;
    params: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    judge: z.ZodArray<z.ZodString>;
}, z.core.$strip>, z.ZodObject<{
    kind: z.ZodLiteral<"judge">;
    judge: z.ZodArray<z.ZodString>;
}, z.core.$strip>], "kind">;
export declare const ruleSchema: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodString;
    area: z.ZodEnum<{
        a11y: "a11y";
        color: "color";
        content: "content";
        effects: "effects";
        layout: "layout";
        motion: "motion";
        performance: "performance";
        states: "states";
        tokens: "tokens";
        typography: "typography";
    }>;
    severity: z.ZodEnum<{
        floor: "floor";
        polish: "polish";
        reflex: "reflex";
    }>;
    modes: z.ZodUnion<readonly [z.ZodTuple<[z.ZodLiteral<"all">], null>, z.ZodArray<z.ZodEnum<{
        experience: "experience";
        operate: "operate";
        persuade: "persuade";
        read: "read";
    }>>]>;
    why: z.ZodString;
    do: z.ZodArray<z.ZodString>;
    dont: z.ZodArray<z.ZodString>;
    check: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"static">;
        impl: z.ZodString;
        params: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        judge: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>, z.ZodObject<{
        kind: z.ZodLiteral<"render">;
        impl: z.ZodString;
        params: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        judge: z.ZodArray<z.ZodString>;
    }, z.core.$strip>, z.ZodObject<{
        kind: z.ZodLiteral<"judge">;
        judge: z.ZodArray<z.ZodString>;
    }, z.core.$strip>], "kind">;
    sources: z.ZodDefault<z.ZodArray<z.ZodObject<{
        title: z.ZodString;
        url: z.ZodURL;
        checked: z.ZodString;
    }, z.core.$strip>>>;
    examples: z.ZodOptional<z.ZodObject<{
        bad: z.ZodString;
        good: z.ZodString;
    }, z.core.$strip>>;
    since: z.ZodString;
    status: z.ZodEnum<{
        active: "active";
        experimental: "experimental";
    }>;
}, z.core.$strip>;
export type Rule = z.infer<typeof ruleSchema>;
export type RuleCheck = Rule["check"];
/** Does a rule apply to a project or file mode? */
export declare function ruleAppliesTo(rule: Pick<Rule, "modes">, mode: Mode): boolean;
export declare const patternSchema: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodString;
    modes: z.ZodUnion<readonly [z.ZodTuple<[z.ZodLiteral<"all">], null>, z.ZodArray<z.ZodEnum<{
        experience: "experience";
        operate: "operate";
        persuade: "persuade";
        read: "read";
    }>>]>;
    problem: z.ZodString;
    solution: z.ZodString;
    structure: z.ZodArray<z.ZodString>;
    tokens: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
    rules: z.ZodDefault<z.ZodArray<z.ZodString>>;
    avoid: z.ZodDefault<z.ZodArray<z.ZodString>>;
    inspired_by: z.ZodDefault<z.ZodArray<z.ZodObject<{
        url: z.ZodURL;
        checked: z.ZodString;
        note: z.ZodString;
    }, z.core.$strip>>>;
    status: z.ZodEnum<{
        core: "core";
        draft: "draft";
    }>;
}, z.core.$strip>;
export type Pattern = z.infer<typeof patternSchema>;
export declare const retiredSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    retired: z.ZodString;
    reason: z.ZodString;
    replacedBy: z.ZodOptional<z.ZodString>;
}, z.core.$strip>>;
export type RetiredEntry = z.infer<typeof retiredSchema>[number];
/** Per-rule override in nervo.config.json. Floor rules can't be overridden (checked against the catalog). */
export declare const ruleOverrideSchema: z.ZodEnum<{
    off: "off";
    polish: "polish";
    reflex: "reflex";
}>;
export declare const configSchema: z.ZodObject<{
    $schema: z.ZodOptional<z.ZodString>;
    mode: z.ZodDefault<z.ZodEnum<{
        experience: "experience";
        operate: "operate";
        persuade: "persuade";
        read: "read";
    }>>;
    include: z.ZodDefault<z.ZodArray<z.ZodString>>;
    exclude: z.ZodDefault<z.ZodArray<z.ZodString>>;
    rules: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodEnum<{
        off: "off";
        polish: "polish";
        reflex: "reflex";
    }>>>;
}, z.core.$strict>;
export type NervoConfig = z.infer<typeof configSchema>;
/**
 * Checks config overrides against the catalog. Returns problems as messages:
 * unknown rule ids, and any attempt to weaken a floor rule.
 */
export declare function configProblems(config: NervoConfig, rules: Pick<Rule, "id" | "severity">[]): string[];
