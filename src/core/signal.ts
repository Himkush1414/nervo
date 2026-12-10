import { z } from "zod";
import { NervoError } from "./errors.js";
import { isUlid, ulid } from "./ulid.js";

/** Largest serialized signal we accept. Bigger data goes to a blob file. */
export const MAX_SIGNAL_BYTES = 64 * 1024;

const ulidString = z.string().refine(isUlid, { message: "must be a ULID" });

/** A nerve name: lowercase dot-separated words, e.g. "lint.finding". */
export const nerveName = z
  .string()
  .regex(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/, { message: "must look like area.name" });

/** An organ id: lowercase dot/dash-separated words, e.g. "reflex.linter". */
export const organId = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/, {
  message: "must be lowercase words joined by dots or dashes",
});

/** The envelope every signal on every nerve shares. */
export const signalSchema = z.object({
  v: z.literal(1),
  id: ulidString,
  ts: z.iso.datetime(),
  nerve: nerveName,
  source: organId,
  traceId: ulidString,
  parentId: ulidString.optional(),
  payload: z.unknown(),
});

export type Signal<P = unknown> = Omit<z.infer<typeof signalSchema>, "payload"> & { payload: P };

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
export function createSignal<P>(
  nerve: string,
  source: string,
  payload: P,
  opts: SignalOptions = {},
): Signal<P> {
  const id = ulid();
  const signal: Signal<P> = {
    v: 1,
    id,
    ts: (opts.now ?? new Date()).toISOString(),
    nerve,
    source,
    traceId: opts.traceId ?? id,
    payload,
  };
  if (opts.parentId !== undefined) signal.parentId = opts.parentId;
  const parsed = signalSchema.safeParse(signal);
  if (!parsed.success) {
    throw new NervoError("INVALID_SIGNAL", `Invalid signal on ${nerve}: ${parsed.error.message}`);
  }
  const size = Buffer.byteLength(JSON.stringify(signal));
  if (size > MAX_SIGNAL_BYTES) {
    throw new NervoError(
      "INVALID_SIGNAL",
      `Signal on ${nerve} is ${size} bytes; the limit is ${MAX_SIGNAL_BYTES}. Write large data to a blob file and send its path.`,
    );
  }
  return signal;
}
