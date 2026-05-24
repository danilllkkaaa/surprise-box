import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { Role, User } from '@prisma/client';
import { createBoxSchema, updateBoxSchema, CreateBoxInput, UpdateBoxInput } from '@box/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ZodBody } from '../../common/decorators/zod-body.decorator';
import { BoxesService } from './boxes.service';
import { BoxAvailabilityService } from './box-availability.service';

@ApiTags('boxes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('boxes')
export class BoxesController {
  constructor(
    private boxes: BoxesService,
    private availability: BoxAvailabilityService,
  ) {}

  @Get()
  @Roles(Role.OWNER, Role.ADMIN, Role.PACKER, Role.VIEWER)
  list(@Query('active') active?: string) {
    return this.boxes.list({ active: active === undefined ? undefined : active === 'true' });
  }

  @Get('export')
  @Roles(Role.OWNER, Role.ADMIN)
  async export(@Res() res: Response) {
    const data = await this.boxes.export();
    res
      .header('Content-Type', 'application/json')
      .header('Content-Disposition', `attachment; filename="boxes-${new Date().toISOString().slice(0, 10)}.json"`)
      .send(JSON.stringify(data, null, 2));
  }

  @Post('import')
  @Roles(Role.OWNER, Role.ADMIN)
  import(@Body() data: { boxes: CreateBoxInput[] }, @CurrentUser() user: User) {
    return this.boxes.import(data, user.id);
  }

  @Get(':id')
  @Roles(Role.OWNER, Role.ADMIN, Role.PACKER, Role.VIEWER)
  get(@Param('id') id: string) {
    return this.boxes.get(id);
  }

  @Get(':id/availability')
  @Roles(Role.OWNER, Role.ADMIN, Role.PACKER, Role.VIEWER)
  availabilityFor(@Param('id') id: string) {
    return this.availability.forBox(id);
  }

  @Post()
  @Roles(Role.OWNER, Role.ADMIN)
  create(@ZodBody(createBoxSchema) dto: CreateBoxInput, @CurrentUser() user: User) {
    return this.boxes.create(dto, user.id);
  }

  @Patch(':id')
  @Roles(Role.OWNER, Role.ADMIN)
  update(@Param('id') id: string, @ZodBody(updateBoxSchema) dto: UpdateBoxInput, @CurrentUser() user: User) {
    return this.boxes.update(id, dto, user.id);
  }

  @Delete(':id')
  @Roles(Role.OWNER, Role.ADMIN)
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    return this.boxes.delete(id, user.id);
  }
}
