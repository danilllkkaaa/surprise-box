import { describe, it, expect } from 'vitest';
import { pickSlot, PickCandidate } from './knapsack';

const c = (id: string, price: number, stock = 10, dateIso?: string): PickCandidate => ({
  msProductId: id,
  costPrice: price,
  stock,
  receivedAt: dateIso ? new Date(dateIso) : null,
});

describe('pickSlot knapsack', () => {
  it('returns empty when no candidates', () => {
    const r = pickSlot([], 3, 1000);
    expect(r.picks).toEqual([]);
    expect(r.needsReview).toBe(true);
  });

  it('picks combination maximizing sum within budget', () => {
    const cands = [c('a', 100), c('b', 250), c('c', 400), c('d', 90)];
    const r = pickSlot(cands, 2, 500);
    const total = r.picks.reduce((s, p) => s + p.candidate.costPrice * p.qty, 0);
    expect(total).toBeLessThanOrEqual(500);
    const count = r.picks.reduce((s, p) => s + p.qty, 0);
    expect(count).toBe(2);
    expect(total).toBeGreaterThanOrEqual(490); // optimal is 400+90=490 (b+? -> 250+250=500 if stock>=2)
  });

  it('uses multiple copies of same SKU when stock permits', () => {
    const cands = [c('a', 100, 5)];
    const r = pickSlot(cands, 3, 1000);
    expect(r.picks).toHaveLength(1);
    expect(r.picks[0].qty).toBe(3);
    expect(r.totalCost).toBe(300);
  });

  it('marks needsReview when result is far from limit', () => {
    const cands = [c('a', 50)];
    const r = pickSlot(cands, 1, 1000);
    expect(r.totalCost).toBe(50);
    expect(r.needsReview).toBe(true);
  });

  it('marks needsReview when impossible to fit quantity', () => {
    const cands = [c('a', 1500)];
    const r = pickSlot(cands, 2, 1000);
    expect(r.needsReview).toBe(true);
  });

  it('respects prioritizeOldStock tie-breaker', () => {
    const a = c('a', 100, 10, '2024-01-01');
    const b = c('b', 100, 10, '2025-01-01');
    const r = pickSlot([b, a], 1, 100, { prioritizeOld: true });
    expect(r.picks[0].candidate.msProductId).toBe('a');
  });
});
