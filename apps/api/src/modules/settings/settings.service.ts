import { Injectable } from '@nestjs/common';
import { settingsSchema, SettingsInput } from '@box/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

const KEY = 'app';

const DEFAULTS: SettingsInput = {
  rotationSkipCount: Number(process.env.DEFAULT_ROTATION_SKIP_COUNT ?? 5),
  prioritizeOldStock: false,
  reserveTtlMin: Number(process.env.DEFAULT_RESERVE_TTL_MIN ?? 15),
  syncIntervalMin: Number(process.env.DEFAULT_SYNC_INTERVAL_MIN ?? 5),
  offlineGraceMin: Number(process.env.DEFAULT_OFFLINE_GRACE_MIN ?? 15),
};

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async get(): Promise<SettingsInput> {
    const row = await this.prisma.settings.findUnique({ where: { key: KEY } });
    if (!row) {
      await this.prisma.settings.create({ data: { key: KEY, value: DEFAULTS as object } });
      return DEFAULTS;
    }
    return settingsSchema.parse(row.value);
  }

  async update(patch: Partial<SettingsInput>, actorId?: string): Promise<SettingsInput> {
    const before = await this.get();
    const next = settingsSchema.parse({ ...before, ...patch });
    await this.prisma.settings.upsert({
      where: { key: KEY },
      create: { key: KEY, value: next as object },
      update: { value: next as object },
    });
    await this.audit.log({
      entityType: 'Settings',
      entityId: KEY,
      action: 'UPDATE',
      before,
      after: next,
      actorId,
    });
    return next;
  }
}
