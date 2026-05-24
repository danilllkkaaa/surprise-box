import { describe, expect, it } from 'vitest';
import { createBoxSchema } from './box';
import { Gender } from '../enums';

describe('createBoxSchema', () => {
  it('requires slot budget shares to sum to 100%', () => {
    const result = createBoxSchema.safeParse({
      name: 'Test box',
      price: 10000,
      marginCoef: 1,
      gender: Gender.UNI,
      isActive: true,
      slots: [
        { categoryId: '550e8400-e29b-41d4-a716-446655440000', quantity: 1, budgetShare: 50, position: 0 },
        { categoryId: '550e8400-e29b-41d4-a716-446655440001', quantity: 1, budgetShare: 40, position: 1 },
      ],
    });

    expect(result.success).toBe(false);
  });
});
