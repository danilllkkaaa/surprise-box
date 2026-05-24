import { Controller, Get, Post, Patch, Delete, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Role, User } from '@prisma/client';
import { createUserSchema, updateUserSchema, CreateUserInput, UpdateUserInput } from '@box/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ZodBody } from '../../common/decorators/zod-body.decorator';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER)
@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(@ZodBody(createUserSchema) dto: CreateUserInput, @CurrentUser() user: User) {
    return this.users.create(dto, user.id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @ZodBody(updateUserSchema) dto: UpdateUserInput, @CurrentUser() user: User) {
    return this.users.update(id, dto, user.id);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    return this.users.delete(id, user.id);
  }
}
