import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { SYNC_QUEUE } from './sync.constants';
import { SyncService } from './sync.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OrderSubmitterService } from '../assemblies/order-submitter.service';

@Processor(SYNC_QUEUE)
export class SyncProcessor extends WorkerHost {
  private readonly logger = new Logger(SyncProcessor.name);

  constructor(
    private sync: SyncService,
    private prisma: PrismaService,
    private submitter: OrderSubmitterService,
  ) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case 'pull-stock':
        return this.sync.syncStock();
      case 'full-resync':
        return this.sync.fullSync();
      case 'sweep-reservations':
        return this.sweepReservations();
      case 'drain-order-outbox':
        return this.drainOrderOutbox();
      default:
        this.logger.warn(`Unknown job: ${job.name}`);
        return null;
    }
  }

  private async sweepReservations() {
    const res = await this.prisma.stockReservation.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    if (res.count > 0) this.logger.log(`Swept ${res.count} expired reservations`);
    // also: assemblies stuck in RESERVED past expiresAt → back to DRAFT (or CANCELLED if pre-grace)
    const stuck = await this.prisma.assembly.findMany({
      where: { status: 'RESERVED', expiresAt: { lt: new Date() } },
      take: 100,
    });
    for (const a of stuck) {
      await this.prisma.assembly.update({
        where: { id: a.id },
        data: { status: 'DRAFT' },
      });
    }
    return { swept: res.count, dropped: stuck.length };
  }

  private async drainOrderOutbox() {
    const jobs = await this.prisma.syncJob.findMany({
      where: {
        type: 'CREATE_ORDER',
        status: { in: ['PENDING', 'FAILED'] },
        attempts: { lt: 50 },
      },
      orderBy: { startedAt: 'asc' },
      take: 25,
    });

    let success = 0;
    let failed = 0;
    for (const job of jobs) {
      const payload = job.payload as { assemblyId?: string } | null;
      const assemblyId = payload?.assemblyId;
      if (!assemblyId) {
        await this.prisma.syncJob.update({
          where: { id: job.id },
          data: {
            status: 'FAILED',
            attempts: { increment: 1 },
            finishedAt: new Date(),
            error: 'Missing assemblyId in CREATE_ORDER payload',
          },
        });
        failed += 1;
        continue;
      }

      await this.prisma.syncJob.update({
        where: { id: job.id },
        data: {
          status: 'RUNNING',
          attempts: { increment: 1 },
          startedAt: new Date(),
          finishedAt: null,
          error: null,
        },
      });

      try {
        const msOrderId = await this.submitter.submit(assemblyId, { enqueueOnFailure: false });
        if (!msOrderId) throw new Error('MoySklad order was not created');
        await this.prisma.syncJob.update({
          where: { id: job.id },
          data: {
            status: 'SUCCESS',
            finishedAt: new Date(),
            error: null,
            stats: { assemblyId, msOrderId },
          },
        });
        success += 1;
      } catch (e) {
        await this.prisma.syncJob.update({
          where: { id: job.id },
          data: {
            status: 'FAILED',
            finishedAt: new Date(),
            error: (e as Error).message,
          },
        });
        failed += 1;
      }
    }

    return { processed: jobs.length, success, failed };
  }
}
