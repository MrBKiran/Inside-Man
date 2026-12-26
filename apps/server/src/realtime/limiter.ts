/** A fixed-window counter held in memory, which suits one server process. */
export class WindowLimiter {
  readonly #windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  allow(key: string): boolean {
    const time = this.now();
    let window = this.#windows.get(key);
    if (!window || time - window.start >= this.windowMs) {
      if (this.#windows.size >= 10_000) this.#sweep(time);
      window = { start: time, count: 0 };
      this.#windows.set(key, window);
    }
    window.count += 1;
    return window.count <= this.max;
  }

  #sweep(time: number): void {
    for (const [key, window] of this.#windows) {
      if (time - window.start >= this.windowMs) this.#windows.delete(key);
    }
  }
}
