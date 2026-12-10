/**
 * Sends a health.beat on a timer for a long-running organ. The timer is
 * unref'd, so a heart never keeps a process alive on its own. Returns a stop
 * function.
 */
export function startHeart(opts) {
    const beat = () => {
        const payload = {
            organ: opts.organ,
            status: opts.status?.() ?? "ok",
        };
        const metrics = opts.metrics?.();
        if (metrics)
            payload.metrics = metrics;
        opts.bus.emit("health.beat", opts.organ, payload);
    };
    beat();
    const timer = setInterval(beat, opts.intervalMs);
    timer.unref();
    return () => clearInterval(timer);
}
//# sourceMappingURL=heart.js.map