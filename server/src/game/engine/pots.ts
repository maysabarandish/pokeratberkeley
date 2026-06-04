import { Pot } from '@poker/shared';

export interface ContributorInfo {
  seatIndex: number;
  totalInvested: number; // total chips put in this hand across all streets
  folded: boolean;
}

export function buildPots(contributors: ContributorInfo[]): Pot[] {
  // Only players who actually put chips in
  const active = contributors.filter(c => c.totalInvested > 0);
  if (active.length === 0) return [];

  // Work with mutable remaining amounts
  type Entry = { seatIndex: number; remaining: number; folded: boolean };
  let remaining: Entry[] = active.map(c => ({
    seatIndex: c.seatIndex,
    remaining: c.totalInvested,
    folded: c.folded,
  }));

  const pots: Pot[] = [];

  while (remaining.some(r => r.remaining > 0)) {
    // Cap is the smallest non-zero remaining contribution
    const cap = Math.min(...remaining.filter(r => r.remaining > 0).map(r => r.remaining));

    let potAmount = 0;
    const eligibleSeatIndices: number[] = [];

    for (const r of remaining) {
      const contribution = Math.min(r.remaining, cap);
      potAmount += contribution;
      r.remaining -= contribution;

      // Eligible = contributed chips AND did not fold
      if (contribution > 0 && !r.folded) {
        eligibleSeatIndices.push(r.seatIndex);
      }
    }

    if (potAmount > 0) {
      pots.push({ amount: potAmount, eligibleSeatIndices });
    }

    // Remove players who have exhausted their contribution
    remaining = remaining.filter(r => r.remaining > 0);
  }

  return mergePots(pots);
}

function mergePots(pots: Pot[]): Pot[] {
  if (pots.length <= 1) return pots;
  const result: Pot[] = [];
  for (const pot of pots) {
    const last = result[result.length - 1];
    if (
      last &&
      last.eligibleSeatIndices.length === pot.eligibleSeatIndices.length &&
      last.eligibleSeatIndices.every((s, i) => s === pot.eligibleSeatIndices[i])
    ) {
      last.amount += pot.amount;
    } else {
      result.push({ ...pot, eligibleSeatIndices: [...pot.eligibleSeatIndices] });
    }
  }
  return result;
}

// Invariant check: sum of all pots must equal sum of all invested
export function assertPotsBalanced(pots: Pot[], contributors: ContributorInfo[]): void {
  const totalPots = pots.reduce((s, p) => s + p.amount, 0);
  const totalInvested = contributors.reduce((s, c) => s + c.totalInvested, 0);
  if (totalPots !== totalInvested) {
    throw new Error(`Pot imbalance: pots sum ${totalPots} !== invested sum ${totalInvested}`);
  }
}
