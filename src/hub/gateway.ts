import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

/**
 * The local hub's front door (security plan S1). Pure checks, so each one is
 * tested on its own: Host (DNS rebinding), Origin (cross-site requests),
 * bearer token (no ambient credentials), JSON-only bodies with a size cap,
 * and a per-endpoint rate limit.
 */

/** 32 random bytes, base64url. New on every start; kept in memory only. */
export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only this machine's own names for the hub, with the exact port. */
export function hostAllowed(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

/**
 * A missing Origin means a native client (curl, a native host) or a
 * same-origin GET; a present one must be the hub itself or an extension the
 * owner listed. "null" (sandboxed frames, file://) is refused.
 */
export function originAllowed(
  origin: string | undefined,
  port: number,
  extensionIds: readonly string[] = [],
): boolean {
  if (origin === undefined) return true;
  if (origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`) return true;
  const ext = /^chrome-extension:\/\/([a-p]{32})$/.exec(origin)?.[1];
  return ext !== undefined && extensionIds.includes(ext);
}

/** Constant-time check of `Authorization: Bearer <token>`. */
export function bearerValid(header: string | undefined, token: string): boolean {
  const given = /^Bearer ([A-Za-z0-9_-]{16,128})$/.exec(header ?? "")?.[1];
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class GatewayError extends Error {
  constructor(
    readonly status: number,
    readonly reason: BlockReason,
    message: string,
  ) {
    super(message);
  }
}

export type BlockReason = "host" | "origin" | "token" | "content-type" | "size" | "json" | "rate";

/**
 * Reads a JSON body of at most `limit` bytes. Only `application/json` is
 * accepted, which a plain HTML form can't send, so form-based CSRF fails here.
 */
export async function readJsonBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const type = (req.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json")
    throw new GatewayError(415, "content-type", "Content-Type must be application/json");
  const declared = Number(req.headers["content-length"] ?? Number.NaN);
  if (declared > limit) throw new GatewayError(413, "size", `Body over ${limit} bytes`);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) {
      req.destroy();
      throw new GatewayError(413, "size", `Body over ${limit} bytes`);
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new GatewayError(400, "json", "Body is not valid JSON");
  }
}

/** A token bucket per key: `burst` requests at once, refilled at `perMinute`. */
export class RateLimiter {
  readonly #buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    readonly perMinute: number,
    readonly burst = perMinute,
  ) {}

  take(key: string, now = Date.now()): boolean {
    const b = this.#buckets.get(key) ?? { tokens: this.burst, at: now };
    b.tokens = Math.min(this.burst, b.tokens + ((now - b.at) / 60_000) * this.perMinute);
    b.at = now;
    const ok = b.tokens >= 1;
    if (ok) b.tokens -= 1;
    this.#buckets.set(key, b);
    return ok;
  }
}

/**
 * Lets a "blocked" signal through at most once per `everyMs` per reason, so a
 * page hammering the hub can't flood the event log.
 */
export class BlockThrottle {
  readonly #last = new Map<string, number>();

  constructor(readonly everyMs = 10_000) {}

  shouldReport(reason: string, now = Date.now()): boolean {
    const last = this.#last.get(reason);
    if (last !== undefined && now - last < this.everyMs) return false;
    this.#last.set(reason, now);
    return true;
  }
}
