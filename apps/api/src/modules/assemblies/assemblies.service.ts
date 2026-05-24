import {
  Injectable, BadRequestException, NotFoundException, ConflictException, Logger, ForbiddenException,
} from '@nestjs/common';
import { Prisma, AssemblyStatus, Role, User } from '@prisma/client';
import { v4 as uuid } from 'uuid';
import {
  CancelAssemblyInput, MarkMissingInput, ReplaceSlotInput, calculateBoxCost, calculateSlotLimit,
} from '@box/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { RedlockService } from '../../common/redis/redlock.service';
import { PickerService, SlotPick } from './picker.service';
import { OrderSubmitterService } from './order-submitter.service';

interface AssemblyView {
  id: string;
  status: AssemblyStatus;
  boxId: string;
  boxName: string;
  boxPrice: number;
  packerId: string | null;
  packerName: string | null;
  planCost: number;
  factCost: number;
  marginPct: number;
  slots: SlotPick[];
  msOrderId: string | null;
  startedAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  expiresAt: string | null;
}

type TxClient = Prisma.TransactionClient;

interface LockedProduct {
  msProductId: string;
  name: string;
  categoryId: string | null;
  costPrice: Prisma.Decimal;
  stockQty: number;
  isArchived: boolean;
}

@Injectable()
export class AssembliesService {
  private readonly logger = new Logger(AssembliesService.name);

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private redlock: RedlockService,
    private picker: PickerService,
    private submitter: OrderSubmitterService,
  ) {}

  async create(boxId: string, packerId: string): Promise<AssemblyView> {
    const box = await this.prisma.box.findUnique({ where: { id: boxId } });
    if (!box || !box.isActive || box.isArchived) {
      throw new BadRequestException({ code: 'BOX_UNAVAILABLE', message: 'Бокс недоступен для сборки' });
    }

    const cfg = await this.settings.get();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const picked = await this.picker.pickForBox(boxId);
      this.assertCompletePick(picked.slotPicks);

      try {
        const assembly = await this.reservePickedAssembly(box, picked, packerId, cfg.reserveTtlMin);
        return this.toView(assembly.id);
      } catch (e) {
        if (attempt === 0 && e instanceof ConflictException) {
          this.logger.warn(`Stock race while reserving box ${boxId}; retrying pick once`);
          continue;
        }
        throw e;
      }
    }

    throw new ConflictException({
      code: 'STOCK_RACE',
      message: 'Не удалось зарезервировать товары после повторного подбора',
    });
  }

  async replaceSlot(assemblyId: string, packerId: string, input: ReplaceSlotInput): Promise<AssemblyView> {
    const assembly = await this.prisma.assembly.findUnique({
      where: { id: assemblyId },
      include: { items: true, box: true },
    });
    if (!assembly) throw new NotFoundException({ code: 'ASSEMBLY_NOT_FOUND', message: 'Сборка не найдена' });
    await this.ensureActiveReservedAssembly(assembly);
    if (assembly.packerId && assembly.packerId !== packerId) {
      throw new BadRequestException({ code: 'WRONG_PACKER', message: 'Сборку ведёт другой сотрудник' });
    }

    const slot = await this.prisma.slot.findUnique({ where: { id: input.slotId }, include: { category: true } });
    if (!slot || slot.boxId !== assembly.boxId) {
      throw new BadRequestException({ code: 'INVALID_SLOT', message: 'Слот не относится к этой сборке' });
    }
    if (input.productIds.length !== slot.quantity) {
      throw new BadRequestException({
        code: 'INVALID_QUANTITY',
        message: `Нужно выбрать ровно ${slot.quantity} товар(а)`,
      });
    }

    const limit = calculateSlotLimit(
      calculateBoxCost(Number(assembly.box.price), Number(assembly.box.marginCoef)),
      Number(slot.budgetShare),
    );

    const productLocks = [...assembly.items.map((i) => i.msProductId), ...input.productIds].map((id) => `lock:product:${id}`);

    await this.redlock.withLock(Array.from(new Set(productLocks)), 5_000, async () => {
      await this.prisma.$transaction(async (tx) => {
        // remove old reservations + items for this slot
        const oldItems = assembly.items.filter((i) => i.slotId === slot.id);
        const oldIds = oldItems.map((i) => i.msProductId);
        const grouped = new Map<string, number>();
        for (const id of oldIds) grouped.set(id, (grouped.get(id) ?? 0) + 1);

        // delete old reservations for these products (only this assembly's)
        for (const [msId] of grouped) {
          // delete one reservation row for this assembly+product (created as a single row in create() above)
          await tx.stockReservation.deleteMany({
            where: { assemblyId: assembly.id, msProductId: msId },
          });
        }
        await tx.assemblyItem.deleteMany({ where: { assemblyId: assembly.id, slotId: slot.id } });

        // verify new products fit constraints
        const newGroup = new Map<string, number>();
        for (const pid of input.productIds) newGroup.set(pid, (newGroup.get(pid) ?? 0) + 1);

        const products = await this.assertProductsAvailable(tx, newGroup, {
          categoryId: slot.categoryId,
          maxUnitCost: limit,
        });

        // create new items + reservation
        for (const pid of input.productIds) {
          const product = products.get(pid);
          if (!product) continue;
          await tx.assemblyItem.create({
            data: {
              assemblyId: assembly.id,
              slotId: slot.id,
              msProductId: pid,
              costPrice: product.costPrice,
              wasManualReplacement: true,
            },
          });
        }
        for (const [msId, qty] of newGroup) {
          await tx.stockReservation.create({
            data: {
              msProductId: msId,
              assemblyId: assembly.id,
              qty,
              expiresAt: assembly.expiresAt ?? new Date(Date.now() + 15 * 60_000),
            },
          });
        }
      });
    });

    // recompute totals
    await this.recomputeTotals(assemblyId);
    return this.toView(assemblyId);
  }

  async markMissing(assemblyId: string, packerId: string, input: MarkMissingInput): Promise<AssemblyView> {
    const item = await this.prisma.assemblyItem.findUnique({
      where: { id: input.itemId },
      include: { assembly: { include: { items: true, box: true } }, slot: { include: { category: true } } },
    });
    if (!item || item.assemblyId !== assemblyId) {
      throw new BadRequestException({ code: 'INVALID_ITEM', message: 'Позиция не относится к этой сборке' });
    }
    await this.ensureActiveReservedAssembly(item.assembly);
    if (item.assembly.packerId && item.assembly.packerId !== packerId) {
      throw new BadRequestException({ code: 'WRONG_PACKER', message: 'Сборку ведёт другой сотрудник' });
    }

    // 1. Pick a replacement from the same slot
    const slot = item.slot;
    const limit = calculateSlotLimit(
      calculateBoxCost(Number(item.assembly.box.price), Number(item.assembly.box.marginCoef)),
      Number(slot.budgetShare),
    );

    const usedInAssembly = item.assembly.items.map((i) => i.msProductId);
    const candidates = await this.prisma.productCache.findMany({
      where: {
        categoryId: slot.categoryId,
        stockQty: { gt: 0 },
        isArchived: false,
        costPrice: { lte: new Prisma.Decimal(limit) },
        NOT: { msProductId: { in: usedInAssembly } },
      },
      orderBy: { costPrice: 'desc' },
      take: 50,
    });

    if (!candidates.length) throw new ConflictException({ code: 'NO_REPLACEMENT', message: 'Нет подходящей замены' });

    let replaced = false;
    for (const candidate of candidates) {
      try {
        await this.redlock.withLock(
          [`lock:product:${item.msProductId}`, `lock:product:${candidate.msProductId}`],
          5_000,
          async () => {
            await this.prisma.$transaction(async (tx) => {
              await this.assertProductsAvailable(tx, new Map([[candidate.msProductId, 1]]), {
                categoryId: slot.categoryId,
                maxUnitCost: limit,
              });

              const currentItem = await tx.assemblyItem.findUnique({ where: { id: item.id } });
              if (!currentItem || currentItem.assemblyId !== assemblyId) {
                throw new ConflictException({ code: 'ITEM_ALREADY_REPLACED', message: 'Позиция уже заменена' });
              }

              // release old reservation (1 unit)
              const oldRes = await tx.stockReservation.findFirst({
                where: { assemblyId, msProductId: item.msProductId, qty: { gte: 1 } },
              });
              if (oldRes) {
                if (oldRes.qty > 1) {
                  await tx.stockReservation.update({ where: { id: oldRes.id }, data: { qty: oldRes.qty - 1 } });
                } else {
                  await tx.stockReservation.delete({ where: { id: oldRes.id } });
                }
              }

              // remove the item
              await tx.assemblyItem.delete({ where: { id: item.id } });

              // mark old product as "not on shelf" — drop its stock to 0 (will resync from MS later, manual investigation)
              await tx.productCache.update({
                where: { msProductId: item.msProductId },
                data: { stockQty: 0 },
              });

              // create new item + reservation
              await tx.assemblyItem.create({
                data: {
                  assemblyId,
                  slotId: slot.id,
                  msProductId: candidate.msProductId,
                  costPrice: candidate.costPrice,
                  wasManualReplacement: true,
                  replacedReason: input.reason,
                },
              });

              // bump reservation
              const existing = await tx.stockReservation.findFirst({
                where: { assemblyId, msProductId: candidate.msProductId },
              });
              if (existing) {
                await tx.stockReservation.update({
                  where: { id: existing.id },
                  data: { qty: existing.qty + 1 },
                });
              } else {
                await tx.stockReservation.create({
                  data: {
                    assemblyId,
                    msProductId: candidate.msProductId,
                    qty: 1,
                    expiresAt: item.assembly.expiresAt ?? new Date(Date.now() + 15 * 60_000),
                  },
                });
              }
            });
          },
        );
        replaced = true;
        break;
      } catch (e) {
        if (e instanceof ConflictException) continue;
        throw e;
      }
    }

    if (!replaced) throw new ConflictException({ code: 'NO_REPLACEMENT', message: 'Нет доступной замены' });

    await this.recomputeTotals(assemblyId);
    return this.toView(assemblyId);
  }

  async complete(assemblyId: string, packerId: string): Promise<AssemblyView> {
    const assembly = await this.prisma.assembly.findUnique({
      where: { id: assemblyId },
      include: { items: true, reservations: true, box: true },
    });
    if (!assembly) throw new NotFoundException({ code: 'ASSEMBLY_NOT_FOUND', message: 'Сборка не найдена' });
    if (assembly.status !== AssemblyStatus.RESERVED) {
      throw new BadRequestException({ code: 'BAD_STATE', message: 'Сборка не в состоянии RESERVED' });
    }
    await this.ensureActiveReservedAssembly(assembly);
    if (assembly.packerId && assembly.packerId !== packerId) {
      throw new BadRequestException({ code: 'WRONG_PACKER', message: 'Сборку ведёт другой сотрудник' });
    }

    // 1. Convert reservations to actual stock decrement + write rotation log
    await this.prisma.$transaction(async (tx) => {
      // decrement productCache.stockQty
      const grouped = new Map<string, number>();
      for (const it of assembly.items) grouped.set(it.msProductId, (grouped.get(it.msProductId) ?? 0) + 1);
      const products = await this.lockProducts(tx, Array.from(grouped.keys()));
      const ownReservations = await tx.stockReservation.groupBy({
        by: ['msProductId'],
        where: { assemblyId: assembly.id, msProductId: { in: Array.from(grouped.keys()) } },
        _sum: { qty: true },
      });
      const ownReserved = new Map(ownReservations.map((r) => [r.msProductId, r._sum.qty ?? 0]));
      for (const [msId, qty] of grouped) {
        const product = products.get(msId);
        if (!product || product.stockQty < qty) {
          throw new ConflictException({
            code: 'STOCK_UNAVAILABLE',
            message: 'Товар уже недоступен для списания',
          });
        }
        if ((ownReserved.get(msId) ?? 0) < qty) {
          throw new ConflictException({
            code: 'RESERVATION_LOST',
            message: 'Резерв сборки истёк или был снят',
          });
        }
        await tx.productCache.update({
          where: { msProductId: msId },
          data: { stockQty: { decrement: qty } },
        });
        await tx.rotationLog.create({
          data: { msProductId: msId, boxId: assembly.boxId, assemblyId: assembly.id },
        });
      }
      // delete reservations
      await tx.stockReservation.deleteMany({ where: { assemblyId: assembly.id } });

      await tx.assembly.update({
        where: { id: assembly.id },
        data: { status: AssemblyStatus.COMPLETED, completedAt: new Date(), expiresAt: null },
      });
    });

    // 2. Submit to MoySklad (best-effort, queues on failure)
    await this.submitter.submit(assemblyId);

    return this.toView(assemblyId);
  }

  async cancel(assemblyId: string, packerId: string, input: CancelAssemblyInput): Promise<AssemblyView> {
    const assembly = await this.prisma.assembly.findUnique({ where: { id: assemblyId } });
    if (!assembly) throw new NotFoundException({ code: 'ASSEMBLY_NOT_FOUND', message: 'Сборка не найдена' });
    if (assembly.status === AssemblyStatus.COMPLETED || assembly.status === AssemblyStatus.CANCELLED) {
      throw new BadRequestException({ code: 'BAD_STATE', message: 'Сборка уже завершена' });
    }
    if (assembly.packerId && assembly.packerId !== packerId) {
      throw new BadRequestException({ code: 'WRONG_PACKER', message: 'Сборку ведёт другой сотрудник' });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.stockReservation.deleteMany({ where: { assemblyId: assembly.id } });
      await tx.assembly.update({
        where: { id: assembly.id },
        data: {
          status: AssemblyStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelReason: input.reason,
          cancelNote: input.note,
          expiresAt: null,
        },
      });
    });
    return this.toView(assemblyId);
  }

  async get(id: string, viewer?: User): Promise<AssemblyView> {
    const view = await this.toView(id);
    if (viewer?.role === Role.PACKER && view.packerId !== viewer.id) {
      throw new ForbiddenException({ code: 'WRONG_PACKER', message: 'Assembly belongs to another packer' });
    }
    return view;
  }

  async list(filter: {
    from?: Date;
    to?: Date;
    boxId?: string;
    packerId?: string;
    status?: AssemblyStatus;
    limit?: number;
  }) {
    const items = await this.prisma.assembly.findMany({
      where: {
        boxId: filter.boxId,
        packerId: filter.packerId,
        status: filter.status,
        startedAt: { gte: filter.from, lte: filter.to },
      },
      orderBy: { startedAt: 'desc' },
      take: Math.min(filter.limit ?? 100, 500),
      include: { box: { select: { name: true, price: true } }, packer: { select: { email: true } } },
    });
    return items.map((a) => ({
      id: a.id,
      status: a.status,
      boxId: a.boxId,
      boxName: a.box.name,
      boxPrice: Number(a.box.price),
      packerEmail: a.packer?.email ?? null,
      planCost: Number(a.planCost),
      factCost: Number(a.factCost),
      marginPct: Number(a.marginPct),
      startedAt: a.startedAt.toISOString(),
      completedAt: a.completedAt?.toISOString() ?? null,
      cancelledAt: a.cancelledAt?.toISOString() ?? null,
      msOrderId: a.msOrderId,
    }));
  }

  async listMineDrafts(packerId: string) {
    return this.list({ packerId, status: AssemblyStatus.RESERVED });
  }

  // ---- internals ----

  private assertCompletePick(slotPicks: SlotPick[]): void {
    const incomplete = slotPicks.filter(
      (s) => s.items.reduce((acc, i) => acc + i.qty, 0) !== s.quantity,
    );
    if (incomplete.length > 0) {
      throw new BadRequestException({
        code: 'NO_STOCK',
        message: 'Недостаточно товаров для полного набора всех слотов бокса',
        details: {
          slots: incomplete.map((s) => ({
            slotId: s.slotId,
            categoryId: s.categoryId,
            categoryName: s.categoryName,
            required: s.quantity,
            picked: s.items.reduce((acc, i) => acc + i.qty, 0),
          })),
        },
      });
    }
  }

  private async reservePickedAssembly(
    box: { id: string; price: Prisma.Decimal; marginCoef: Prisma.Decimal; name: string },
    picked: { planCost: number; factCost: number; slotPicks: SlotPick[] },
    packerId: string,
    reserveTtlMin: number,
  ) {
    const requirements = new Map<string, number>();
    for (const slot of picked.slotPicks) {
      for (const item of slot.items) {
        requirements.set(item.msProductId, (requirements.get(item.msProductId) ?? 0) + item.qty);
      }
    }

    const productLockKeys = Array.from(requirements.keys()).map((id) => `lock:product:${id}`);
    const expiresAt = new Date(Date.now() + reserveTtlMin * 60_000);
    const idempotencyKey = uuid();

    return this.redlock.withLock(productLockKeys, 5_000, async () => {
      return this.prisma.$transaction(async (tx) => {
        await this.assertProductsAvailable(tx, requirements);

        return tx.assembly.create({
          data: {
            boxId: box.id,
            boxSnapshot: this.snapshotBox(box, picked) as object,
            packerId,
            status: AssemblyStatus.RESERVED,
            expiresAt,
            idempotencyKey,
            planCost: new Prisma.Decimal(picked.planCost),
            factCost: new Prisma.Decimal(picked.factCost),
            marginPct: this.calcMarginPct(Number(box.price), picked.factCost),
            items: {
              create: picked.slotPicks.flatMap((slot) =>
                slot.items.flatMap((item) =>
                  Array.from({ length: item.qty }).map(() => ({
                    slotId: slot.slotId,
                    msProductId: item.msProductId,
                    costPrice: new Prisma.Decimal(item.costPrice),
                  })),
                ),
              ),
            },
            reservations: {
              create: picked.slotPicks.flatMap((slot) =>
                slot.items.map((item) => ({
                  msProductId: item.msProductId,
                  qty: item.qty,
                  expiresAt,
                })),
              ),
            },
          },
          include: { items: true, reservations: true, box: true, packer: true },
        });
      });
    });
  }

  private async ensureActiveReservedAssembly(assembly: { id: string; status: AssemblyStatus; expiresAt: Date | null }) {
    if (assembly.status !== AssemblyStatus.RESERVED) {
      throw new BadRequestException({ code: 'BAD_STATE', message: 'Сборка не в состоянии RESERVED' });
    }
    if (!assembly.expiresAt || assembly.expiresAt <= new Date()) {
      await this.prisma.$transaction(async (tx) => {
        await tx.stockReservation.deleteMany({ where: { assemblyId: assembly.id } });
        await tx.assembly.update({
          where: { id: assembly.id },
          data: { status: AssemblyStatus.DRAFT, expiresAt: null },
        });
      });
      throw new ConflictException({
        code: 'RESERVATION_EXPIRED',
        message: 'Резерв сборки истёк, начните подбор заново',
      });
    }
  }

  private async assertProductsAvailable(
    tx: TxClient,
    requirements: Map<string, number>,
    opts: { categoryId?: string; maxUnitCost?: number } = {},
  ): Promise<Map<string, LockedProduct>> {
    const ids = Array.from(requirements.keys());
    const products = await this.lockProducts(tx, ids);
    const reservedRows = ids.length
      ? await tx.stockReservation.groupBy({
          by: ['msProductId'],
          where: {
            msProductId: { in: ids },
            expiresAt: { gt: new Date() },
          },
          _sum: { qty: true },
        })
      : [];
    const reservedMap = new Map(reservedRows.map((r) => [r.msProductId, r._sum.qty ?? 0]));

    for (const [msId, qty] of requirements) {
      const product = products.get(msId);
      if (!product) {
        throw new ConflictException({ code: 'PRODUCT_GONE', message: 'Товар пропал из каталога' });
      }
      if (product.isArchived) {
        throw new ConflictException({ code: 'PRODUCT_ARCHIVED', message: `Товар "${product.name}" архивирован` });
      }
      if (opts.categoryId && product.categoryId !== opts.categoryId) {
        throw new BadRequestException({ code: 'WRONG_CATEGORY', message: 'Товар не из категории слота' });
      }
      if (opts.maxUnitCost !== undefined && Number(product.costPrice) > opts.maxUnitCost) {
        throw new BadRequestException({
          code: 'OVER_LIMIT',
          message: `Цена товара "${product.name}" выше лимита слота`,
        });
      }
      const free = product.stockQty - (reservedMap.get(msId) ?? 0);
      if (free < qty) {
        throw new ConflictException({
          code: 'STOCK_RACE',
          message: `Товар "${product.name}" уже зарезервирован другим сборщиком`,
        });
      }
    }

    return products;
  }

  private async lockProducts(tx: TxClient, msProductIds: string[]): Promise<Map<string, LockedProduct>> {
    const ids = Array.from(new Set(msProductIds));
    if (ids.length === 0) return new Map();
    const rows = await tx.$queryRaw<LockedProduct[]>`
      SELECT
        ms_product_id AS "msProductId",
        name,
        category_id AS "categoryId",
        cost_price AS "costPrice",
        stock_qty AS "stockQty",
        is_archived AS "isArchived"
      FROM product_cache
      WHERE ms_product_id IN (${Prisma.join(ids)})
      FOR UPDATE
    `;
    return new Map(rows.map((row) => [row.msProductId, row]));
  }

  private async recomputeTotals(assemblyId: string) {
    const assembly = await this.prisma.assembly.findUnique({
      where: { id: assemblyId },
      include: { items: true, box: true },
    });
    if (!assembly) return;
    const factCost = assembly.items.reduce((s, i) => s + Number(i.costPrice), 0);
    await this.prisma.assembly.update({
      where: { id: assemblyId },
      data: {
        factCost: new Prisma.Decimal(factCost),
        marginPct: this.calcMarginPct(Number(assembly.box.price), factCost),
      },
    });
  }

  private calcMarginPct(price: number, cost: number): Prisma.Decimal {
    if (price <= 0) return new Prisma.Decimal(0);
    const pct = ((price - cost) / price) * 100;
    return new Prisma.Decimal(pct.toFixed(2));
  }

  private snapshotBox(box: any, picked: { planCost: number; factCost: number }) {
    return {
      name: box.name,
      price: Number(box.price),
      marginCoef: Number(box.marginCoef),
      planCost: picked.planCost,
      factCost: picked.factCost,
    };
  }

  private async toView(id: string): Promise<AssemblyView> {
    const a = await this.prisma.assembly.findUnique({
      where: { id },
      include: {
        items: { include: { slot: { include: { category: true } }, product: true } },
        box: true,
        packer: true,
      },
    });
    if (!a) throw new NotFoundException({ code: 'ASSEMBLY_NOT_FOUND', message: 'Сборка не найдена' });

    // group items by slot
    const slotsMap = new Map<string, SlotPick>();
    for (const it of a.items) {
      const slotId = it.slotId;
      const slotInfo = it.slot;
      if (!slotsMap.has(slotId)) {
        const limit = calculateSlotLimit(
          calculateBoxCost(Number(a.box.price), Number(a.box.marginCoef)),
          Number(slotInfo.budgetShare),
        );
        slotsMap.set(slotId, {
          slotId,
          categoryId: slotInfo.categoryId,
          categoryName: slotInfo.category.name,
          quantity: slotInfo.quantity,
          limit,
          factCost: 0,
          needsReview: false,
          items: [],
        });
      }
      const view = slotsMap.get(slotId)!;
      view.factCost += Number(it.costPrice);
      const existing = view.items.find((x) => x.msProductId === it.msProductId);
      if (existing) existing.qty += 1;
      else view.items.push({
        id: it.id,
        msProductId: it.msProductId,
        name: it.product?.name ?? '—',
        costPrice: Number(it.costPrice),
        imageUrl: it.product?.imageUrl ?? null,
        qty: 1,
        wasManualReplacement: it.wasManualReplacement,
        replacedReason: it.replacedReason,
      });
    }
    for (const slot of slotsMap.values()) {
      slot.needsReview = slot.factCost < slot.limit * 0.95;
    }

    return {
      id: a.id,
      status: a.status,
      boxId: a.boxId,
      boxName: a.box.name,
      boxPrice: Number(a.box.price),
      packerId: a.packerId,
      packerName: a.packer?.email ?? null,
      planCost: Number(a.planCost),
      factCost: Number(a.factCost),
      marginPct: Number(a.marginPct),
      slots: Array.from(slotsMap.values()),
      msOrderId: a.msOrderId,
      startedAt: a.startedAt.toISOString(),
      completedAt: a.completedAt?.toISOString() ?? null,
      cancelledAt: a.cancelledAt?.toISOString() ?? null,
      expiresAt: a.expiresAt?.toISOString() ?? null,
    };
  }
}
