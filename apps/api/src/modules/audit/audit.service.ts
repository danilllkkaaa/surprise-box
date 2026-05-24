import { Injectable } from '@nestjs/common';
import * as jsondiffpatch from 'jsondiffpatch';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AuditEntry {
  entityType: string;
  entityId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT';
  before?: unknown;
  after?: unknown;
  actorId?: string | null;
}

@Injectable()
export class AuditService {
  private differ = jsondiffpatch.create({ objectHash: (obj: any) => obj.id });

  constructor(private prisma: PrismaService) {}

  async log(entry: AuditEntry) {
    const diff = entry.before && entry.after
      ? this.differ.diff(entry.before as object, entry.after as object) ?? null
      : entry.after ?? entry.before ?? null;
    await this.prisma.configAudit.create({
      data: {
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        diff: (diff ?? {}) as object,
        actorId: entry.actorId ?? null,
      },
    });
  }

  async query(filter: { entity?: string; from?: Date; to?: Date; actorId?: string; limit?: number }) {
    return this.prisma.configAudit.findMany({
      where: {
        entityType: filter.entity,
        actorId: filter.actorId,
        createdAt: {
          gte: filter.from,
          lte: filter.to,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(filter.limit ?? 100, 500),
      include: { actor: { select: { id: true, email: true, role: true } } },
    });
  }
}
