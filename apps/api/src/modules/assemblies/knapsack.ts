/**
 * Bounded knapsack for slot picking.
 *
 * Goal: pick exactly `slotQuantity` items, sum of cost prices ≤ limit, MAXIMIZING sum.
 * Each candidate has stock; we may pick up to min(stock, slotQuantity) copies of one SKU.
 *
 * Tie-breakers (cost equal):
 *  - if prioritizeOld → prefer earlier receivedAt
 *  - else → prefer larger stock (balance load)
 *
 * Returns indexes + their counts into the candidates array.
 */

export interface PickCandidate {
  msProductId: string;
  costPrice: number; // tenge
  stock: number;
  receivedAt: Date | null;
}

export interface PickResult {
  picks: Array<{ candidate: PickCandidate; qty: number }>;
  totalCost: number;
  needsReview: boolean;
}

/**
 * Bounded knapsack with item count constraint.
 *
 * State: dp[k][b] = best (max) value using exactly k items, budget index b.
 *        choice[k][b] = (candidate idx, qty taken at this step) for reconstruction.
 *
 * Cost is discretized in tiyn (×100) to keep ints.
 */
export function pickSlot(
  candidates: PickCandidate[],
  slotQuantity: number,
  limitTenge: number,
  opts: { prioritizeOld?: boolean; needsReviewThreshold?: number } = {},
): PickResult {
  const { prioritizeOld = false, needsReviewThreshold = 0.95 } = opts;

  if (candidates.length === 0 || slotQuantity <= 0) {
    return { picks: [], totalCost: 0, needsReview: true };
  }

  // Sort for stable tie-breaker preference (first encountered wins when equal)
  const sorted = [...candidates].sort((a, b) => {
    if (prioritizeOld) {
      const ta = a.receivedAt?.getTime() ?? Infinity;
      const tb = b.receivedAt?.getTime() ?? Infinity;
      if (ta !== tb) return ta - tb;
    } else {
      if (a.stock !== b.stock) return b.stock - a.stock;
    }
    return b.costPrice - a.costPrice;
  });

  const SCALE = 100;
  const cap = Math.floor(limitTenge * SCALE);
  const Q = slotQuantity;

  interface State {
    sum: number;
    candidate?: PickCandidate;
    prev?: State;
  }

  // Sparse DP: states[k] contains reachable sums for exactly k items.
  // Equal sums keep the first path, so the sorted candidate order is the tie-breaker.
  const states: Array<Map<number, State>> = Array.from({ length: Q + 1 }, () => new Map());
  states[0].set(0, { sum: 0 });

  for (const candidate of sorted) {
    const cost = Math.round(candidate.costPrice * SCALE);
    const maxCopies = Math.min(candidate.stock, Q);
    for (let copy = 0; copy < maxCopies; copy += 1) {
      for (let k = Q - 1; k >= 0; k -= 1) {
        if (states[k].size === 0) continue;
        const snapshot = Array.from(states[k].values());
        for (const prev of snapshot) {
          const nextSum = prev.sum + cost;
          if (nextSum > cap || states[k + 1].has(nextSum)) continue;
          states[k + 1].set(nextSum, { sum: nextSum, candidate, prev });
        }
      }
    }
  }

  let best: State | null = null;
  for (const state of states[Q].values()) {
    if (!best || state.sum > best.sum) best = state;
  }

  if (!best) {
    // Cannot fit slotQuantity items in budget — needsReview
    return { picks: [], totalCost: 0, needsReview: true };
  }

  // Reconstruct
  const grouped = new Map<string, { candidate: PickCandidate; qty: number }>();
  let cursor: State | undefined = best;
  while (cursor?.candidate) {
    const key = cursor.candidate.msProductId;
    const current = grouped.get(key) ?? { candidate: cursor.candidate, qty: 0 };
    current.qty += 1;
    grouped.set(key, current);
    cursor = cursor.prev;
  }
  const picks = Array.from(grouped.values()).sort((a, b) => {
    const ia = sorted.findIndex((c) => c.msProductId === a.candidate.msProductId);
    const ib = sorted.findIndex((c) => c.msProductId === b.candidate.msProductId);
    return ia - ib;
  });

  const totalCost = best.sum / SCALE;
  const needsReview = totalCost < limitTenge * needsReviewThreshold;

  return { picks, totalCost, needsReview };
}
