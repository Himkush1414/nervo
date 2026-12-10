import { z } from "zod";
/** Largest serialized signal we accept. Bigger data goes to a blob file. */
export declare const MAX_SIGNAL_BYTES: number;
/** A nerve name: lowercase dot-separated words, e.g. "lint.finding". */
export declare const nerveName: z.ZodString;
/** An organ id: lowercase dot/dash-separated words, e.g. "reflex.linter". */
export declare const organId: z.ZodString;
/** The envelope every signal on every nerve shares. */
export declare const signalSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    id: z.ZodString;
    ts: z.ZodISODateTime;
    nerve: z.ZodString;
    source: z.ZodString;
    traceId: z.ZodString;
    parentId: z.ZodOptional<z.ZodString>;
    payload: z.ZodUnknown;
}, z.core.$strip>;
export type Signal<P = unknown> = Omit<z.infer<typeof signalSchema>, "payload"> & {
    payload: P;
};
export interface SignalOptions {
    /** Joins this signal to an existing causal chain. A new chain starts when omitted. */
    traceId?: string;
    /** The signal that caused this one. */
    parentId?: string;
    /** Override the clock (tests). */
    now?: Date;
}
/**
 * Builds a signal envelope. The payload is not validated here: the bus checks
 * it against the nerve's own schema.
 */
export declare function createSignal<P>(nerve: string, source: string, payload: P, opts?: SignalOptions): Signal<P>;
