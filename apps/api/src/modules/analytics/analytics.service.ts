import { Injectable } from '@nestjs/common';
import { AssemblyStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BoxAvailabilityService } from '../boxes/box-availability.service';

interface RangeFilter {
  from?: Date;
  to?: Date;
  boxId?: string;
}

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService, private avail: BoxAvailabilityService) {}

  private rangeWhere(filter: RangeFilter) {
    return {
      status: AssemblyStatus.COMPLETED,
      boxId: filter.boxId,
      completedAt: {
        gte: filter.from,
        lte: filter.to,
      },
    } as const;
  }

  async summary(filter: RangeFilter) {
    const where = this.rangeWhere(filter);
    const assemblies = await this.prisma.assembly.findMany({
      where,
      select: { factCost: true, marginPct: true, box: { select: { price: true } } },
    });
    const totalAssemblies = assemblies.length;
    const totalRevenue = assemblies.reduce((s, a) => s + Number(a.box.price), 0);
    const totalCost = assemblies.reduce((s, a) => s + Number(a.factCost), 0);
    const totalProfit = totalRevenue - totalCost;
    const avgMarginPct = totalAssemblies > 0
      ? assemblies.reduce((s, a) => s + Number(a.marginPct), 0) / totalAssemblies
      : 0;

    // available now: sum across active boxes
    const boxes = await this.prisma.box.findMany({ where: { isActive: true, isArchived: false } });
    let availableAssembliesNow = 0;
    for (const b of boxes) {
      const a = await this.avail.forBox(b.id);
      availableAssembliesNow += a.available;
    }

    return {
      totalAssemblies,
      totalRevenue,
      totalCost,
      totalProfit,
      avgMarginPct: Number(avgMarginPct.toFixed(2)),
      availableAssembliesNow,
    };
  }

  async byDay(filter: RangeFilter) {
    const where = this.rangeWhere(filter);
    const rows = await this.prisma.assembly.findMany({
      where,
      select: { completedAt: true, factCost: true, box: { select: { price: true } } },
    });
    const map = new Map<string, { count: number; revenue: number; cost: number }>();
    for (const r of rows) {
      const d = (r.completedAt ?? new Date()).toISOString().slice(0, 10);
      const cur = map.get(d) ?? { count: 0, revenue: 0, cost: 0 };
      cur.count += 1;
      cur.revenue += Number(r.box.price);
      cur.cost += Number(r.factCost);
      map.set(d, cur);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({
        date,
        count: v.count,
        revenue: v.revenue,
        profit: v.revenue - v.cost,
      }));
  }

  async byBox(filter: RangeFilter) {
    const where = this.rangeWhere(filter);
    const rows = await this.prisma.assembly.groupBy({
      by: ['boxId'],
      where,
      _count: { _all: true },
    });
    const result: Array<{ boxId: string; boxName: string; count: number; revenue: number }> = [];
    for (const r of rows) {
      const box = await this.prisma.box.findUnique({ where: { id: r.boxId }, select: { name: true, price: true } });
      if (!box) continue;
      result.push({
        boxId: r.boxId,
        boxName: box.name,
        count: r._count._all,
        revenue: Number(box.price) * r._count._all,
      });
    }
    return result.sort((a, b) => b.count - a.count);
  }

  async turnover(filter: RangeFilter) {
    const where = this.rangeWhere(filter);
    const usedRows = await this.prisma.assemblyItem.findMany({
      where: { assembly: where },
      include: { product: { include: { category: true } } },
    });

    const map = new Map<string, { categoryId: string; categoryName: string; used: number }>();
    for (const r of usedRows) {
      if (!r.product?.category) continue;
      const cat = r.product.category;
      const cur = map.get(cat.id) ?? { categoryId: cat.id, categoryName: cat.name, used: 0 };
      cur.used += 1;
      map.set(cat.id, cur);
    }

    // total stock by category
    const stockByCat = await this.prisma.productCache.groupBy({
      by: ['categoryId'],
      where: { isArchived: false, categoryId: { not: null } },
      _sum: { stockQty: true },
    });
    const stockMap = new Map(stockByCat.map((s) => [s.categoryId!, s._sum.stockQty ?? 0]));

    return Array.from(map.values()).map((v) => ({
      categoryId: v.categoryId,
      categoryName: v.categoryName,
      unitsUsed: v.used,
      unitsInStock: stockMap.get(v.categoryId) ?? 0,
      turnoverRatio: v.used / Math.max(1, stockMap.get(v.categoryId) ?? 1),
    }));
  }

  async topProducts(filter: RangeFilter & { limit?: number }) {
    const where = this.rangeWhere(filter);
    const items = await this.prisma.assemblyItem.findMany({
      where: { assembly: where },
      include: { product: { include: { category: true } } },
    });
    const map = new Map<string, { ms: string; name: string; category: string; used: number; cost: number }>();
    for (const it of items) {
      const ms = it.msProductId;
      const cur = map.get(ms) ?? {
        ms,
        name: it.product?.name ?? '—',
        category: it.product?.category?.name ?? '—',
        used: 0,
        cost: 0,
      };
      cur.used += 1;
      cur.cost += Number(it.costPrice);
      map.set(ms, cur);
    }
    const sorted = Array.from(map.values()).sort((a, b) => b.used - a.used);

    // ABC classification
    const totalCost = sorted.reduce((s, x) => s + x.cost, 0);
    let cumulative = 0;
    const withAbc = sorted.map((row) => {
      cumulative += row.cost;
      const share = totalCost > 0 ? cumulative / totalCost : 1;
      const abcClass = share <= 0.8 ? 'A' : share <= 0.95 ? 'B' : 'C';
      return {
        msProductId: row.ms,
        name: row.name,
        category: row.category,
        unitsUsed: row.used,
        totalCost: row.cost,
        abcClass,
      };
    });
    return withAbc.slice(0, filter.limit ?? 10);
  }

  async staleProducts(filter: { limit?: number }) {
    const products = await this.prisma.productCache.findMany({
      where: { isArchived: false, stockQty: { gt: 0 } },
      include: { category: true, assemblyItems: { orderBy: { assembly: { startedAt: 'desc' } }, take: 1, include: { assembly: true } } },
    });
    const now = Date.now();
    const result = products.map((p) => {
      const last = p.assemblyItems[0]?.assembly?.startedAt ?? null;
      const days = last ? Math.floor((now - last.getTime()) / 86_400_000) : 9999;
      return {
        msProductId: p.msProductId,
        name: p.name,
        category: p.category?.name ?? '—',
        stock: p.stockQty,
        lastUsedAt: last?.toISOString() ?? null,
        daysIdle: days,
      };
    });
    result.sort((a, b) => b.daysIdle - a.daysIdle);
    return result.slice(0, filter.limit ?? 10);
  }

  async forecast() {
    // moving 14 days
    const since = new Date(Date.now() - 14 * 86_400_000);
    const usage = await this.prisma.assemblyItem.groupBy({
      by: ['msProductId'],
      where: { assembly: { status: AssemblyStatus.COMPLETED, completedAt: { gte: since } } },
      _count: { _all: true },
    });
    const usageMap = new Map(usage.map((u) => [u.msProductId, u._count._all]));

    const products = await this.prisma.productCache.findMany({
      where: { isArchived: false, stockQty: { gt: 0 } },
      select: { msProductId: true, name: true, stockQty: true },
    });

    const days: number[] = [];
    const critical: Array<{ msProductId: string; name: string; stock: number; daysLeft: number }> = [];
    for (const p of products) {
      const used = usageMap.get(p.msProductId) ?? 0;
      const avgDaily = used / 14;
      const daysLeft = avgDaily > 0 ? p.stockQty / avgDaily : Infinity;
      if (isFinite(daysLeft)) days.push(daysLeft);
      if (p.stockQty < 3) critical.push({ msProductId: p.msProductId, name: p.name, stock: p.stockQty, daysLeft: Math.floor(daysLeft) });
    }
    const weighted = days.length ? Math.floor(days.sort((a, b) => a - b)[Math.floor(days.length * 0.1)]) : 9999;
    critical.sort((a, b) => a.daysLeft - b.daysLeft);
    return { daysLeftWeighted: weighted, criticalProducts: critical.slice(0, 20) };
  }

  async packersKpi(filter: RangeFilter) {
    const where = {
      ...this.rangeWhere(filter),
      packerId: { not: null },
    };
    const items = await this.prisma.assembly.findMany({
      where,
      include: { items: true, packer: { select: { id: true, email: true } } },
    });
    // also count cancellations in the same range
    const cancels = await this.prisma.assembly.findMany({
      where: {
        status: AssemblyStatus.CANCELLED,
        boxId: filter.boxId,
        cancelledAt: { gte: filter.from, lte: filter.to },
        packerId: { not: null },
      },
      select: { packerId: true },
    });
    const cancelByPacker = new Map<string, number>();
    for (const c of cancels) {
      if (c.packerId) cancelByPacker.set(c.packerId, (cancelByPacker.get(c.packerId) ?? 0) + 1);
    }

    const map = new Map<string, { id: string; name: string; count: number; totalSec: number; manual: number; itemCount: number }>();
    for (const a of items) {
      if (!a.packer) continue;
      const id = a.packer.id;
      const cur = map.get(id) ?? { id, name: a.packer.email, count: 0, totalSec: 0, manual: 0, itemCount: 0 };
      const duration = a.completedAt && a.startedAt ? (a.completedAt.getTime() - a.startedAt.getTime()) / 1000 : 0;
      cur.count += 1;
      cur.totalSec += duration;
      cur.manual += a.items.filter((i) => i.wasManualReplacement).length;
      cur.itemCount += a.items.length;
      map.set(id, cur);
    }

    return Array.from(map.values()).map((v) => ({
      packerId: v.id,
      packerName: v.name,
      assembliesCount: v.count,
      avgAssemblyTimeSec: v.count ? Math.round(v.totalSec / v.count) : 0,
      manualReplacementsPct: v.itemCount ? Number(((v.manual / v.itemCount) * 100).toFixed(1)) : 0,
      cancellationsPct: v.count
        ? Number((((cancelByPacker.get(v.id) ?? 0) / (v.count + (cancelByPacker.get(v.id) ?? 0))) * 100).toFixed(1))
        : 0,
    }));
  }
}
