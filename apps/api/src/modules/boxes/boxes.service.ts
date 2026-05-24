import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { Prisma, Box, Slot } from '@prisma/client';
import { CreateBoxInput, UpdateBoxInput, calculateBoxCost, calculateSlotLimit } from '@box/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

type BoxWithSlots = Box & { slots: (Slot & { category: { id: string; name: string } })[] };

@Injectable()
export class BoxesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private serialize(box: BoxWithSlots) {
    const price = Number(box.price);
    const marginCoef = Number(box.marginCoef);
    const calculatedCost = calculateBoxCost(price, marginCoef);
    return {
      id: box.id,
      name: box.name,
      price,
      marginCoef,
      gender: box.gender,
      isActive: box.isActive,
      seasonFrom: box.seasonFrom?.toISOString() ?? null,
      seasonTo: box.seasonTo?.toISOString() ?? null,
      version: box.version,
      calculatedCost,
      slots: box.slots
        .sort((a, b) => a.position - b.position)
        .map((s) => ({
          id: s.id,
          categoryId: s.categoryId,
          categoryName: s.category.name,
          quantity: s.quantity,
          budgetShare: Number(s.budgetShare),
          position: s.position,
          calculatedLimit: calculateSlotLimit(calculatedCost, Number(s.budgetShare)),
        })),
      createdAt: box.createdAt.toISOString(),
      updatedAt: box.updatedAt.toISOString(),
    };
  }

  async list(filter: { active?: boolean } = {}) {
    const boxes = await this.prisma.box.findMany({
      where: { isArchived: false, ...(filter.active !== undefined ? { isActive: filter.active } : {}) },
      include: { slots: { include: { category: true } } },
      orderBy: { name: 'asc' },
    });
    return boxes.map((b) => this.serialize(b as BoxWithSlots));
  }

  async get(id: string) {
    const box = await this.prisma.box.findUnique({
      where: { id },
      include: { slots: { include: { category: true } } },
    });
    if (!box || box.isArchived) throw new NotFoundException({ code: 'BOX_NOT_FOUND', message: 'Бокс не найден' });
    return this.serialize(box as BoxWithSlots);
  }

  private async validateCategories(slots: CreateBoxInput['slots']) {
    const ids = [...new Set(slots.map((s) => s.categoryId))];
    const found = await this.prisma.category.findMany({ where: { id: { in: ids } } });
    if (found.length !== ids.length) {
      throw new BadRequestException({ code: 'INVALID_CATEGORY', message: 'Указана несуществующая категория' });
    }
  }

  async create(input: CreateBoxInput, actorId: string) {
    const exists = await this.prisma.box.findUnique({ where: { name: input.name } });
    if (exists) throw new ConflictException({ code: 'NAME_TAKEN', message: 'Бокс с таким именем уже существует' });
    await this.validateCategories(input.slots);

    const box = await this.prisma.box.create({
      data: {
        name: input.name,
        price: new Prisma.Decimal(input.price),
        marginCoef: new Prisma.Decimal(input.marginCoef),
        gender: input.gender,
        isActive: input.isActive,
        seasonFrom: input.seasonFrom ? new Date(input.seasonFrom) : null,
        seasonTo: input.seasonTo ? new Date(input.seasonTo) : null,
        slots: {
          create: input.slots.map((s, idx) => ({
            categoryId: s.categoryId,
            quantity: s.quantity,
            budgetShare: new Prisma.Decimal(s.budgetShare),
            position: s.position ?? idx,
          })),
        },
      },
      include: { slots: { include: { category: true } } },
    });

    await this.audit.log({
      entityType: 'Box',
      entityId: box.id,
      action: 'CREATE',
      after: this.serialize(box as BoxWithSlots),
      actorId,
    });

    return this.serialize(box as BoxWithSlots);
  }

  async update(id: string, input: UpdateBoxInput, actorId: string) {
    const before = await this.prisma.box.findUnique({
      where: { id },
      include: { slots: { include: { category: true } } },
    });
    if (!before || before.isArchived) throw new NotFoundException({ code: 'BOX_NOT_FOUND', message: 'Бокс не найден' });
    if (input.name !== before.name) {
      const dup = await this.prisma.box.findUnique({ where: { name: input.name } });
      if (dup && dup.id !== id) {
        throw new ConflictException({ code: 'NAME_TAKEN', message: 'Бокс с таким именем уже существует' });
      }
    }
    await this.validateCategories(input.slots);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.slot.deleteMany({ where: { boxId: id } });
      const u = await tx.box.update({
        where: { id },
        data: {
          name: input.name,
          price: new Prisma.Decimal(input.price),
          marginCoef: new Prisma.Decimal(input.marginCoef),
          gender: input.gender,
          isActive: input.isActive,
          seasonFrom: input.seasonFrom ? new Date(input.seasonFrom) : null,
          seasonTo: input.seasonTo ? new Date(input.seasonTo) : null,
          version: { increment: 1 },
          slots: {
            create: input.slots.map((s, idx) => ({
              categoryId: s.categoryId,
              quantity: s.quantity,
              budgetShare: new Prisma.Decimal(s.budgetShare),
              position: s.position ?? idx,
            })),
          },
        },
        include: { slots: { include: { category: true } } },
      });
      return u;
    });

    await this.audit.log({
      entityType: 'Box',
      entityId: id,
      action: 'UPDATE',
      before: this.serialize(before as BoxWithSlots),
      after: this.serialize(updated as BoxWithSlots),
      actorId,
    });

    return this.serialize(updated as BoxWithSlots);
  }

  async delete(id: string, actorId: string) {
    const before = await this.prisma.box.findUnique({ where: { id }, include: { slots: { include: { category: true } } } });
    if (!before) throw new NotFoundException({ code: 'BOX_NOT_FOUND', message: 'Бокс не найден' });
    await this.prisma.box.update({ where: { id }, data: { isArchived: true, isActive: false } });
    await this.audit.log({
      entityType: 'Box',
      entityId: id,
      action: 'DELETE',
      before: this.serialize(before as BoxWithSlots),
      actorId,
    });
    return { ok: true };
  }

  async export() {
    const boxes = await this.list();
    return { version: 1, exportedAt: new Date().toISOString(), boxes };
  }

  async import(data: { boxes: CreateBoxInput[] }, actorId: string) {
    if (!Array.isArray(data?.boxes)) {
      throw new BadRequestException({ code: 'INVALID_IMPORT', message: 'Неверный формат файла' });
    }
    const created: string[] = [];
    for (const dto of data.boxes) {
      // create если имени нет, иначе update
      const existing = await this.prisma.box.findUnique({ where: { name: dto.name } });
      if (existing) {
        const u = await this.update(existing.id, dto, actorId);
        created.push(u.id);
      } else {
        const c = await this.create(dto, actorId);
        created.push(c.id);
      }
    }
    return { imported: created.length, ids: created };
  }
}
