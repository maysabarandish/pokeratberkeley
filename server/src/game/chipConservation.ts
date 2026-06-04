import prisma from '../db';
import { gameManager } from './GameManager';

let lastKnownTotal: number | null = null;

export async function checkChipConservation(context: string): Promise<void> {
  try {
    const students = await prisma.user.findMany({
      where: { accountType: 'enrolled_student' },
      select: { chipBalance: true },
    });
    const totalInAccounts = students.reduce((sum, s) => sum + s.chipBalance, 0);
    const totalInPlay = gameManager.getAllTables().reduce((sum, t) => sum + t.getTotalChipsInPlay(), 0);
    const total = totalInAccounts + totalInPlay;

    if (lastKnownTotal === null) {
      lastKnownTotal = total;
      console.log(`[chips] Club balance initialized: ${total} (${totalInAccounts} in accounts, ${totalInPlay} in play)`);
      return;
    }

    if (total !== lastKnownTotal) {
      console.warn(
        `[chips] CONSERVATION VIOLATION after ${context}: ` +
        `expected ${lastKnownTotal}, got ${total} (delta: ${total - lastKnownTotal}). ` +
        `${totalInAccounts} in accounts, ${totalInPlay} in play.`
      );
      lastKnownTotal = total;
    }
  } catch (err) {
    console.error('[chips] conservation check failed:', err);
  }
}

// Call this when chips are intentionally injected into the pool (e.g. a staff-approved top-up).
// This is NOT a violation — it's a deliberate expansion of the club balance.
export function expandClubBalance(amount: number): void {
  if (lastKnownTotal !== null) {
    lastKnownTotal += amount;
    console.log(`[chips] Club balance expanded by ${amount} → new expected total: ${lastKnownTotal}`);
  }
  // If still null the next checkChipConservation call will initialize including the new chips.
}

export async function getChipSummary(): Promise<{
  totalInAccounts: number;
  totalInPlay: number;
  grandTotal: number;
  studentCount: number;
}> {
  const students = await prisma.user.findMany({
    where: { accountType: 'enrolled_student' },
    select: { chipBalance: true },
  });
  const totalInAccounts = students.reduce((sum, s) => sum + s.chipBalance, 0);
  const totalInPlay = gameManager.getAllTables().reduce((sum, t) => sum + t.getTotalChipsInPlay(), 0);
  return {
    totalInAccounts,
    totalInPlay,
    grandTotal: totalInAccounts + totalInPlay,
    studentCount: students.length,
  };
}
