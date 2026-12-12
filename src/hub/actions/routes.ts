import type { ServerResponse } from "node:http";
import { z } from "zod";
import type { ApiRoute } from "../../ui/server.js";
import type { AuditLog } from "./audit.js";
import type { ActionEngine } from "./engine.js";

/**
 * Hub endpoints for limbs, behind the gateway (token, Origin, JSON):
 *   GET  /api/actions/limbs     what exists
 *   POST /api/actions/propose   {limb, input} → a card
 *   POST /api/actions/confirm   {id, hash, gesture} → result
 *   POST /api/actions/reject    {id}
 *   GET  /api/actions/audit     whether the audit chain is intact
 */

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

const propose = z.object({ limb: z.string().max(40), input: z.unknown() });
const confirm = z.object({
  id: z.string().max(40),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  gesture: z.literal(true).optional(),
});
const reject = z.object({ id: z.string().max(40) });

export function actionRoutes(engine: ActionEngine, audit: AuditLog): ApiRoute[] {
  return [
    {
      method: "GET",
      path: "/api/actions/limbs",
      perMinute: 60,
      handle: ({ res }) => json(res, 200, { limbs: engine.limbs(), stopped: engine.stopped }),
    },
    {
      method: "POST",
      path: "/api/actions/propose",
      bodyLimit: 256 * 1024,
      perMinute: 30,
      handle: ({ res, body }) => {
        const p = propose.safeParse(body);
        if (!p.success) return json(res, 400, { error: "limb and input are required" });
        try {
          json(res, 200, { proposal: engine.propose(p.data.limb, p.data.input, "owner") });
        } catch (e) {
          json(res, 400, { error: e instanceof Error ? e.message : String(e) });
        }
      },
    },
    {
      method: "POST",
      path: "/api/actions/confirm",
      perMinute: 30,
      handle: ({ res, body }) => {
        const c = confirm.safeParse(body);
        if (!c.success) return json(res, 400, { error: "id and hash are required" });
        const out = engine.confirm(c.data.id, c.data.hash, c.data.gesture === true);
        json(res, out.ok ? 200 : out.reason === "failed" ? 500 : 409, out);
      },
    },
    {
      method: "POST",
      path: "/api/actions/reject",
      perMinute: 60,
      handle: ({ res, body }) => {
        const r = reject.safeParse(body);
        if (!r.success) return json(res, 400, { error: "id is required" });
        json(res, 200, { rejected: engine.reject(r.data.id) });
      },
    },
    {
      method: "GET",
      path: "/api/actions/audit",
      perMinute: 30,
      handle: ({ res }) => json(res, 200, audit.verify()),
    },
  ];
}
