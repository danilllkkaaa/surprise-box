import { Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Role, User } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SettingsService } from './settings.service';
import { settingsSchema, SettingsInput } from '@box/shared';
import { ZodBody } from '../../common/decorators/zod-body.decorator';

@ApiTags('settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('settings')
export class SettingsController {
  constructor(private settings: SettingsService) {}

  @Get()
  @Roles(Role.OWNER, Role.ADMIN)
  get() {
    return this.settings.get();
  }

  @Patch()
  @Roles(Role.OWNER, Role.ADMIN)
  update(
    @ZodBody(settingsSchema.partial()) dto: Partial<SettingsInput>,
    @CurrentUser() user: User,
  ) {
    return this.settings.update(dto, user.id);
  }
}
