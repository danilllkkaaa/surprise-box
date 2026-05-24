import { Injectable } from '@nestjs/common';

/**
 * In-memory token bucket: 40 requests per 3 seconds (МойСклад limit is 45/3s).
 */
@Injectable()
export class TokenBucket {
  private capacity = 40;
  private refillIntervalMs = 3_000;
  private tokens = this.capacity;
  private lastRefill = Date.now();

  private refill() {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    if (elapsed >= this.refillIntervalMs) {
      this.tokens = this.capacity;
      this.lastRefill = now;
    }
  }

  async take(): Promise<void> {
    // simple loop until token available; resolution ~50ms

    while (true) {
      this.refill();
      if (this.tokens > 0) {
        this.tokens -= 1;
        return;
      }
      const wait = this.refillIntervalMs - (Date.now() - this.lastRefill);
      await new Promise((r) => setTimeout(r, Math.max(50, wait)));
    }
  }
}
