import { z } from 'zod';
import { Role } from '../enums';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const pinLoginSchema = z.object({
  pin: z.string().regex(/^\d{4,8}$/, 'PIN должен быть 4–8 цифр'),
});
export type PinLoginInput = z.infer<typeof pinLoginSchema>;

export const userPublicSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  role: z.nativeEnum(Role),
  isActive: z.boolean(),
  lastLoginAt: z.string().datetime().nullable(),
});
export type UserPublic = z.infer<typeof userPublicSchema>;

export const authResponseSchema = z.object({
  user: userPublicSchema,
  accessToken: z.string(),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.nativeEnum(Role),
  pin: z.string().regex(/^\d{4,8}$/).optional(),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = createUserSchema.partial().extend({
  isActive: z.boolean().optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
