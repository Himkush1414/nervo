import { errorMessage } from "./errors.js";
import { createSignal } from "./signal.js";
/**
 * The spinal cord: validates signals against their nerve schema, runs
 * middleware, delivers to subscribers and hands each signal to the sink.
 * A subscriber that throws never stops delivery to the others; its error
 * becomes a pain.error signal instead.
 */
export class EventBus {
    #registry;
    #sink;
    #selfId;
    #handlers = new Map();
    #middleware = [];
    constructor(opts) {
        this.#registry = opts.registry;
        this.#sink = opts.sink;
        this.#selfId = opts.selfId ?? "core.bus";
    }
    /** Subscribes to one nerve, or to all with "*". Returns an unsubscribe function. */
    on(nerve, handler) {
        if (nerve !== "*")
            this.#registry.get(nerve);
        let set = this.#handlers.get(nerve);
        if (!set) {
            set = new Set();
            this.#handlers.set(nerve, set);
        }
        set.add(handler);
        return () => set.delete(handler);
    }
    use(mw) {
        this.#middleware.push(mw);
    }
    /**
     * Validates and delivers a signal. Returns it, or undefined when middleware
     * dropped it. Throws INVALID_PAYLOAD / UNKNOWN_NERVE so senders find bugs early.
     */
    emit(nerve, source, payload, opts = {}) {
        const parsed = this.#registry.validate(nerve, payload);
        let signal = createSignal(nerve, source, parsed, opts);
        for (const mw of this.#middleware) {
            signal = mw(signal);
            if (!signal)
                return undefined;
        }
        this.#deliver(signal);
        return signal;
    }
    #deliver(signal) {
        try {
            this.#sink?.(signal);
        }
        catch (e) {
            this.#raisePain(signal, "IO_ERROR", `Event sink failed: ${errorMessage(e)}`);
        }
        const targets = [
            ...(this.#handlers.get(signal.nerve) ?? []),
            ...(this.#handlers.get("*") ?? []),
        ];
        for (const handler of targets) {
            try {
                handler(signal);
            }
            catch (e) {
                this.#raisePain(signal, "CHECK_FAILED", `Subscriber of ${signal.nerve} failed: ${errorMessage(e)}`);
            }
        }
    }
    #raisePain(cause, code, message) {
        // Never raise pain about pain: that could loop forever.
        if (cause.nerve === "pain.error")
            return;
        this.emit("pain.error", this.#selfId, { organ: this.#selfId, code, message, recoverable: true }, { traceId: cause.traceId, parentId: cause.id });
    }
}
/**
 * Drops signals on a nerve beyond `perSecond` within a sliding one-second
 * window, so one noisy organ can't flood the system. health.* and pain.*
 * always pass.
 */
export function rateLimit(perSecond, now = Date.now) {
    const windows = new Map();
    return (signal) => {
        if (signal.nerve.startsWith("health.") || signal.nerve.startsWith("pain."))
            return signal;
        const key = `${signal.source}|${signal.nerve}`;
        const t = now();
        const recent = (windows.get(key) ?? []).filter((x) => t - x < 1000);
        if (recent.length >= perSecond) {
            windows.set(key, recent);
            return null;
        }
        recent.push(t);
        windows.set(key, recent);
        return signal;
    };
}
/** Passes only signals for which `keep` returns true. */
export function filter(keep) {
    return (signal) => (keep(signal) ? signal : null);
}
//# sourceMappingURL=bus.js.map