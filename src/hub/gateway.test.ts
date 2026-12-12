import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  BlockThrottle,
  bearerValid,
  createSessionToken,
  type GatewayError,
  hostAllowed,
  originAllowed,
  RateLimiter,
  readJsonBody,
} from "./gateway.js";

const EXT = "abcdefghijklmnopabcdefghijklmnop";

function fakeReq(body: string, headers: Record<string, string>): IncomingMessage {
  return Object.assign(Readable.from([Buffer.from(body)]), { headers }) as never;
}

describe("hub gateway", () => {
  it("makes a fresh 32-byte token every time", () => {
    const a = createSessionToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createSessionToken()).not.toBe(a);
  });

  it("accepts only this machine's names with the exact port", () => {
    expect(hostAllowed("127.0.0.1:4749", 4749)).toBe(true);
    expect(hostAllowed("localhost:4749", 4749)).toBe(true);
    expect(hostAllowed("localhost:4748", 4749)).toBe(false);
    expect(hostAllowed("evil.example:4749", 4749)).toBe(false);
    expect(hostAllowed("127.0.0.1", 4749)).toBe(false);
    expect(hostAllowed("[::1]:4749", 4749)).toBe(false);
    expect(hostAllowed(undefined, 4749)).toBe(false);
  });

  it("accepts no Origin, the hub itself and listed extensions only", () => {
    expect(originAllowed(undefined, 80)).toBe(true);
    expect(originAllowed("http://127.0.0.1:80", 80)).toBe(true);
    expect(originAllowed("http://localhost:80", 80)).toBe(true);
    expect(originAllowed("https://127.0.0.1:80", 80)).toBe(false);
    expect(originAllowed("http://localhost:81", 80)).toBe(false);
    expect(originAllowed("null", 80)).toBe(false);
    expect(originAllowed("https://evil.example", 80)).toBe(false);
    expect(originAllowed(`chrome-extension://${EXT}`, 80)).toBe(false);
    expect(originAllowed(`chrome-extension://${EXT}`, 80, [EXT])).toBe(true);
    expect(originAllowed(`chrome-extension://${EXT}/x`, 80, [EXT])).toBe(false);
  });

  it("checks the bearer token exactly", () => {
    const t = createSessionToken();
    expect(bearerValid(`Bearer ${t}`, t)).toBe(true);
    expect(bearerValid(t, t)).toBe(false);
    expect(bearerValid(`bearer ${t}`, t)).toBe(false);
    expect(bearerValid(`Bearer ${t}x`, t)).toBe(false);
    expect(bearerValid(`Bearer ${t.slice(0, -1)}A`, t)).toBe(t.endsWith("A"));
    expect(bearerValid(undefined, t)).toBe(false);
    expect(bearerValid("Bearer ", t)).toBe(false);
  });

  it("reads JSON bodies only, within the size limit", async () => {
    const json = { "content-type": "application/json; charset=utf-8" };
    await expect(readJsonBody(fakeReq('{"a":1}', json), 100)).resolves.toEqual({ a: 1 });
    const reason = (p: Promise<unknown>) =>
      p.then(
        () => "ok",
        (e: GatewayError) => `${e.status} ${e.reason}`,
      );
    expect(await reason(readJsonBody(fakeReq("a=1", { "content-type": "text/plain" }), 100))).toBe(
      "415 content-type",
    );
    expect(
      await reason(
        readJsonBody(fakeReq("{}", { "content-type": "application/x-www-form-urlencoded" }), 100),
      ),
    ).toBe("415 content-type");
    expect(await reason(readJsonBody(fakeReq("x".repeat(101), json), 100))).toBe("413 size");
    expect(
      await reason(readJsonBody(fakeReq("{}", { ...json, "content-length": "5000" }), 100)),
    ).toBe("413 size");
    expect(await reason(readJsonBody(fakeReq("{nope", json), 100))).toBe("400 json");
  });

  it("rate-limits per key with a refilling bucket", () => {
    const rl = new RateLimiter(60, 2);
    expect([rl.take("a", 0), rl.take("a", 0), rl.take("a", 0)]).toEqual([true, true, false]);
    expect(rl.take("b", 0)).toBe(true);
    expect(rl.take("a", 999)).toBe(false);
    expect(rl.take("a", 1000)).toBe(true);
  });

  it("reports a block reason at most once per window", () => {
    const t = new BlockThrottle(1000);
    expect(t.shouldReport("origin", 0)).toBe(true);
    expect(t.shouldReport("origin", 500)).toBe(false);
    expect(t.shouldReport("token", 500)).toBe(true);
    expect(t.shouldReport("origin", 1000)).toBe(true);
  });
});
