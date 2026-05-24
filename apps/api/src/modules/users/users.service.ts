import {
  Injectable, NotFoundException, ConflictException, BadRequestException,
} from '@nestjs/common';
import { Role, User } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateUserInput, UpdateUserInput } from '@box/shared';
import { AuditService } from '../audit/audit.service';
import { ARGON2_OPTIONS } from '../auth/argon2-options';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private readonly pinRoles: Role[] = [Role.OWNER, Role.ADMIN, Role.PACKER];

  private toPublic(user: User): Omit<User, 'passwordHash' | 'pinHash'> {
    const { passwordHash: _p, pinHash: _h, ...rest } = user;
    return rest;
  }

  async list(): Promise<Omit<User, 'passwordHash' | 'pinHash'>[]> {
    const users = await this.prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
    return users.map((u) => this.toPublic(u));
  }

  async create(input: CreateUserInput, actorId?: string | null) {
    const exists = await this.prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (exists) throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'Email уже занят' });
    if (input.pin) {
      this.assertPinAllowedForRole(input.role);
      await this.assertUniquePin(input.pin);
    }

    const passwordHash = await argon2.hash(input.password, ARGON2_OPTIONS);
    const pinHash = input.pin ? await argon2.hash(input.pin, ARGON2_OPTIONS) : null;

    const user = await this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash,
        pinHash,
        role: input.role,
      },
    });
    const publicUser = this.toPublic(user);
    await this.audit.log({
      entityType: 'User',
      entityId: user.id,
      action: 'CREATE',
      after: publicUser,
      actorId,
    });
    return publicUser;
  }

  async update(id: string, input: UpdateUserInput, actorId?: string | null) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Пользователь не найден' });
    const nextRole = input.role ?? user.role;
    const nextIsActive = input.isActive ?? user.isActive;
    this.assertSafeSelfUpdate(user, input, actorId);
    await this.assertOwnerContinuity(user, nextRole, nextIsActive);
    if (input.pin) {
      this.assertPinAllowedForRole(nextRole);
      await this.assertUniquePin(input.pin, id);
    }

    const data: Record<string, unknown> = {};
    if (input.email) data.email = input.email.toLowerCase();
    if (input.role) data.role = input.role;
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (input.password) data.passwordHash = await argon2.hash(input.password, ARGON2_OPTIONS);
    if (input.pin) data.pinHash = await argon2.hash(input.pin, ARGON2_OPTIONS);
    if (!nextIsActive || !this.pinRoles.includes(nextRole)) data.pinHash = null;

    const updated = await this.prisma.user.update({ where: { id }, data });
    const publicUser = this.toPublic(updated);
    await this.audit.log({
      entityType: 'User',
      entityId: id,
      action: 'UPDATE',
      before: this.toPublic(user),
      after: publicUser,
      actorId,
    });
    return publicUser;
  }

  async delete(id: string, actorId?: string | null) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Пользователь не найден' });
    if (actorId === id) {
      throw new BadRequestException({ code: 'SELF_DELETE_FORBIDDEN', message: 'Нельзя удалить свою учетную запись' });
    }
    await this.assertOwnerContinuity(user, user.role, false);
    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: false, pinHash: null },
    });
    await this.audit.log({
      entityType: 'User',
      entityId: id,
      action: 'DELETE',
      before: this.toPublic(user),
      after: this.toPublic(updated),
      actorId,
    });
    return { ok: true };
  }

  async ensureInitialOwner(email: string, password: string, pin?: string) {
    const exists = await this.prisma.user.findFirst({ where: { role: Role.OWNER } });
    if (exists) return exists;
    return this.create({ email, password, role: Role.OWNER, pin });
  }

  private assertPinAllowedForRole(role: Role): void {
    if (!this.pinRoles.includes(role)) {
      throw new BadRequestException({
        code: 'PIN_ROLE_NOT_ALLOWED',
        message: 'PIN is only allowed for OWNER, ADMIN and PACKER',
      });
    }
  }

  private async assertUniquePin(pin: string, exceptUserId?: string): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        pinHash: { not: null },
        id: exceptUserId ? { not: exceptUserId } : undefined,
      },
    });
    for (const candidate of users) {
      if (candidate.pinHash && await argon2.verify(candidate.pinHash, pin)) {
        throw new ConflictException({ code: 'PIN_TAKEN', message: 'PIN is already assigned to another user' });
      }
    }
  }

  private assertSafeSelfUpdate(user: User, input: UpdateUserInput, actorId?: string | null): void {
    if (actorId !== user.id) return;
    const disablesSelf = input.isActive === false;
    const demotesSelf = Boolean(input.role && input.role !== user.role);
    if (disablesSelf || demotesSelf) {
      throw new BadRequestException({
        code: 'SELF_UPDATE_FORBIDDEN',
        message: 'You cannot disable your own account or change your own role',
      });
    }
  }

  private async assertOwnerContinuity(user: User, nextRole: Role, nextIsActive: boolean): Promise<void> {
    const ownerWillRemain = user.role === Role.OWNER && nextRole === Role.OWNER && nextIsActive;
    if (user.role !== Role.OWNER || ownerWillRemain) return;

    const otherOwner = await this.prisma.user.findFirst({
      where: { id: { not: user.id }, role: Role.OWNER, isActive: true },
      select: { id: true },
    });
    if (!otherOwner) {
      throw new ConflictException({
        code: 'LAST_OWNER',
        message: 'At least one active OWNER must remain',
      });
    }
  }
}
