import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { calculateBoxCost, calculateSlotLimit } from '@box/shared';

interface SlotAvailability {
  slotId: string;
  categoryId: string;
  categoryName: string;
  quantity: number;
  limit: number;
  candidates: number;
  available: number;
}

@Injectable()
export class BoxAvailabilityService {
  constructor(private prisma: PrismaService, private settings: SettingsService) {}

  /**
   * For a given box returns how many full assemblies can theoretically be built
   * given current stock (minus active reservations) and rotation cooldown.
   */
  async forBox(boxId: string): Promise<{ available: number; bySlot: SlotAvailability[] }> {
    const box = await this.prisma.box.findUnique({
      where: { id: boxId },
      include: { slots: { include: { category: true } } },
    });
    if (!box) return { available: 0, bySlot: [] };

    const cfg = await this.settings.get();
    const calculatedCost = calculateBoxCost(Number(box.price), Number(box.marginCoef));

    const recentAssemblies = await this.prisma.assembly.findMany({
      where: { boxId, status: { in: ['COMPLETED', 'RESERVED'] } },
      orderBy: { startedAt: 'desc' },
      take: cfg.rotationSkipCount,
      include: { items: { select: { msProductId: true } } },
    });
    const cooldownSkus = new Set<string>();
    for (const a of recentAssemblies) for (const it of a.items) cooldownSkus.add(it.msProductId);

    const bySlot: SlotAvailability[] = [];
    const slotAvailableCounts: number[] = [];

    for (const s of box.slots) {
      const limit = calculateSlotLimit(calculatedCost, Number(s.budgetShare));
      const products = await this.prisma.productCache.findMany({
        where: {
          categoryId: s.categoryId,
          isArchived: false,
          stockQty: { gt: 0 },
          costPrice: { lte: limit },
        },
      });
      const reservations = await this.prisma.stockReservation.groupBy({
        by: ['msProductId'],
        where: {
          msProductId: { in: products.map((p) => p.msProductId) },
          expiresAt: { gt: new Date() },
        },
        _sum: { qty: true },
      });
      const reservedMap = new Map(reservations.map((r) => [r.msProductId, r._sum.qty ?? 0]));

      let totalAvail = 0;
      let candidates = 0;
      for (const p of products) {
        if (cooldownSkus.has(p.msProductId)) continue;
        const free = p.stockQty - (reservedMap.get(p.msProductId) ?? 0);
        if (free > 0) {
          totalAvail += free;
          candidates += 1;
        }
      }
      const slotAvail = Math.floor(totalAvail / s.quantity);
      slotAvailableCounts.push(slotAvail);
      bySlot.push({
        slotId: s.id,
        categoryId: s.categoryId,
        categoryName: s.category.name,
        quantity: s.quantity,
        limit,
        candidates,
        available: slotAvail,
      });
    }

    const available = slotAvailableCounts.length ? Math.min(...slotAvailableCounts) : 0;
    return { available, bySlot };
  }
}
