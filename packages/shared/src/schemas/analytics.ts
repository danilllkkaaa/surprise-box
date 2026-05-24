import { z } from 'zod';

export const analyticsSummary = z.object({
  totalAssemblies: z.number().int(),
  totalRevenue: z.number(),
  totalCost: z.number(),
  totalProfit: z.number(),
  avgMarginPct: z.number(),
  availableAssembliesNow: z.number().int(),
});
export type AnalyticsSummary = z.infer<typeof analyticsSummary>;

export const byDayPoint = z.object({
  date: z.string(),
  count: z.number().int(),
  revenue: z.number(),
  profit: z.number(),
});
export type ByDayPoint = z.infer<typeof byDayPoint>;

export const byBoxPoint = z.object({
  boxId: z.string().uuid(),
  boxName: z.string(),
  count: z.number().int(),
  revenue: z.number(),
});
export type ByBoxPoint = z.infer<typeof byBoxPoint>;

export const turnoverPoint = z.object({
  categoryId: z.string().uuid(),
  categoryName: z.string(),
  unitsUsed: z.number().int(),
  unitsInStock: z.number().int(),
  turnoverRatio: z.number(),
});
export type TurnoverPoint = z.infer<typeof turnoverPoint>;

export const topProductRow = z.object({
  msProductId: z.string(),
  name: z.string(),
  category: z.string(),
  unitsUsed: z.number().int(),
  totalCost: z.number(),
  abcClass: z.enum(['A', 'B', 'C']).nullable(),
});
export type TopProductRow = z.infer<typeof topProductRow>;

export const staleProductRow = z.object({
  msProductId: z.string(),
  name: z.string(),
  category: z.string(),
  stock: z.number().int(),
  lastUsedAt: z.string().datetime().nullable(),
  daysIdle: z.number().int(),
});
export type StaleProductRow = z.infer<typeof staleProductRow>;

export const packerKpi = z.object({
  packerId: z.string().uuid(),
  packerName: z.string(),
  assembliesCount: z.number().int(),
  avgAssemblyTimeSec: z.number(),
  manualReplacementsPct: z.number(),
  cancellationsPct: z.number(),
});
export type PackerKpi = z.infer<typeof packerKpi>;

export const forecastResponse = z.object({
  daysLeftWeighted: z.number().int(),
  criticalProducts: z.array(z.object({
    msProductId: z.string(),
    name: z.string(),
    stock: z.number().int(),
    daysLeft: z.number(),
  })),
});
export type ForecastResponse = z.infer<typeof forecastResponse>;
