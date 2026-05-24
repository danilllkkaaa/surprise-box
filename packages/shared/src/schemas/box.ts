import { z } from 'zod';
import { Gender } from '../enums';

export const slotSchema = z.object({
  id: z.string().uuid().optional(),
  categoryId: z.string().uuid(),
  quantity: z.number().int().min(1).max(50),
  budgetShare: z.number().min(0.1).max(100),
  position: z.number().int().min(0).default(0),
});
export type SlotInput = z.infer<typeof slotSchema>;

export const boxBaseSchema = z.object({
  name: z.string().min(1).max(120),
  price: z.number().positive().max(100_000_000),
  marginCoef: z.number().min(0).max(20).default(1.0),
  gender: z.nativeEnum(Gender),
  isActive: z.boolean().default(true),
  seasonFrom: z.string().datetime().nullable().optional(),
  seasonTo: z.string().datetime().nullable().optional(),
});

export const createBoxSchema = boxBaseSchema.extend({
  slots: z.array(slotSchema).min(1).max(20),
}).superRefine((data, ctx) => {
  const totalShare = data.slots.reduce((acc, s) => acc + s.budgetShare, 0);
  if (Math.abs(totalShare - 100) > 0.01) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Сумма долей слотов должна быть 100% (сейчас ${totalShare.toFixed(2)}%)`,
      path: ['slots'],
    });
  }
});
export type CreateBoxInput = z.infer<typeof createBoxSchema>;

export const updateBoxSchema = createBoxSchema;
export type UpdateBoxInput = z.infer<typeof updateBoxSchema>;

export const boxResponseSchema = boxBaseSchema.extend({
  id: z.string().uuid(),
  calculatedCost: z.number(),
  version: z.number().int(),
  slots: z.array(slotSchema.extend({
    id: z.string().uuid(),
    calculatedLimit: z.number(),
    categoryName: z.string(),
  })),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type BoxResponse = z.infer<typeof boxResponseSchema>;

export const settingsSchema = z.object({
  rotationSkipCount: z.number().int().min(0).max(50).default(5),
  prioritizeOldStock: z.boolean().default(false),
  reserveTtlMin: z.number().int().min(1).max(120).default(15),
  syncIntervalMin: z.number().int().min(1).max(60).default(5),
  offlineGraceMin: z.number().int().min(1).max(120).default(15),
});
export type SettingsInput = z.infer<typeof settingsSchema>;

export const calculateBoxCost = (price: number, marginCoef: number): number => {
  return price / (1 + marginCoef);
};

export const calculateSlotLimit = (boxCost: number, budgetShare: number): number => {
  return (boxCost * budgetShare) / 100;
};
