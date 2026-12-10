/** Window for counting errors and for "recently active". */
export const WINDOW_MS = 60_000;
/**
 * Turns observations into a colour, following the body map's health model.
 * Rules are checked from worst to best, and gray is the answer whenever there
 * is no data: an organ is never shown green without evidence.
 */
export function computeHealth(obs, now, cfg = {}) {
    if (!obs)
        return { color: "gray", reason: "no data yet" };
    if (obs.quarantined)
        return { color: "red", reason: "quarantined" };
    const recent = obs.errors.filter((e) => now - e.ts < WINDOW_MS);
    if (recent.some((e) => !e.recoverable))
        return { color: "red", reason: "unrecoverable error" };
    if (recent.length >= 3)
        return { color: "red", reason: `${recent.length} errors in the last 60 s` };
    const longLived = cfg.beatIntervalMs !== undefined;
    let missed = 0;
    if (longLived) {
        const interval = cfg.beatIntervalMs;
        if (obs.lastBeat === undefined)
            return { color: "gray", reason: "no heartbeat yet" };
        missed = Math.max(0, Math.floor((now - obs.lastBeat) / interval) - 1);
        if (missed >= 3)
            return { color: "red", reason: `${missed} missed heartbeats` };
        if (obs.beatStatus === "failed")
            return { color: "red", reason: "reported failed" };
    }
    else {
        if (obs.lastRun && !obs.lastRun.ok)
            return { color: "red", reason: "last run failed" };
        if (!obs.lastRun && obs.lastWork === undefined && recent.length === 0) {
            return { color: "gray", reason: "no runs yet" };
        }
    }
    if (missed > 0)
        return { color: "amber", reason: `${missed} missed heartbeat${missed > 1 ? "s" : ""}` };
    if (obs.beatStatus === "degraded")
        return { color: "amber", reason: "reported degraded" };
    if (recent.length > 0) {
        return {
            color: "amber",
            reason: `${recent.length} recoverable error${recent.length > 1 ? "s" : ""} in the last 60 s`,
        };
    }
    if (cfg.latencySetPointMs !== undefined &&
        obs.latencyMs !== undefined &&
        obs.latencyMs > cfg.latencySetPointMs) {
        return {
            color: "amber",
            reason: `latency ${Math.round(obs.latencyMs)} ms above ${cfg.latencySetPointMs} ms`,
        };
    }
    const lastActive = Math.max(obs.lastWork ?? -Infinity, obs.lastRun?.ts ?? -Infinity);
    if (now - lastActive < WINDOW_MS)
        return { color: "green", reason: "healthy and active" };
    return { color: "blue", reason: "healthy and idle" };
}
/** Nerves whose payload names the organ they're about. */
const ABOUT_ORGAN = new Set(["health.beat", "organ.lifecycle", "pain.error", "immune.verdict"]);
/**
 * Watches signals and keeps a colour per organ. Feed it with `observe`, then
 * call `evaluate(now)` to get the colours that changed since the last call
 * (each change becomes a health.state signal).
 */
export class HealthMonitor {
    #configs = new Map();
    #obs = new Map();
    #tracked = new Map();
    configure(organ, cfg) {
        this.#configs.set(organ, cfg);
    }
    #get(organ) {
        let o = this.#obs.get(organ);
        if (!o) {
            o = { errors: [], quarantined: false };
            this.#obs.set(organ, o);
        }
        return o;
    }
    observe(signal) {
        if (signal.nerve === "health.state")
            return;
        const ts = Date.parse(signal.ts);
        const p = signal.payload;
        const organ = ABOUT_ORGAN.has(signal.nerve) && typeof p.organ === "string" ? p.organ : signal.source;
        const o = this.#get(organ);
        switch (signal.nerve) {
            case "health.beat": {
                o.lastBeat = ts;
                o.beatStatus = p.status;
                const latency = p.metrics?.latencyMs;
                if (typeof latency === "number")
                    o.latencyMs = latency;
                break;
            }
            case "pain.error":
                o.errors.push({ ts, recoverable: p.recoverable === true });
                o.errors = o.errors.filter((e) => ts - e.ts < WINDOW_MS);
                break;
            case "organ.lifecycle":
                if (p.phase === "quarantined")
                    o.quarantined = true;
                else if (p.phase === "crash")
                    o.lastRun = { ts, ok: false };
                else if (p.phase === "start")
                    o.quarantined = false;
                else
                    o.lastRun = { ts, ok: true };
                break;
            case "immune.verdict":
                o.quarantined = p.verdict === "quarantine";
                break;
            default: {
                o.lastWork = ts;
                const duration = p.durationMs;
                if (typeof duration === "number")
                    o.latencyMs = duration;
                if (!this.#configs.get(organ)?.beatIntervalMs)
                    o.lastRun = { ts, ok: true };
            }
        }
    }
    /** Current verdict for one organ (gray if never seen). */
    verdict(organ, now) {
        return computeHealth(this.#obs.get(organ), now, this.#configs.get(organ));
    }
    /** Organs the monitor knows about, configured or observed. */
    organs() {
        return [...new Set([...this.#configs.keys(), ...this.#obs.keys()])].sort();
    }
    /** Returns colours that changed since the previous call. */
    evaluate(now) {
        const changes = [];
        for (const organ of this.organs()) {
            const v = this.verdict(organ, now);
            const prev = this.#tracked.get(organ);
            if (!prev || prev.verdict.color !== v.color) {
                this.#tracked.set(organ, { verdict: v, since: now });
                changes.push({ organ, ...v, since: now });
            }
        }
        return changes;
    }
}
//# sourceMappingURL=health.js.map