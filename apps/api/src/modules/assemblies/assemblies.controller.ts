import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { AssemblyStatus, Role, User } from '@prisma/client';
import {
  createAssemblySchema, CreateAssemblyInput,
  replaceSlotSchema, ReplaceSlotInput,
  markMissingSchema, MarkMissingInput,
  cancelAssemblySchema, CancelAssemblyInput,
} from '@box/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ZodBody } from '../../common/decorators/zod-body.decorator';
import { AssembliesService } from './assemblies.service';

@ApiTags('assemblies')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('assemblies')
export class AssembliesController {
  constructor(private assemblies: AssembliesService) {}

  @Post()
  @Roles(Role.PACKER, Role.ADMIN, Role.OWNER)
  create(@ZodBody(createAssemblySchema) dto: CreateAssemblyInput, @CurrentUser() user: User) {
    return this.assemblies.create(dto.boxId, user.id);
  }

  @Get('mine/draft')
  @Roles(Role.PACKER, Role.ADMIN, Role.OWNER)
  mine(@CurrentUser() user: User) {
    return this.assemblies.listMineDrafts(user.id);
  }

  @Get()
  @Roles(Role.OWNER, Role.ADMIN, Role.VIEWER)
  list(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boxId') boxId?: string,
    @Query('packerId') packerId?: string,
    @Query('status') status?: AssemblyStatus,
    @Query('limit') limit?: string,
  ) {
    return this.assemblies.list({
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      boxId,
      packerId,
      status,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @Roles(Role.OWNER, Role.ADMIN, Role.VIEWER, Role.PACKER)
  get(@Param('id') id: string, @CurrentUser() user: User) {
    return this.assemblies.get(id, user);
  }

  @Post(':id/replace-slot')
  @Roles(Role.PACKER, Role.ADMIN, Role.OWNER)
  replace(
    @Param('id') id: string,
    @ZodBody(replaceSlotSchema) dto: ReplaceSlotInput,
    @CurrentUser() user: User,
  ) {
    return this.assemblies.replaceSlot(id, user.id, dto);
  }

  @Post(':id/mark-missing')
  @Roles(Role.PACKER, Role.ADMIN, Role.OWNER)
  markMissing(
    @Param('id') id: string,
    @ZodBody(markMissingSchema) dto: MarkMissingInput,
    @CurrentUser() user: User,
  ) {
    return this.assemblies.markMissing(id, user.id, dto);
  }

  @Post(':id/complete')
  @Roles(Role.PACKER, Role.ADMIN, Role.OWNER)
  complete(@Param('id') id: string, @CurrentUser() user: User) {
    return this.assemblies.complete(id, user.id);
  }

  @Post(':id/cancel')
  @Roles(Role.PACKER, Role.ADMIN, Role.OWNER)
  cancel(
    @Param('id') id: string,
    @ZodBody(cancelAssemblySchema) dto: CancelAssemblyInput,
    @CurrentUser() user: User,
  ) {
    return this.assemblies.cancel(id, user.id, dto);
  }
}
