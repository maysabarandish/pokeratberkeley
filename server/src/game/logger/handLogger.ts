import prisma from '../../db';
import { ShowdownResult } from '@poker/shared';
import { SeatState } from '../GameTable';

export interface ActionLogEntry {
  handId: string;
  userId: string;
  street: string;
  actionType: string;
  amount: number;
  potBefore: number;
  potAfter: number;
  position: string;
}

export async function persistHand(
  tableId: string,
  handNumber: number,
  weekNumber: number,
  board: string[],
  potTotal: number,
  startedAt: Date,
  endedAt: Date,
  rngSeedHash: string,
  seats: SeatState[],
  showdownResults: ShowdownResult[]
): Promise<string> {
  const hand = await prisma.hand.create({
    data: {
      tableId,
      handNumber,
      weekNumber,
      board: JSON.stringify(board),
      potTotal,
      startedAt,
      endedAt,
      rngSeedHash,
    },
  });

  const activeSeatMap = new Map<string, SeatState>();
  for (const seat of seats) {
    if (seat.userId) activeSeatMap.set(seat.userId, seat);
  }

  // Determine results
  const wonMap = new Map<string, number>();
  for (const r of showdownResults) {
    wonMap.set(r.userId, r.amountWon);
  }

  await prisma.handPlayer.createMany({
    data: seats
      .filter(s => s.userId && s.totalInvested >= 0)
      .map(s => {
        const won = wonMap.get(s.userId!) || 0;
        const didShow = showdownResults.some(r => r.userId === s.userId && r.holeCards.length > 0);
        const showdownEntry = showdownResults.find(r => r.userId === s.userId);
        return {
          handId: hand.id,
          userId: s.userId!,
          position: s.isDealer ? 'BTN' : s.isSB ? 'SB' : s.isBB ? 'BB' : 'UTG',
          holeCards: JSON.stringify(s.holeCards),
          startingStack: s.totalInvested + s.stack - won,
          endingStack: s.stack,
          amountWon: won,
          showedCards: didShow,
          finalHandStr: showdownEntry?.handDescription || null,
          result: won > 0 ? 'won' : s.status === 'folded' ? 'folded' : 'lost',
        };
      }),
  });

  // Update hands_played in weekly progress
  const handsParticipants = seats.filter(s => s.userId);
  for (const seat of handsParticipants) {
    await prisma.weeklyStudentProgress.updateMany({
      where: { userId: seat.userId!, weekNumber },
      data: { handsPlayed: { increment: 1 } },
    });
  }

  return hand.id;
}

export async function persistAction(entry: ActionLogEntry): Promise<void> {
  await prisma.handAction.create({
    data: {
      handId: entry.handId,
      userId: entry.userId,
      street: entry.street,
      actionType: entry.actionType,
      amount: entry.amount,
      potBefore: entry.potBefore,
      potAfter: entry.potAfter,
      position: entry.position,
    },
  });
}
