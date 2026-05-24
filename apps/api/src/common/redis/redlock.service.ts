import { Injectable, Logger } from '@nestjs/common';
import Redlock, { Lock } from 'redlock';
import { RedisService } from './redis.service';

@Injectable()
export class RedlockService {
  private readonly logger = new Logger(RedlockService.name);
  public readonly redlock: Redlock;

  constructor(private readonly redis: RedisService) {
    this.redlock = new Redlock([redis], {
      retryCount: 8,
      retryDelay: 100,
      retryJitter: 50,
      driftFactor: 0.01,
    });
    this.redlock.on('error', (err) => this.logger.error(`Redlock: ${err.message}`));
  }

  /**
   * Run the callback while holding a distributed lock on `keys`.
   * @param keys Lock resource keys (e.g., ['lock:product:abc']).
   * @param ttlMs Lock TTL in ms (extends automatically while callback runs).
   */
  async withLock<T>(keys: string[], ttlMs: number, fn: () => Promise<T>): Promise<T> {
    let lock: Lock | null = null;
    try {
      lock = await this.redlock.acquire(keys, ttlMs);
      return await fn();
    } finally {
      if (lock) {
        try {
          await lock.release();
        } catch (e) {
          this.logger.warn(`Lock release warn: ${(e as Error).message}`);
        }
      }
    }
  }
}
