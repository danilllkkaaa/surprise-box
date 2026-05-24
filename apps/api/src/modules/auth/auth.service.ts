import { Injectable, UnauthorizedException, ForbiddenException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { Role, User } from '@prisma/client';
import { StringValue } from 'ms';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ARGON2_OPTIONS } from './argon2-options';

export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessSecret = process.env.JWT_ACCESS_SECRET ?? 'access_dev_secret';
  private readonly refreshSecret = process.env.JWT_REFRESH_SECRET ?? 'refresh_dev_secret';
  private readonly accessTtl = (process.env.JWT_ACCESS_TTL ?? '15m') as StringValue;
  private readonly refreshTtl = (process.env.JWT_REFRESH_TTL ?? '30d') as StringValue;

  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  async hashSecret(plain: string): Promise<string> {
    return argon2.hash(plain, ARGON2_OPTIONS);
  }

  async verifySecret(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  async validatePassword(email: string, password: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.isActive) throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Неверный email или пароль' });
    const ok = await this.verifySecret(user.passwordHash, password);
    if (!ok) throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Неверный email или пароль' });
    return user;
  }

  async validatePin(pin: string): Promise<User> {
    // PIN-логин: ищем активного PACKER с подходящим PIN.
    const candidates = await this.prisma.user.findMany({
      where: { isActive: true, pinHash: { not: null }, role: { in: [Role.PACKER, Role.ADMIN, Role.OWNER] } },
    });
    const matches: User[] = [];
    for (const u of candidates) {
      if (u.pinHash && (await this.verifySecret(u.pinHash, pin))) matches.push(u);
    }
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      this.logger.error(`Ambiguous PIN login: ${matches.length} active users share the same PIN candidate`);
      throw new UnauthorizedException({
        code: 'PIN_NOT_UNIQUE',
        message: 'PIN is assigned to multiple active users',
      });
    }
    throw new UnauthorizedException({ code: 'INVALID_PIN', message: 'Неверный PIN' });
  }

  async issueTokens(user: User): Promise<AuthTokens> {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.accessSigningSecret(),
      expiresIn: this.accessTtl,
      algorithm: this.jwtAlgorithm(),
    });
    const refreshToken = await this.jwt.signAsync(payload, {
      secret: this.refreshSigningSecret(),
      expiresIn: this.refreshTtl,
      algorithm: this.jwtAlgorithm(),
    });
    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string): Promise<AuthTokens & { user: User }> {
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, {
        secret: AuthService.refreshVerifySecret(),
        algorithms: [this.jwtAlgorithm()],
      });
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || !user.isActive) throw new UnauthorizedException();
      const tokens = await this.issueTokens(user);
      return { ...tokens, user };
    } catch {
      throw new UnauthorizedException({ code: 'INVALID_REFRESH', message: 'Сессия истекла, войдите снова' });
    }
  }

  async touchLogin(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  }

  ensureRole(user: User, allowed: Role[]): void {
    if (!allowed.includes(user.role)) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Недостаточно прав' });
    }
  }

  private jwtAlgorithm(): 'RS256' | 'HS256' {
    return AuthService.hasRsaKeys() ? 'RS256' : 'HS256';
  }

  private accessSigningSecret(): string {
    return AuthService.privateKey('JWT_ACCESS_PRIVATE_KEY') ?? this.nonProductionSecret(this.accessSecret);
  }

  private refreshSigningSecret(): string {
    return AuthService.privateKey('JWT_REFRESH_PRIVATE_KEY') ?? this.nonProductionSecret(this.refreshSecret);
  }

  private nonProductionSecret(secret: string): string {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RS256 JWT keys are required in production');
    }
    return secret;
  }

  static accessVerifySecret(): string {
    return AuthService.publicKey('JWT_ACCESS_PUBLIC_KEY')
      ?? AuthService.nonProductionVerifySecret(process.env.JWT_ACCESS_SECRET ?? 'access_dev_secret');
  }

  static refreshVerifySecret(): string {
    return AuthService.publicKey('JWT_REFRESH_PUBLIC_KEY')
      ?? AuthService.nonProductionVerifySecret(process.env.JWT_REFRESH_SECRET ?? 'refresh_dev_secret');
  }

  static jwtVerifyAlgorithm(): 'RS256' | 'HS256' {
    return AuthService.hasRsaKeys() ? 'RS256' : 'HS256';
  }

  private static hasRsaKeys(): boolean {
    return Boolean(
      AuthService.privateKey('JWT_ACCESS_PRIVATE_KEY')
        && AuthService.publicKey('JWT_ACCESS_PUBLIC_KEY')
        && AuthService.privateKey('JWT_REFRESH_PRIVATE_KEY')
        && AuthService.publicKey('JWT_REFRESH_PUBLIC_KEY'),
    );
  }

  private static privateKey(name: string): string | null {
    return AuthService.normalizeKey(process.env[name]);
  }

  private static publicKey(name: string): string | null {
    return AuthService.normalizeKey(process.env[name]);
  }

  private static normalizeKey(value?: string): string | null {
    if (!value) return null;
    return value.replace(/\\n/g, '\n');
  }

  private static nonProductionVerifySecret(secret: string): string {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RS256 JWT public keys are required in production');
    }
    return secret;
  }
}
