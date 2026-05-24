import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { SyncService } from './sync.service';

@ApiTags('sync')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('sync')
export class SyncController {
  constructor(private sync: SyncService) {}

  @Get('status')
  @Roles(Role.OWNER, Role.ADMIN, Role.VIEWER, Role.PACKER)
  status() {
    return this.sync.getStatus();
  }

  @Post('moysklad')
  @Roles(Role.OWNER, Role.ADMIN)
  async runFull() {
    return this.sync.fullSync();
  }
}
