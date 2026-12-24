/**
 * Strict sequential rate limiter for Notion API requests (default: <= 2 req/s,
 * i.e. minimum 500ms spacing between consecutive request starts).
 */
export class RateLimiter {
  private readonly minIntervalMs: number;
  private readonly nowImpl: () => number;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private lastRequestAt: number | null = null;
  public totalCalls = 0;

  constructor(options?: {
    requestsPerSecond?: number;
    nowImpl?: () => number;
    sleepImpl?: (ms: number) => Promise<void>;
  }) {
    const rps = Math.max(0.1, options?.requestsPerSecond ?? 2);
    this.minIntervalMs = Math.ceil(1000 / rps);
    this.nowImpl = options?.nowImpl ?? (() => Date.now());
    this.sleepImpl =
      options?.sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async wait(): Promise<void> {
    const now = this.nowImpl();
    if (this.lastRequestAt !== null) {
      const elapsed = now - this.lastRequestAt;
      if (elapsed < this.minIntervalMs) {
        await this.sleepImpl(this.minIntervalMs - elapsed);
      }
    }
    this.lastRequestAt = this.nowImpl();
    this.totalCalls += 1;
  }

  get intervalMs(): number {
    return this.minIntervalMs;
  }
}
