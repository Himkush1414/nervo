import { z } from "zod";
/** afferent = into the system (senses), efferent = out to actions, internal = bookkeeping. */
export type NerveDirection = "afferent" | "efferent" | "internal";
export interface NerveDefinition<S extends z.ZodType = z.ZodType> {
    name: string;
    direction: NerveDirection;
    description: string;
    schema: S;
}
/** Payload schemas of the nerves that ship with v1. */
export declare const coreNerves: {
    "organ.lifecycle": {
        direction: "internal";
        description: string;
        schema: z.ZodObject<{
            organ: z.ZodString;
            phase: z.ZodEnum<{
                crash: "crash";
                quarantined: "quarantined";
                ready: "ready";
                start: "start";
                stop: "stop";
            }>;
            pid: z.ZodOptional<z.ZodNumber>;
            reason: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
    };
    "health.beat": {
        direction: "internal";
        description: string;
        schema: z.ZodObject<{
            organ: z.ZodString;
            status: z.ZodEnum<{
                degraded: "degraded";
                failed: "failed";
                ok: "ok";
            }>;
            metrics: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNumber>>;
            note: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
    };
    "health.state": {
        direction: "internal";
        description: string;
        schema: z.ZodObject<{
            organ: z.ZodString;
            color: z.ZodEnum<{
                amber: "amber";
                blue: "blue";
                gray: "gray";
                green: "green";
                red: "red";
            }>;
            since: z.ZodISODateTime;
            reason: z.ZodString;
        }, z.core.$strip>;
    };
    "pain.error": {
        direction: "afferent";
        description: string;
        schema: z.ZodObject<{
            organ: z.ZodString;
            code: z.ZodString;
            message: z.ZodString;
            recoverable: z.ZodBoolean;
            ruleId: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
    };
    "cc.session.start": {
        direction: "afferent";
        description: string;
        schema: z.ZodObject<{
            sessionId: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
    };
    "cc.file.written": {
        direction: "afferent";
        description: string;
        schema: z.ZodObject<{
            path: z.ZodString;
            tool: z.ZodString;
            sessionId: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
    };
    "cc.stop": {
        direction: "afferent";
        description: string;
        schema: z.ZodObject<{
            sessionId: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>;
    };
    "lint.request": {
        direction: "afferent";
        description: string;
        schema: z.ZodObject<{
            files: z.ZodArray<z.ZodString>;
            mode: z.ZodOptional<z.ZodEnum<{
                experience: "experience";
                operate: "operate";
                persuade: "persuade";
                read: "read";
            }>>;
            trigger: z.ZodEnum<{
                cli: "cli";
                hook: "hook";
                mcp: "mcp";
                watch: "watch";
            }>;
        }, z.core.$strip>;
    };
    "lint.finding": {
        direction: "efferent";
        description: string;
        schema: z.ZodObject<{
            ruleId: z.ZodString;
            severity: z.ZodEnum<{
                floor: "floor";
                polish: "polish";
                reflex: "reflex";
            }>;
            file: z.ZodString;
            line: z.ZodOptional<z.ZodNumber>;
            col: z.ZodOptional<z.ZodNumber>;
            message: z.ZodString;
            fixHint: z.ZodOptional<z.ZodString>;
            waived: z.ZodOptional<z.ZodObject<{
                reason: z.ZodString;
            }, z.core.$strip>>;
        }, z.core.$strip>;
    };
    "lint.summary": {
        direction: "efferent";
        description: string;
        schema: z.ZodObject<{
            files: z.ZodNumber;
            counts: z.ZodObject<{
                floor: z.ZodNumber;
                reflex: z.ZodNumber;
                polish: z.ZodNumber;
                waived: z.ZodNumber;
            }, z.core.$strip>;
            durationMs: z.ZodNumber;
            floorClean: z.ZodBoolean;
        }, z.core.$strip>;
    };
    "floor.report": {
        direction: "efferent";
        description: string;
        schema: z.ZodObject<{
            unresolved: z.ZodNumber;
            ruleIds: z.ZodArray<z.ZodString>;
        }, z.core.$strip>;
    };
    "scaffold.done": {
        direction: "efferent";
        description: string;
        schema: z.ZodObject<{
            template: z.ZodString;
            files: z.ZodArray<z.ZodString>;
            durationMs: z.ZodNumber;
        }, z.core.$strip>;
    };
    "init.done": {
        direction: "efferent";
        description: string;
        schema: z.ZodObject<{
            created: z.ZodArray<z.ZodString>;
            skipped: z.ZodArray<z.ZodString>;
        }, z.core.$strip>;
    };
    "mcp.call": {
        direction: "afferent";
        description: string;
        schema: z.ZodObject<{
            tool: z.ZodString;
            durationMs: z.ZodNumber;
            ok: z.ZodBoolean;
        }, z.core.$strip>;
    };
    "immune.verdict": {
        direction: "internal";
        description: string;
        schema: z.ZodObject<{
            organ: z.ZodString;
            verdict: z.ZodEnum<{
                allow: "allow";
                quarantine: "quarantine";
                reject: "reject";
                warn: "warn";
            }>;
            reasons: z.ZodArray<z.ZodString>;
        }, z.core.$strip>;
    };
};
export type CoreNerveName = keyof typeof coreNerves;
export type NervePayload<N extends CoreNerveName> = z.infer<(typeof coreNerves)[N]["schema"]>;
/** Holds every known nerve. Organs may register extra nerves at startup. */
export declare class NerveRegistry {
    #private;
    constructor(withCore?: boolean);
    register(def: NerveDefinition): void;
    get(name: string): NerveDefinition;
    has(name: string): boolean;
    list(): NerveDefinition[];
    /** Validates a payload against its nerve's schema and returns the parsed value. */
    validate(name: string, payload: unknown): unknown;
}
