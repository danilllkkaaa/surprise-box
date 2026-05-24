import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MoyskladClient } from '../moysklad/moysklad.client';

@Injectable()
export class OrderSubmitterService {
  private readonly logger = new Logger(OrderSubmitterService.name);

  constructor(private prisma: PrismaService, private ms: MoyskladClient) {}

  /**
   * Submits an Assembly to MoySklad as Customer Order. Idempotent (X-Idempotency-Key).
   * If MS unreachable, returns null and lets caller queue it.
   */
  async submit(assemblyId: string, opts: { enqueueOnFailure?: boolean } = {}): Promise<string | null> {
    const enqueueOnFailure = opts.enqueueOnFailure ?? true;
    const assembly = await this.prisma.assembly.findUnique({
      where: { id: assemblyId },
      include: { items: true, box: true, packer: true },
    });
    if (!assembly) return null;
    if (assembly.msOrderId) return assembly.msOrderId;

    // group items by msProductId
    const grouped = new Map<string, { qty: number; cost: number }>();
    for (const it of assembly.items) {
      const cur = grouped.get(it.msProductId) ?? { qty: 0, cost: Number(it.costPrice) };
      grouped.set(it.msProductId, { qty: cur.qty + 1, cost: Number(it.costPrice) });
    }

    try {
      const org = await this.ms.findDefaultOrganization();
      const agent = await this.ms.findDefaultCounterparty();
      if (!org || !agent) {
        throw new Error('MS organization/counterparty not found');
      }

      const response = await this.ms.createCustomerOrder(
        {
          name: `BOX-${assembly.id.slice(0, 8)}`,
          organization: { meta: { href: org.href, type: 'organization' } },
          agent: { meta: { href: agent.href, type: 'counterparty' } },
          description: `Бокс "${assembly.box.name}" · сборщик ${assembly.packer?.email ?? '—'}`,
          positions: Array.from(grouped.entries()).map(([msId, info]) => ({
            quantity: info.qty,
            price: Math.round(Number(assembly.box.price) / assembly.items.length * 100), // approx unit price in kopecks
            assortment: {
              meta: {
                href: `${process.env.MOYSKLAD_BASE_URL ?? 'https://api.moysklad.ru/api/remap/1.2'}/entity/product/${msId}`,
                type: 'product',
              },
            },
          })),
        },
        assembly.idempotencyKey,
      );
      await this.prisma.assembly.update({ where: { id: assembly.id }, data: { msOrderId: response.id } });
      return response.id;
    } catch (e) {
      this.logger.error(`MS order submission failed: ${(e as Error).message}`);
      if (enqueueOnFailure) await this.enqueueCreateOrder(assembly.id, (e as Error).message);
      return null;
    }
  }

  private async enqueueCreateOrder(assemblyId: string, error?: string) {
    const existing = await this.prisma.syncJob.findFirst({
      where: {
        type: 'CREATE_ORDER',
        status: { in: ['PENDING', 'RUNNING', 'FAILED'] },
        payload: { path: ['assemblyId'], equals: assemblyId },
      },
      orderBy: { startedAt: 'desc' },
    });

    if (existing) {
      await this.prisma.syncJob.update({
        where: { id: existing.id },
        data: {
          status: 'PENDING',
          error,
          finishedAt: null,
        },
      });
      return;
    }

    await this.prisma.syncJob.create({
      data: {
        type: 'CREATE_ORDER',
        status: 'PENDING',
        payload: { assemblyId },
        error,
      },
    });
  }
}
