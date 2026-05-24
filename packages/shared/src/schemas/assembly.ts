import { z } from 'zod';
import { AssemblyStatus, CancelReason, MissingReason } from '../enums';

export const createAssemblySchema = z.object({
  boxId: z.string().uuid(),
});
export type CreateAssemblyInput = z.infer<typeof createAssemblySchema>;

export const replaceSlotSchema = z.object({
  slotId: z.string().uuid(),
  productIds: z.array(z.string().uuid()).min(1).max(50),
});
export type ReplaceSlotInput = z.infer<typeof replaceSlotSchema>;

export const markMissingSchema = z.object({
  itemId: z.string().uuid(),
  reason: z.nativeEnum(MissingReason),
  note: z.string().max(500).optional(),
});
export type MarkMissingInput = z.infer<typeof markMissingSchema>;

export const cancelAssemblySchema = z.object({
  reason: z.nativeEnum(CancelReason),
  note: z.string().max(500).optional(),
});
export type CancelAssemblyInput = z.infer<typeof cancelAssemblySchema>;

export const assemblyItemSchema = z.object({
  id: z.string().uuid(),
  slotId: z.string().uuid(),
  msProductId: z.string(),
  name: z.string(),
  imageUrl: z.string().nullable(),
  costPrice: z.number(),
  qty: z.number().int().positive(),
  wasManualReplacement: z.boolean(),
  replacedReason: z.string().nullable().optional(),
});
export type AssemblyItemView = z.infer<typeof assemblyItemSchema>;

export const assemblySlotView = z.object({
  slotId: z.string().uuid(),
  categoryId: z.string().uuid(),
  categoryName: z.string(),
  quantity: z.number().int(),
  limit: z.number(),
  factCost: z.number(),
  needsReview: z.boolean(),
  items: z.array(assemblyItemSchema),
});
export type AssemblySlotView = z.infer<typeof assemblySlotView>;

export const assemblyResponseSchema = z.object({
  id: z.string().uuid(),
  status: z.nativeEnum(AssemblyStatus),
  boxId: z.string().uuid(),
  boxName: z.string(),
  boxPrice: z.number(),
  packerId: z.string().uuid().nullable(),
  packerName: z.string().nullable(),
  planCost: z.number(),
  factCost: z.number(),
  marginPct: z.number(),
  slots: z.array(assemblySlotView),
  msOrderId: z.string().nullable(),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
  expiresAt: z.string().datetime().nullable(),
});
export type AssemblyResponse = z.infer<typeof assemblyResponseSchema>;
