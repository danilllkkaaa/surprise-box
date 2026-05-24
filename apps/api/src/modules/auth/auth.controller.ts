import {
  Controller, Get, Post, Res, Req, UseGuards, HttpCode, HttpStatus, UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { Response, Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { loginSchema, LoginInput, pinLoginSchema, PinLoginInput } from '@box/shared';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { ZodBody } from '../../common/decorators/zod-body.decorator';
import { CSRF_COOKIE, createCsrfToken } from '../../common/middleware/csrf';
import type { User } from '@prisma/client';

const REFRESH_COOKIE = 'refresh_token';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  private setRefreshCookie(res: Response, token: string) {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'strict',
      domain: this.cookieDomain(),
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
  }

  private setCsrfCookie(res: Response) {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie(CSRF_COOKIE, createCsrfToken(), {
      httpOnly: false,
      secure: isProd,
      sameSite: 'strict',
      domain: this.cookieDomain(),
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }

  private clearRefreshCookie(res: Response) {
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth', domain: this.cookieDomain() });
    res.clearCookie(CSRF_COOKIE, { path: '/', domain: this.cookieDomain() });
  }

  private cookieDomain(): string | undefined {
    const domain = process.env.COOKIE_DOMAIN;
    if (!domain || domain === 'localhost') return undefined;
    return domain;
  }

  @Post('login')
  @Throttle({ default: { ttl: 15 * 60_000, limit: 5 } })
  @ApiBody({ schema: { example: { email: 'owner@example.com', password: 'use-a-strong-password' } } })
  async login(@ZodBody(loginSchema) dto: LoginInput, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.validatePassword(dto.email, dto.password);
    const tokens = await this.auth.issueTokens(user);
    await this.auth.touchLogin(user.id);
    this.setRefreshCookie(res, tokens.refreshToken);
    this.setCsrfCookie(res);
    return {
      user: this.toPublic(user),
      accessToken: tokens.accessToken,
    };
  }

  @Post('pin-login')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiBody({ schema: { example: { pin: '482913' } } })
  async pinLogin(@ZodBody(pinLoginSchema) dto: PinLoginInput, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.validatePin(dto.pin);
    const tokens = await this.auth.issueTokens(user);
    await this.auth.touchLogin(user.id);
    this.setRefreshCookie(res, tokens.refreshToken);
    this.setCsrfCookie(res);
    return {
      user: this.toPublic(user),
      accessToken: tokens.accessToken,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) {
      throw new UnauthorizedException({ code: 'NO_REFRESH', message: 'No refresh token' });
    }
    const { accessToken, refreshToken, user } = await this.auth.refresh(token);
    this.setRefreshCookie(res, refreshToken);
    this.setCsrfCookie(res);
    return { user: this.toPublic(user), accessToken };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Res({ passthrough: true }) res: Response) {
    this.clearRefreshCookie(res);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  me(@CurrentUser() user: User) {
    return this.toPublic(user);
  }

  private toPublic(u: User) {
    return {
      id: u.id,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    };
  }
}
