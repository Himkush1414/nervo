/**
 * Adaptive resolution (DESIGN.md V3 §6): watch the time between drawn frames
 * while the scene animates, and step the pixel ratio down when frames are slow
 * (over 20 ms on average for 2 s) or back up when they are fast (under 12 ms for 4 s).
 */
export interface QualityOptions {
  /** Highest pixel ratio (the device's, capped at 2). */
  max: number;
  min?: number;
  step?: number;
}

export class AdaptiveResolution {
  readonly #min: number;
  readonly #step: number;
  #max: number;
  #ratio: number;
  #samples: { at: number; ms: number }[] = [];
  #changedAt = 0;

  constructor(opts: QualityOptions) {
    this.#min = opts.min ?? 0.75;
    this.#step = opts.step ?? 0.25;
    this.#max = opts.max;
    this.#ratio = opts.max;
  }

  get ratio(): number {
    return this.#ratio;
  }

  /** Low power caps the ratio at 1; turning it off starts again from the device cap. */
  setMax(max: number): number {
    this.#max = max;
    this.#ratio = max;
    this.#samples = [];
    return this.#ratio;
  }

  /**
   * One drawn frame `ms` after the previous one, at time `now`. Gaps over 100 ms
   * (the scene was idle) are ignored. Returns the new ratio when it changes.
   */
  frame(ms: number, now: number): number | undefined {
    if (ms <= 0 || ms > 100) {
      this.#samples = [];
      return undefined;
    }
    this.#samples.push({ at: now, ms });
    while (this.#samples.length && now - (this.#samples[0]?.at ?? now) > 4000)
      this.#samples.shift();
    if (now - this.#changedAt < 2000) return undefined;
    const recent = this.#samples.filter((s) => now - s.at <= 2000);
    const span = (list: { at: number }[]) => now - (list[0]?.at ?? now);
    const mean = (list: { ms: number }[]) => list.reduce((a, s) => a + s.ms, 0) / list.length;
    let next = this.#ratio;
    if (span(recent) >= 1900 && mean(recent) > 20)
      next = Math.max(this.#min, this.#ratio - this.#step);
    else if (span(this.#samples) >= 3900 && mean(this.#samples) < 12)
      next = Math.min(this.#max, this.#ratio + this.#step);
    if (next === this.#ratio) return undefined;
    this.#ratio = next;
    this.#changedAt = now;
    this.#samples = [];
    return next;
  }
}
