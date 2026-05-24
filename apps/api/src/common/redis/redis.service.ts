import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor() {
    super(process.env.REDIS_URL ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    this.on('error', (e) => this.logger.error(`Redis error: ${e.message}`));
    this.on('ready', () => this.logger.log('Redis connected'));
  }

  async onModuleDestroy() {
    await this.quit();
  }
}
