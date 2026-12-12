/** Fixed-size buffer that keeps the newest items. */
export class Ring<T> {
  readonly #items: T[] = [];
  readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  push(item: T): void {
    this.#items.push(item);
    if (this.#items.length > this.capacity) this.#items.shift();
  }

  /** Newest first. */
  newest(n: number, filter?: (item: T) => boolean): T[] {
    const out: T[] = [];
    for (let i = this.#items.length - 1; i >= 0 && out.length < n; i--) {
      const item = this.#items[i] as T;
      if (!filter || filter(item)) out.push(item);
    }
    return out;
  }

  clear(): void {
    this.#items.length = 0;
  }

  get size(): number {
    return this.#items.length;
  }
}

export interface Dot {
  edge: string;
  start: number;
  duration: number;
}

/**
 * Decides which signal dots are drawn. At most `max` are in flight; extra
 * signals are counted instead of drawn, so a burst can't freeze the page.
 */
export class DotScheduler {
  readonly max: number;
  #inFlight: Dot[] = [];
  dropped = 0;

  constructor(max = 200) {
    this.max = max;
  }

  /** Duration grows with edge length: 300 to 800 ms. */
  static duration(length: number): number {
    return Math.round(Math.min(800, Math.max(300, length * 1.6)));
  }

  add(edge: string, length: number, now: number): Dot | undefined {
    if (this.#inFlight.length >= this.max) {
      this.dropped++;
      return undefined;
    }
    const dot = { edge, start: now, duration: DotScheduler.duration(length) };
    this.#inFlight.push(dot);
    return dot;
  }

  /** Progress 0..1 of each live dot; finished dots are removed. */
  tick(now: number): { dot: Dot; t: number }[] {
    const live: { dot: Dot; t: number }[] = [];
    this.#inFlight = this.#inFlight.filter((dot) => {
      const t = (now - dot.start) / dot.duration;
      if (t >= 1) return false;
      live.push({ dot, t: Math.max(0, t) });
      return true;
    });
    return live;
  }

  get inFlight(): number {
    return this.#inFlight.length;
  }
}

/** Ease-out so dots arrive gently. */
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;
