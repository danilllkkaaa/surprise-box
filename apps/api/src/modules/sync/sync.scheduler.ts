import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { SYNC_QUEUE } from './sync.constants';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class SyncScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(SyncScheduler.name);

  constructor(
    @InjectQueue(SYNC_QUEUE) private queue: Queue,
    private settings: SettingsService,
  ) {}

  async onApplicationBootstrap() {
    const cfg = await this.settings.get();
    // periodic pull stock
    await this.queue.add(
      'pull-stock',
      {},
      {
        repeat: { every: cfg.syncIntervalMin * 60_000 },
        jobId: 'pull-stock-periodic',
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 },
      },
    );
    // daily full resync at 04:00 Asia/Almaty
    await this.queue.add(
      'full-resync',
      {},
      {
        repeat: { pattern: '0 4 * * *', tz: 'Asia/Almaty' },
        jobId: 'full-resync-daily',
        removeOnComplete: { count: 30 },
        removeOnFail: { count: 30 },
      },
    );
    // sweep expired reservations every minute
    await this.queue.add(
      'sweep-reservations',
      {},
      {
        repeat: { every: 60_000 },
        jobId: 'sweep-reservations-periodic',
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 },
      },
    );
    await this.queue.add(
      'drain-order-outbox',
      {},
      {
        repeat: { every: 60_000 },
        jobId: 'drain-order-outbox-periodic',
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 },
      },
    );
    this.logger.log('Sync schedules registered');
  }
}
