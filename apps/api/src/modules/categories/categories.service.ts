import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class CategoriesService {
  constructor(private prisma: PrismaService) {}

  list() {
    return this.prisma.category.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async upsertFromMs(group: { id: string; name: string; sortOrder?: number }) {
    return this.prisma.category.upsert({
      where: { msGroupId: group.id },
      create: { msGroupId: group.id, name: group.name, sortOrder: group.sortOrder ?? 0 },
      update: { name: group.name, sortOrder: group.sortOrder ?? 0 },
    });
  }

  findByMsId(msGroupId: string) {
    return this.prisma.category.findUnique({ where: { msGroupId } });
  }
}
