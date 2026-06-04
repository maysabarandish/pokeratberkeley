import { CardStr } from '@poker/shared';

// pokersolver uses "Ace" style, we use "A", "K" etc.
// Map our card format to pokersolver format
// pokersolver expects: "As", "Kh", "Tc", "2d" — same format we use.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Hand: PokerHand } = require('pokersolver');

export interface HandResult {
  description: string; // e.g. "Full House, Aces full of Kings"
  rank: number;        // higher = better
  cards: CardStr[];    // best 5 cards
}

export function evaluateBestHand(sevenCards: CardStr[]): HandResult {
  const hand = PokerHand.solve(sevenCards);
  return {
    description: hand.descr,
    rank: hand.rank,
    cards: hand.cards.map((c: any) => c.toString() as CardStr),
  };
}

// Compare two HandResults: positive = a wins, negative = b wins, 0 = tie
export function compareHands(a: HandResult, b: HandResult): number {
  return PokerHand.winners([
    PokerHand.solve(a.cards),
    PokerHand.solve(b.cards),
  ]).length === 1
    ? (PokerHand.winners([PokerHand.solve(a.cards), PokerHand.solve(b.cards)])[0] === PokerHand.solve(a.cards) ? 1 : -1)
    : 0;
}

export interface ShowdownEntry {
  seatIndex: number;
  userId: string;
  displayName: string;
  holeCards: CardStr[];
  allCards: CardStr[]; // hole + community
}

export interface ShowdownWinner {
  seatIndex: number;
  userId: string;
  displayName: string;
  holeCards: CardStr[];
  handDescription: string;
  potShare: number;
}

export function determineWinners(
  entries: ShowdownEntry[],
  potAmount: number
): ShowdownWinner[] {
  if (entries.length === 0) return [];
  if (entries.length === 1) {
    const e = entries[0];
    const result = evaluateBestHand(e.allCards);
    return [{
      seatIndex: e.seatIndex,
      userId: e.userId,
      displayName: e.displayName,
      holeCards: e.holeCards,
      handDescription: result.description,
      potShare: potAmount,
    }];
  }

  const solved = entries.map(e => ({
    entry: e,
    hand: PokerHand.solve(e.allCards),
  }));

  const winnerHands: any[] = PokerHand.winners(solved.map((s: any) => s.hand));

  const winnerEntries = solved.filter((s: any) => winnerHands.includes(s.hand));
  const sharePerWinner = Math.floor(potAmount / winnerEntries.length);
  const remainder = potAmount - sharePerWinner * winnerEntries.length;

  return winnerEntries.map((w: any, i: number) => ({
    seatIndex: w.entry.seatIndex,
    userId: w.entry.userId,
    displayName: w.entry.displayName,
    holeCards: w.entry.holeCards,
    handDescription: w.hand.descr,
    potShare: sharePerWinner + (i === 0 ? remainder : 0), // give remainder to first winner
  }));
}
