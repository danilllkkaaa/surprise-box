import { Injectable, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { pickSlot, PickCandidate } from './knapsack';
import { calculateBoxCost, calculateSlotLimit } from '@box/shared';

export interface SlotPick {
  slotId: string;
  categoryId: string;
  categoryName: string;
  quantity: number;
  limit: number;
  factCost: number;
  needsReview: boolean;
  items: Array<{
    id?: string;
    msProductId: string;
    name: string;
    costPrice: number;
    imageUrl: string | null;
    qty: number;
    wasManualReplacement?: boolean;
    replacedReason?: string | null;
  }>;
}

@Injectable()
export class PickerService {
  constructor(private prisma: PrismaService, private settings: SettingsService) {}

  /**
   * Compute picks for every slot of a box. Pure read; no reservation written.
   */
  async pickForBox(boxId: string): Promise<{
    planCost: number;
    factCost: number;
    slotPicks: SlotPick[];
  }> {
    const box = await this.prisma.box.findUnique({
      where: { id: boxId },
      include: { slots: { include: { category: true } } },
    });
    if (!box) throw new BadRequestException({ code: 'BOX_NOT_FOUND', message: 'Бокс не найден' });
    if (!box.isActive) throw new BadRequestException({ code: 'BOX_INACTIVE', message: 'Бокс неактивен' });

    const cfg = await this.settings.get();
    const calcCost = calculateBoxCost(Number(box.price), Number(box.marginCoef));

    // cooldown SKUs: last N completed/reserved assemblies for the same box
    const recent = await this.prisma.assembly.findMany({
      where: { boxId, status: { in: ['COMPLETED', 'RESERVED'] } },
      orderBy: { startedAt: 'desc' },
      take: cfg.rotationSkipCount,
      include: { items: { select: { msProductId: true } } },
    });
    const cooldown = new Set<string>();
    for (const a of recent) for (const it of a.items) cooldown.add(it.msProductId);

    // candidates per slot
    const slotPicks: SlotPick[] = [];
    let planCost = 0;
    let factCost = 0;

    const alreadyUsedInThisAssembly = new Set<string>();

    for (const slot of box.slots.sort((a, b) => a.position - b.position)) {
      const limit = calculateSlotLimit(calcCost, Number(slot.budgetShare));
      planCost += limit;

      // load candidates
      const products = await this.prisma.productCache.findMany({
        where: {
          categoryId: slot.categoryId,
          isArchived: false,
          stockQty: { gt: 0 },
          costPrice: { lte: new Prisma.Decimal(limit) },
        },
      });

      // subtract active reservations
      const reservations = products.length
        ? await this.prisma.stockReservation.groupBy({
            by: ['msProductId'],
            where: {
              msProductId: { in: products.map((p) => p.msProductId) },
              expiresAt: { gt: new Date() },
            },
            _sum: { qty: true },
          })
        : [];
      const reservedMap = new Map(reservations.map((r) => [r.msProductId, r._sum.qty ?? 0]));

      const candidates: PickCandidate[] = products
        .filter((p) => !cooldown.has(p.msProductId))
        .filter((p) => !alreadyUsedInThisAssembly.has(p.msProductId))
        .map((p) => ({
          msProductId: p.msProductId,
          costPrice: Number(p.costPrice),
          stock: p.stockQty - (reservedMap.get(p.msProductId) ?? 0),
          receivedAt: p.receivedAt,
        }))
        .filter((c) => c.stock > 0);

      const result = pickSlot(candidates, slot.quantity, limit, {
        prioritizeOld: cfg.prioritizeOldStock,
      });

      // resolve product details for picks
      const idToProduct = new Map(products.map((p) => [p.msProductId, p]));
      const items: SlotPick['items'] = result.picks.map((p) => {
        const pr = idToProduct.get(p.candidate.msProductId);
        alreadyUsedInThisAssembly.add(p.candidate.msProductId);
        return {
          msProductId: p.candidate.msProductId,
          name: pr?.name ?? '—',
          costPrice: p.candidate.costPrice,
          imageUrl: pr?.imageUrl ?? null,
          qty: p.qty,
        };
      });

      factCost += result.totalCost;

      slotPicks.push({
        slotId: slot.id,
        categoryId: slot.categoryId,
        categoryName: slot.category.name,
        quantity: slot.quantity,
        limit,
        factCost: result.totalCost,
        needsReview: result.needsReview || items.reduce((s, i) => s + i.qty, 0) < slot.quantity,
        items,
      });
    }

    return { planCost, factCost, slotPicks };
  }
}
