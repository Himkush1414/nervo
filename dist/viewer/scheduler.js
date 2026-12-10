/** Fixed-size buffer that keeps the newest items. */
export class Ring {
    #items = [];
    capacity;
    constructor(capacity) {
        this.capacity = capacity;
    }
    push(item) {
        this.#items.push(item);
        if (this.#items.length > this.capacity)
            this.#items.shift();
    }
    /** Newest first. */
    newest(n, filter) {
        const out = [];
        for (let i = this.#items.length - 1; i >= 0 && out.length < n; i--) {
            const item = this.#items[i];
            if (!filter || filter(item))
                out.push(item);
        }
        return out;
    }
    get size() {
        return this.#items.length;
    }
}
/**
 * Decides which signal dots are drawn. At most `max` are in flight; extra
 * signals are counted instead of drawn, so a burst can't freeze the page.
 */
export class DotScheduler {
    max;
    #inFlight = [];
    dropped = 0;
    constructor(max = 200) {
        this.max = max;
    }
    /** Duration grows with edge length: 300 to 800 ms. */
    static duration(length) {
        return Math.round(Math.min(800, Math.max(300, length * 1.6)));
    }
    add(edge, length, now) {
        if (this.#inFlight.length >= this.max) {
            this.dropped++;
            return undefined;
        }
        const dot = { edge, start: now, duration: DotScheduler.duration(length) };
        this.#inFlight.push(dot);
        return dot;
    }
    /** Progress 0..1 of each live dot; finished dots are removed. */
    tick(now) {
        const live = [];
        this.#inFlight = this.#inFlight.filter((dot) => {
            const t = (now - dot.start) / dot.duration;
            if (t >= 1)
                return false;
            live.push({ dot, t: Math.max(0, t) });
            return true;
        });
        return live;
    }
    get inFlight() {
        return this.#inFlight.length;
    }
}
/** Ease-out so dots arrive gently. */
export const easeOut = (t) => 1 - (1 - t) ** 3;
