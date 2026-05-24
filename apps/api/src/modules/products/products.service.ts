import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  async listAvailable(filter: { category?: string; search?: string; inStock?: boolean }) {
    const products = await this.prisma.productCache.findMany({
      where: {
        isArchived: false,
        categoryId: filter.category,
        name: filter.search ? { contains: filter.search, mode: 'insensitive' } : undefined,
        stockQty: filter.inStock ? { gt: 0 } : undefined,
      },
      orderBy: { name: 'asc' },
      take: 500,
      include: { category: true },
    });

    if (products.length === 0) return [];
    const reservations = await this.prisma.stockReservation.groupBy({
      by: ['msProductId'],
      where: {
        msProductId: { in: products.map((p) => p.msProductId) },
        expiresAt: { gt: new Date() },
      },
      _sum: { qty: true },
    });
    const reservedMap = new Map(reservations.map((r) => [r.msProductId, r._sum.qty ?? 0]));

    return products.map((p) => ({
      id: p.id,
      msProductId: p.msProductId,
      name: p.name,
      categoryId: p.categoryId,
      categoryName: p.category?.name ?? null,
      costPrice: Number(p.costPrice),
      stockQty: p.stockQty,
      reserved: reservedMap.get(p.msProductId) ?? 0,
      available: p.stockQty - (reservedMap.get(p.msProductId) ?? 0),
      imageUrl: p.imageUrl,
      barcode: p.barcode,
      receivedAt: p.receivedAt?.toISOString() ?? null,
      lastSyncedAt: p.lastSyncedAt.toISOString(),
    }));
  }

  async getByMsId(msId: string) {
    return this.prisma.productCache.findUnique({ where: { msProductId: msId }, include: { category: true } });
  }
}
