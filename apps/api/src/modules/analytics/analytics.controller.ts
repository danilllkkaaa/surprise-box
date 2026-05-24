import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER, Role.ADMIN, Role.VIEWER)
@Controller('analytics')
export class AnalyticsController {
  constructor(private analytics: AnalyticsService) {}

  private parseRange(from?: string, to?: string, boxId?: string) {
    return {
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      boxId,
    };
  }

  @Get('summary')
  summary(@Query('from') from?: string, @Query('to') to?: string, @Query('boxId') boxId?: string) {
    return this.analytics.summary(this.parseRange(from, to, boxId));
  }

  @Get('by-day')
  byDay(@Query('from') from?: string, @Query('to') to?: string, @Query('boxId') boxId?: string) {
    return this.analytics.byDay(this.parseRange(from, to, boxId));
  }

  @Get('by-box')
  byBox(@Query('from') from?: string, @Query('to') to?: string, @Query('boxId') boxId?: string) {
    return this.analytics.byBox(this.parseRange(from, to, boxId));
  }

  @Get('turnover')
  turnover(@Query('from') from?: string, @Query('to') to?: string, @Query('boxId') boxId?: string) {
    return this.analytics.turnover(this.parseRange(from, to, boxId));
  }

  @Get('top-products')
  topProducts(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boxId') boxId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.analytics.topProducts({ ...this.parseRange(from, to, boxId), limit: limit ? Number(limit) : 10 });
  }

  @Get('stale-products')
  staleProducts(@Query('limit') limit?: string) {
    return this.analytics.staleProducts({ limit: limit ? Number(limit) : 10 });
  }

  @Get('forecast')
  forecast() {
    return this.analytics.forecast();
  }

  @Get('packers-kpi')
  packersKpi(@Query('from') from?: string, @Query('to') to?: string, @Query('boxId') boxId?: string) {
    return this.analytics.packersKpi(this.parseRange(from, to, boxId));
  }

  @Get('export')
  async export(
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boxId') boxId?: string,
  ) {
    const filter = this.parseRange(from, to, boxId);
    const summary = await this.analytics.summary(filter);
    const rows: unknown[][] = [
      ['Summary'],
      ['Metric', 'Value'],
      ...Object.entries(summary),
      [],
      ['By day'],
      ['Date', 'Count', 'Revenue', 'Profit'],
    ];

    for (const d of await this.analytics.byDay(filter)) rows.push([d.date, d.count, d.revenue, d.profit]);

    rows.push([], ['By box'], ['Box', 'Count', 'Revenue']);
    for (const b of await this.analytics.byBox(filter)) rows.push([b.boxName, b.count, b.revenue]);

    rows.push([], ['Top products'], ['MS Id', 'Name', 'Category', 'Used', 'Total cost', 'ABC']);
    for (const p of await this.analytics.topProducts({ ...filter, limit: 100 })) {
      rows.push([p.msProductId, p.name, p.category, p.unitsUsed, p.totalCost, p.abcClass]);
    }

    rows.push([], ['Stale products'], ['MS Id', 'Name', 'Category', 'Stock', 'Last used', 'Days idle']);
    for (const p of await this.analytics.staleProducts({ limit: 200 })) {
      rows.push([p.msProductId, p.name, p.category, p.stock, p.lastUsedAt, p.daysIdle]);
    }

    res
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="analytics-${new Date().toISOString().slice(0, 10)}.csv"`)
      .send(`\uFEFF${rows.map((row) => this.csvRow(row)).join('\n')}`);
  }

  private csvRow(row: unknown[]): string {
    return row.map((value) => this.csvValue(value)).join(',');
  }

  private csvValue(value: unknown): string {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }
}
