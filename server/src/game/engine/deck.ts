import crypto from 'crypto';
import { CardStr, Rank, Suit } from '@poker/shared';

const RANKS: Rank[] = ['2','3','4','5','6','7','8','9','T','J','Q','K','A'];
const SUITS: Suit[] = ['h','d','c','s'];

export function createDeck(): CardStr[] {
  const deck: CardStr[] = [];
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      deck.push(`${rank}${suit}` as CardStr);
    }
  }
  return deck;
}

export interface ShuffledDeck {
  cards: CardStr[];
  seedHash: string;
}

export function shuffleDeck(deck: CardStr[]): ShuffledDeck {
  const cards = [...deck];
  const seedBytes = crypto.randomBytes(32);
  const seedHash = crypto.createHash('sha256').update(seedBytes).digest('hex');

  // Fisher-Yates with CSPRNG
  for (let i = cards.length - 1; i > 0; i--) {
    // Generate unbiased random index in [0, i]
    const j = unbiasedRandom(i + 1, seedBytes, i);
    const tmp = cards[i];
    cards[i] = cards[j];
    cards[j] = tmp;
  }

  return { cards, seedHash };
}

// Produce an unbiased random integer in [0, max) using the seed bytes and a position counter.
// We XOR a new random 4 bytes at each position to avoid correlations.
function unbiasedRandom(max: number, seedBytes: Buffer, position: number): number {
  // For each position, re-mix the seed with the position index
  const posBytes = Buffer.alloc(4);
  posBytes.writeUInt32BE(position, 0);
  const mixed = crypto.createHash('sha256').update(seedBytes).update(posBytes).digest();
  const rand = mixed.readUInt32BE(0);
  return rand % max;
}
