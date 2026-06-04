import { CardStr } from './cards';

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type TablePhase = 'waiting' | 'hand_in_progress' | 'between_hands';

export type SeatStatus =
  | 'active'
  | 'sitting_out'
  | 'folded'
  | 'all_in'
  | 'empty';

export interface Pot {
  amount: number;
  eligibleSeatIndices: number[];
}

export interface ClientSeatState {
  seatIndex: number;
  userId: string | null;
  displayName: string | null;
  stack: number;
  status: SeatStatus;
  currentBet: number;
  isDealer: boolean;
  isSB: boolean;
  isBB: boolean;
  isConnected: boolean;
  isSittingOut: boolean;
  holeCards?: CardStr[]; // only populated at showdown or for the seat owner
}

export interface ShowdownResult {
  seatIndex: number;
  userId: string;
  displayName: string;
  holeCards: CardStr[];
  handDescription: string;
  amountWon: number;
}

export interface ClientTableState {
  tableId: string;
  sessionId: string;
  phase: TablePhase;
  street: Street;
  handNumber: number;
  seats: ClientSeatState[];
  dealerSeatIndex: number;
  communityCards: CardStr[];
  pots: Pot[];
  totalPot: number;
  currentBetToCall: number;
  minRaiseAmount: number;
  actionOnSeatIndex: number;
  actionTimerStartedAt: number | null;
  actionTimerSeconds: number;
  myHoleCards: CardStr[] | null;
  myStack: number;
  mySeatIndex: number | null;
  lastShowdown: ShowdownResult[] | null;
  sessionWindowStart: number;
  sessionWindowEnd: number;
  tableLabel: string;
}
