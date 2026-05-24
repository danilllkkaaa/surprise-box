import {
  Body, Controller, Headers, HttpCode, HttpStatus, Logger, Post, Req, UnauthorizedException, ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import * as crypto from 'crypto';
import { SyncService } from './sync.service';
import { RedisService } from '../../common/redis/redis.service';

interface MsWebhookEvent {
  events: Array<{
    meta: { href: string; type: string };
    action: 'CREATE' | 'UPDATE' | 'DELETE';
    accountId?: string;
  }>;
}

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  private readonly secret = process.env.MOYSKLAD_WEBHOOK_SECRET ?? '';
  private readonly ipAllowlist = (process.env.MOYSKLAD_IP_ALLOWLIST ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  private readonly replayTtlSec = Number(process.env.MOYSKLAD_WEBHOOK_REPLAY_TTL_SEC ?? 300);

  constructor(private sync: SyncService, private redis: RedisService) {}

  @Post('moysklad')
  @HttpCode(HttpStatus.OK)
  async receive(
    @Req() req: Request,
    @Headers('x-signature') signature: string | undefined,
    @Body() payload: MsWebhookEvent,
  ) {
    if (!this.secret && process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException({
        code: 'WEBHOOK_SECRET_REQUIRED',
        message: 'MOYSKLAD_WEBHOOK_SECRET is required in production',
      });
    }

    if (this.ipAllowlist.length > 0) {
      const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ?? req.socket.remoteAddress ?? '';
      if (!this.isIpAllowed(ip)) {
        throw new UnauthorizedException({ code: 'WEBHOOK_IP_BLOCKED', message: `IP ${ip} не в allowlist` });
      }
    }

    if (this.secret) {
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
      if (!rawBody) {
        throw new UnauthorizedException({ code: 'WEBHOOK_RAW_BODY_MISSING', message: 'Raw body is required' });
      }

      const expected = crypto.createHmac('sha256', this.secret).update(rawBody).digest('hex');
      if (!this.safeCompareSignatures(signature, expected)) {
        throw new UnauthorizedException({ code: 'WEBHOOK_BAD_SIGNATURE', message: 'Invalid HMAC signature' });
      }

      await this.verifyReplayProtection(req);
    }

    if (!payload?.events) return { ok: true, processed: 0 };

    const hasStock = payload.events.some((e) => e.meta.type === 'stock');
    const hasProducts = payload.events.some((e) => e.meta.type === 'product');
    const hasFolders = payload.events.some((e) => e.meta.type === 'productfolder');

    try {
      if (hasFolders) await this.sync.syncCategories();
      if (hasProducts) await this.sync.syncProducts();
      if (hasStock) await this.sync.syncStock();
    } catch (e) {
      this.logger.error(`Webhook processing failed: ${(e as Error).message}`);
    }

    return { ok: true, processed: payload.events.length };
  }

  private safeCompareSignatures(signature: string | undefined, expectedHex: string): boolean {
    if (!signature) return false;
    const actualHex = signature.trim().replace(/^sha256=/i, '');
    if (!/^[a-f0-9]+$/i.test(actualHex)) return false;
    const actual = Buffer.from(actualHex, 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  private async verifyReplayProtection(req: Request) {
    const nonce = this.header(req, 'x-webhook-nonce') ?? this.header(req, 'x-nonce');
    const timestamp = this.header(req, 'x-webhook-timestamp') ?? this.header(req, 'x-timestamp');
    if (!nonce || !timestamp) {
      throw new UnauthorizedException({
        code: 'WEBHOOK_REPLAY_HEADERS_MISSING',
        message: 'Webhook nonce and timestamp are required',
      });
    }

    const tsNumber = Number(timestamp);
    const tsMs = tsNumber > 1_000_000_000_000 ? tsNumber : tsNumber * 1000;
    if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > this.replayTtlSec * 1000) {
      throw new UnauthorizedException({
        code: 'WEBHOOK_TIMESTAMP_INVALID',
        message: 'Webhook timestamp is outside replay window',
      });
    }

    const key = `webhook:moysklad:nonce:${nonce}`;
    const stored = await this.redis.set(key, '1', 'EX', this.replayTtlSec, 'NX');
    if (stored !== 'OK') {
      throw new UnauthorizedException({ code: 'WEBHOOK_REPLAY', message: 'Webhook nonce was already used' });
    }
  }

  private header(req: Request, name: string): string | undefined {
    const value = req.headers[name];
    if (Array.isArray(value)) return value[0];
    return value;
  }

  private isIpAllowed(ip: string): boolean {
    const normalizedIp = this.normalizeIp(ip);
    return this.ipAllowlist.some((entry) => {
      if (!entry.includes('/')) return this.normalizeIp(entry) === normalizedIp;
      return this.isIpv4InCidr(normalizedIp, entry);
    });
  }

  private normalizeIp(ip: string): string {
    return ip.replace(/^::ffff:/, '').trim();
  }

  private isIpv4InCidr(ip: string, cidr: string): boolean {
    const [range, prefixRaw] = cidr.split('/');
    const prefix = Number(prefixRaw);
    const ipNum = this.ipv4ToNumber(ip);
    const rangeNum = this.ipv4ToNumber(this.normalizeIp(range));
    if (ipNum === null || rangeNum === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (ipNum & mask) === (rangeNum & mask);
  }

  private ipv4ToNumber(ip: string): number | null {
    const parts = ip.split('.').map((part) => Number(part));
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
  }
}
