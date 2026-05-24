import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MoyskladClient } from '../moysklad/moysklad.client';
import { CategoriesService } from '../categories/categories.service';

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    private prisma: PrismaService,
    private ms: MoyskladClient,
    private categories: CategoriesService,
  ) {}

  /** Pulls categories (productfolder) → upsert. */
  async syncCategories() {
    const folders = await this.ms.listProductFolders();
    let count = 0;
    for (const f of folders) {
      if (f.archived) continue;
      await this.categories.upsertFromMs({ id: f.id, name: f.name });
      count += 1;
    }
    this.logger.log(`Synced ${count} categories`);
    return { count };
  }

  /** Pulls products → upsert ProductCache (name, categoryId, costPrice, image, barcode, archived). */
  async syncProducts() {
    const products = await this.ms.listProducts();
    let upserts = 0;
    for (const p of products) {
      const folderHref = p.productFolder?.meta?.href ?? '';
      const folderMsId = folderHref.split('/').pop()?.split('?')[0] ?? null;
      const category = folderMsId ? await this.categories.findByMsId(folderMsId) : null;

      const cost = (p.buyPrice?.value ?? 0) / 100; // MS stores in kopecks
      const barcode = p.barcodes?.[0]?.ean13 ?? p.barcodes?.[0]?.code128 ?? null;

      await this.prisma.productCache.upsert({
        where: { msProductId: p.id },
        create: {
          msProductId: p.id,
          name: p.name,
          categoryId: category?.id ?? null,
          costPrice: new Prisma.Decimal(cost),
          imageUrl: null,
          barcode,
          isArchived: Boolean(p.archived),
        },
        update: {
          name: p.name,
          categoryId: category?.id ?? null,
          costPrice: new Prisma.Decimal(cost),
          barcode,
          isArchived: Boolean(p.archived),
        },
      });
      upserts += 1;
    }
    this.logger.log(`Synced ${upserts} products`);
    return { count: upserts };
  }

  /** Pulls stock report → updates stockQty + lastSyncedAt. */
  async syncStock() {
    const rows = await this.ms.listStockAll();
    let updates = 0;
    const now = new Date();
    for (const row of rows) {
      const qty = Math.max(0, Math.floor(row.quantity ?? 0));
      try {
        await this.prisma.productCache.update({
          where: { msProductId: row.productId },
          data: { stockQty: qty, lastSyncedAt: now },
        });
        updates += 1;
      } catch {
        // skip products not yet in cache; they'll be picked up by syncProducts
      }
    }
    this.logger.log(`Synced stock for ${updates} products`);
    return { count: updates };
  }

  /** Full pipeline. */
  async fullSync() {
    const job = await this.prisma.syncJob.create({ data: { type: 'PULL_STOCK', status: 'RUNNING' } });
    try {
      const cats = await this.syncCategories();
      const prods = await this.syncProducts();
      const stock = await this.syncStock();
      await this.prisma.syncJob.update({
        where: { id: job.id },
        data: { status: 'SUCCESS', finishedAt: new Date(), stats: { cats, prods, stock } },
      });
      return { cats, prods, stock };
    } catch (e) {
      const err = e as Error;
      await this.prisma.syncJob.update({
        where: { id: job.id },
        data: { status: 'FAILED', finishedAt: new Date(), error: err.message },
      });
      throw e;
    }
  }

  async getStatus() {
    const [last, lastSuccess] = await Promise.all([
      this.prisma.syncJob.findFirst({ orderBy: { startedAt: 'desc' } }),
      this.prisma.syncJob.findFirst({ where: { status: 'SUCCESS' }, orderBy: { finishedAt: 'desc' } }),
    ]);
    return {
      msConfigured: this.ms.isConfigured(),
      lastSuccessAt: this.ms.getLastSuccessAt()?.toISOString() ?? lastSuccess?.finishedAt?.toISOString() ?? null,
      lastJob: last
        ? {
            id: last.id,
            type: last.type,
            status: last.status,
            startedAt: last.startedAt.toISOString(),
            finishedAt: last.finishedAt?.toISOString() ?? null,
            error: last.error,
          }
        : null,
    };
  }
}
