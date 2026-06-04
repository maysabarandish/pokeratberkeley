import { EventEmitter } from 'events';
import { CardStr, Street, TablePhase, SeatStatus, Pot, ClientTableState, ClientSeatState, ShowdownResult, ActionType, ACTION_TIMER_SECONDS, BIG_BLIND, SMALL_BLIND, BUYIN_CHIPS } from '@poker/shared';
import { createDeck, shuffleDeck } from './engine/deck';
import { buildPots, ContributorInfo } from './engine/pots';
import { determineWinners, ShowdownEntry } from './engine/evaluator';

export interface SeatState {
  seatIndex: number;
  userId: string | null;
  displayName: string | null;
  stack: number;
  status: SeatStatus;
  holeCards: CardStr[];
  currentBet: number;      // chips put in this betting round
  totalInvested: number;   // total across all streets this hand
  isDealer: boolean;
  isSB: boolean;
  isBB: boolean;
  hasActedThisRound: boolean;
  isConnected: boolean;
  isSittingOut: boolean;
  socketId: string | null;
}

interface GameState {
  phase: TablePhase;
  street: Street;
  handNumber: number;
  dealerSeatIndex: number;
  sbSeatIndex: number;
  bbSeatIndex: number;
  actionOnSeatIndex: number;
  communityCards: CardStr[];
  pots: Pot[];
  totalPot: number;
  currentBetToCall: number;
  minRaiseAmount: number;
  deckCards: CardStr[];
  deckIndex: number;
  lastRaiseAmount: number;
  rngSeedHash: string;
  lastShowdown: ShowdownResult[] | null;
  handStartedAt: Date | null;
  allInRunOut: boolean;
}

export interface TableConfig {
  tableId: string;
  sessionId: string;
  tableLabel: string;
  maxSeats: number;
  smallBlind: number;
  bigBlind: number;
  buyinChips: number;
  actionTimerSeconds: number;
  sessionWindowStart: number; // UTC ms
  sessionWindowEnd: number;   // UTC ms
  weekNumber: number;
}

export class GameTable extends EventEmitter {
  readonly config: TableConfig;
  seats: SeatState[];
  private state: GameState;
  private actionTimer: NodeJS.Timeout | null = null;
  private actionTimerStartedAt: number | null = null;
  private betweenHandsTimer: NodeJS.Timeout | null = null;

  constructor(config: TableConfig) {
    super();
    this.config = config;
    this.seats = Array.from({ length: config.maxSeats }, (_, i) => ({
      seatIndex: i,
      userId: null,
      displayName: null,
      stack: 0,
      status: 'empty' as SeatStatus,
      holeCards: [],
      currentBet: 0,
      totalInvested: 0,
      isDealer: false,
      isSB: false,
      isBB: false,
      hasActedThisRound: false,
      isConnected: false,
      isSittingOut: false,
      socketId: null,
    }));
    this.state = {
      phase: 'waiting',
      street: 'preflop',
      handNumber: 0,
      dealerSeatIndex: -1,
      sbSeatIndex: -1,
      bbSeatIndex: -1,
      actionOnSeatIndex: -1,
      communityCards: [],
      pots: [],
      totalPot: 0,
      currentBetToCall: 0,
      minRaiseAmount: config.bigBlind,
      deckCards: [],
      deckIndex: 0,
      lastRaiseAmount: config.bigBlind,
      rngSeedHash: '',
      lastShowdown: null,
      handStartedAt: null,
      allInRunOut: false,
    };
  }

  // ─── SEAT MANAGEMENT ─────────────────────────────────────────────────────

  sitDown(userId: string, displayName: string, socketId: string): { success: boolean; error?: string; seatIndex?: number } {
    if (this.seats.some(s => s.userId === userId)) {
      return { success: false, error: 'Already seated' };
    }
    const emptySeat = this.seats.find(s => s.status === 'empty');
    if (!emptySeat) {
      return { success: false, error: 'No seats available' };
    }
    emptySeat.userId = userId;
    emptySeat.displayName = displayName;
    emptySeat.stack = this.config.buyinChips;
    emptySeat.status = 'active';
    emptySeat.holeCards = [];
    emptySeat.currentBet = 0;
    emptySeat.totalInvested = 0;
    emptySeat.isConnected = true;
    emptySeat.isSittingOut = false;
    emptySeat.socketId = socketId;

    this.emit('seat_change', emptySeat.seatIndex);
    this.emit('attendance_start', userId);
    this.maybeStartHand();
    return { success: true, seatIndex: emptySeat.seatIndex };
  }

  standUp(userId: string): boolean {
    const seat = this.getSeatByUser(userId);
    if (!seat) return false;
    if (this.state.phase === 'hand_in_progress') {
      // Force fold if in hand
      const inHand = seat.status === 'active' || seat.status === 'all_in';
      if (inHand && seat.status === 'active') {
        this.applyFold(seat.seatIndex);
      }
    }
    this.emit('attendance_stop', userId);
    seat.userId = null;
    seat.displayName = null;
    seat.stack = 0;
    seat.status = 'empty';
    seat.holeCards = [];
    seat.isConnected = false;
    seat.isSittingOut = false;
    seat.socketId = null;
    this.emit('seat_change', seat.seatIndex);
    return true;
  }

  sitOut(userId: string): boolean {
    const seat = this.getSeatByUser(userId);
    if (!seat || seat.status === 'empty') return false;
    seat.isSittingOut = true;
    this.emit('attendance_stop', userId);
    this.emit('seat_change', seat.seatIndex);
    return true;
  }

  returnFromSitOut(userId: string): boolean {
    const seat = this.getSeatByUser(userId);
    if (!seat || seat.status === 'empty') return false;
    seat.isSittingOut = false;
    if (seat.status === 'sitting_out') seat.status = 'active';
    this.emit('attendance_start', userId);
    this.emit('seat_change', seat.seatIndex);
    this.maybeStartHand();
    return true;
  }

  reconnect(userId: string, socketId: string): boolean {
    const seat = this.getSeatByUser(userId);
    if (!seat) return false;
    seat.isConnected = true;
    seat.socketId = socketId;
    if (!seat.isSittingOut) this.emit('attendance_start', userId);
    this.emit('seat_change', seat.seatIndex);
    return true;
  }

  disconnect(userId: string): void {
    const seat = this.getSeatByUser(userId);
    if (!seat) return;
    seat.isConnected = false;
    this.emit('attendance_stop', userId);
    this.emit('seat_change', seat.seatIndex);
  }

  reload(userId: string): { success: boolean; error?: string; cost?: number } {
    if (this.state.phase === 'hand_in_progress') {
      return { success: false, error: 'Cannot reload during a hand' };
    }
    const seat = this.getSeatByUser(userId);
    if (!seat || seat.status === 'empty') {
      return { success: false, error: 'Not seated' };
    }
    if (seat.stack >= this.config.buyinChips) {
      return { success: false, error: 'Stack is already at or above buy-in amount' };
    }
    const cost = this.config.buyinChips - seat.stack;
    seat.stack = this.config.buyinChips;
    this.emit('reload', userId, cost);
    this.emit('seat_change', seat.seatIndex);
    this.maybeStartHand();
    return { success: true, cost };
  }

  // ─── HAND FLOW ───────────────────────────────────────────────────────────

  private maybeStartHand() {
    if (this.state.phase !== 'waiting' && this.state.phase !== 'between_hands') return;
    const eligible = this.getEligiblePlayers();
    if (eligible.length >= 2) {
      if (this.betweenHandsTimer) clearTimeout(this.betweenHandsTimer);
      this.betweenHandsTimer = setTimeout(() => this.startHand(), 2000);
    }
  }

  private startHand() {
    if (this.state.phase === 'hand_in_progress') return;
    // Check session window — but we still start; attendance logic is separate
    const eligible = this.getEligiblePlayers();
    if (eligible.length < 2) {
      this.state.phase = 'waiting';
      this.emit('state_changed');
      return;
    }

    this.state.handNumber++;
    this.state.lastShowdown = null;
    this.state.handStartedAt = new Date();
    this.state.allInRunOut = false;

    // Reset per-hand seat fields
    for (const seat of this.seats) {
      seat.holeCards = [];
      seat.currentBet = 0;
      seat.totalInvested = 0;
      seat.hasActedThisRound = false;
      seat.isDealer = false;
      seat.isSB = false;
      seat.isBB = false;
      if (seat.status !== 'empty' && !seat.isSittingOut) {
        seat.status = 'active';
      }
    }

    // Move dealer button
    this.moveDealerButton(eligible);

    // Post blinds
    this.postBlinds();

    // Shuffle and deal
    const { cards, seedHash } = shuffleDeck(createDeck());
    this.state.deckCards = cards;
    this.state.deckIndex = 0;
    this.state.rngSeedHash = seedHash;

    this.dealHoleCards();

    this.state.phase = 'hand_in_progress';
    this.state.street = 'preflop';
    this.state.communityCards = [];
    this.state.pots = [];
    this.state.totalPot = 0;

    // Blinds stay in currentBet as live bets — NOT swept into the pot yet.
    // collectBetsIntoPot is called at the end of the preflop betting round just
    // like every other street. This keeps blind credit intact for SB (toCall = 1
    // not 2) and lets BB check their option (currentBet === bigBlind).

    // Preflop: action starts left of BB
    this.state.actionOnSeatIndex = this.getNextActiveSeat(this.state.bbSeatIndex);
    this.state.currentBetToCall = this.config.bigBlind;
    this.state.minRaiseAmount = this.config.bigBlind;
    this.state.lastRaiseAmount = this.config.bigBlind;

    // Nobody has voluntarily acted yet; hasActedThisRound stays false for everyone.
    for (const seat of this.seats) {
      seat.hasActedThisRound = false;
    }

    this.emit('hand_started', this.state.handNumber, this.state.rngSeedHash);
    this.emit('state_changed');
    this.startActionTimer();
  }

  private moveDealerButton(eligible: SeatState[]) {
    if (this.state.dealerSeatIndex === -1) {
      this.state.dealerSeatIndex = eligible[0].seatIndex;
    } else {
      // Find current dealer in eligible list and advance
      const idx = eligible.findIndex(s => s.seatIndex > this.state.dealerSeatIndex);
      this.state.dealerSeatIndex = (idx === -1 ? eligible[0] : eligible[idx]).seatIndex;
    }
    this.seats[this.state.dealerSeatIndex].isDealer = true;

    // Heads-up: dealer is SB
    if (eligible.length === 2) {
      this.state.sbSeatIndex = this.state.dealerSeatIndex;
      this.state.bbSeatIndex = eligible.find(s => s.seatIndex !== this.state.dealerSeatIndex)!.seatIndex;
    } else {
      this.state.sbSeatIndex = this.getNextActiveSeat(this.state.dealerSeatIndex);
      this.state.bbSeatIndex = this.getNextActiveSeat(this.state.sbSeatIndex);
    }
    this.seats[this.state.sbSeatIndex].isSB = true;
    this.seats[this.state.bbSeatIndex].isBB = true;
  }

  private postBlinds() {
    const sb = this.seats[this.state.sbSeatIndex];
    const bb = this.seats[this.state.bbSeatIndex];

    const sbAmount = Math.min(this.config.smallBlind, sb.stack);
    const bbAmount = Math.min(this.config.bigBlind, bb.stack);

    sb.stack -= sbAmount;
    sb.currentBet = sbAmount;
    sb.totalInvested = sbAmount;
    if (sb.stack === 0) sb.status = 'all_in';

    bb.stack -= bbAmount;
    bb.currentBet = bbAmount;
    bb.totalInvested = bbAmount;
    if (bb.stack === 0) bb.status = 'all_in';
  }

  private dealHoleCards() {
    const eligible = this.getEligiblePlayers();
    for (let round = 0; round < 2; round++) {
      for (const seat of eligible) {
        seat.holeCards.push(this.state.deckCards[this.state.deckIndex++]);
      }
    }
  }

  private dealCommunityCards(count: number) {
    for (let i = 0; i < count; i++) {
      this.state.communityCards.push(this.state.deckCards[this.state.deckIndex++]);
    }
  }

  // ─── ACTIONS ─────────────────────────────────────────────────────────────

  handleAction(userId: string, action: ActionType, amount?: number): { success: boolean; error?: string } {
    if (this.state.phase !== 'hand_in_progress') {
      return { success: false, error: 'No hand in progress' };
    }
    const seat = this.getSeatByUser(userId);
    if (!seat) return { success: false, error: 'Not seated' };
    if (seat.seatIndex !== this.state.actionOnSeatIndex) {
      return { success: false, error: 'Not your turn' };
    }
    if (seat.status !== 'active') {
      return { success: false, error: 'Cannot act in current status' };
    }

    const result = this.validateAndApply(seat, action, amount);
    if (!result.success) return result;

    this.clearActionTimer();
    seat.hasActedThisRound = true;

    this.emit('action_taken', {
      userId,
      action,
      amount: amount || 0,
      street: this.state.street,
      pot: this.state.totalPot,
      seatIndex: seat.seatIndex,
      position: this.getPosition(seat.seatIndex),
    });

    this.advanceAction();
    return { success: true };
  }

  private validateAndApply(seat: SeatState, action: ActionType, amount?: number): { success: boolean; error?: string } {
    const toCall = this.state.currentBetToCall - seat.currentBet;

    switch (action) {
      case 'fold':
        this.applyFold(seat.seatIndex);
        return { success: true };

      case 'check':
        if (toCall > 0) return { success: false, error: 'Cannot check, there is a bet to call' };
        // no stack change
        return { success: true };

      case 'call': {
        const callAmt = Math.min(toCall, seat.stack);
        seat.stack -= callAmt;
        seat.currentBet += callAmt;
        seat.totalInvested += callAmt;
        if (seat.stack === 0) seat.status = 'all_in';
        return { success: true };
      }

      case 'bet': {
        if (toCall > 0) return { success: false, error: 'Cannot bet, use raise' };
        if (!amount || amount < this.state.minRaiseAmount) {
          return { success: false, error: `Minimum bet is ${this.state.minRaiseAmount}` };
        }
        if (amount > seat.stack) return { success: false, error: 'Not enough chips' };
        this.state.lastRaiseAmount = amount;
        this.state.minRaiseAmount = amount;
        this.state.currentBetToCall = amount;
        seat.stack -= amount;
        seat.currentBet = amount;
        seat.totalInvested += amount;
        if (seat.stack === 0) seat.status = 'all_in';
        this.resetActedFlags(seat.seatIndex);
        return { success: true };
      }

      case 'raise': {
        if (!amount) return { success: false, error: 'Raise amount required' };
        const totalRaiseAmount = amount; // total bet (not additional), e.g. raise to 20
        const additionalAmount = totalRaiseAmount - seat.currentBet;
        if (additionalAmount <= 0) return { success: false, error: 'Invalid raise amount' };
        const minTotal = this.state.currentBetToCall + this.state.lastRaiseAmount;
        if (totalRaiseAmount < minTotal && additionalAmount < seat.stack) {
          return { success: false, error: `Minimum raise to ${minTotal}` };
        }
        if (additionalAmount > seat.stack) return { success: false, error: 'Not enough chips' };
        const raiseIncrement = totalRaiseAmount - this.state.currentBetToCall;
        this.state.lastRaiseAmount = raiseIncrement;
        this.state.minRaiseAmount = raiseIncrement;
        this.state.currentBetToCall = totalRaiseAmount;
        seat.stack -= additionalAmount;
        seat.currentBet = totalRaiseAmount;
        seat.totalInvested += additionalAmount;
        if (seat.stack === 0) seat.status = 'all_in';
        this.resetActedFlags(seat.seatIndex);
        return { success: true };
      }

      case 'allin': {
        const allInAmount = seat.stack;
        const newBet = seat.currentBet + allInAmount;
        if (newBet > this.state.currentBetToCall) {
          const raiseIncrement = newBet - this.state.currentBetToCall;
          this.state.lastRaiseAmount = raiseIncrement;
          this.state.minRaiseAmount = raiseIncrement;
          this.state.currentBetToCall = newBet;
          this.resetActedFlags(seat.seatIndex);
        }
        seat.totalInvested += allInAmount;
        seat.currentBet = newBet;
        seat.stack = 0;
        seat.status = 'all_in';
        return { success: true };
      }

      default:
        return { success: false, error: 'Unknown action' };
    }
  }

  private applyFold(seatIndex: number) {
    const seat = this.seats[seatIndex];
    seat.status = 'folded';
    seat.holeCards = []; // clear hole cards so they can't be leaked
  }

  private resetActedFlags(excludeSeatIndex: number) {
    // When a bet/raise is made, everyone else must act again
    for (const seat of this.seats) {
      if (seat.seatIndex !== excludeSeatIndex && seat.status === 'active') {
        seat.hasActedThisRound = false;
      }
    }
  }

  private advanceAction() {
    // Check for hand-over conditions
    const activePlayers = this.seats.filter(s => s.status === 'active' || s.status === 'all_in');
    const stillInHand = this.seats.filter(s => s.status !== 'empty' && s.status !== 'folded' && s.status !== 'sitting_out');

    // Everyone folded to one player
    if (stillInHand.length === 1) {
      this.awardPotToLastPlayer(stillInHand[0]);
      return;
    }

    // All remaining active players are all-in — no more betting
    const canBet = this.seats.filter(s => s.status === 'active' && s.stack > 0);
    const bettingRoundOver = this.isBettingRoundComplete();

    if (bettingRoundOver || canBet.length === 0) {
      this.collectBetsIntoPot();
      this.advanceStreet();
      return;
    }

    // Find next active player
    const nextSeat = this.getNextActiveSeat(this.state.actionOnSeatIndex);
    this.state.actionOnSeatIndex = nextSeat;
    this.emit('state_changed');
    this.startActionTimer();
  }

  private isBettingRoundComplete(): boolean {
    const active = this.seats.filter(s => s.status === 'active' && s.stack > 0);
    if (active.length === 0) return true;

    // Every active player must have acted this round AND matched the current bet
    for (const seat of active) {
      if (!seat.hasActedThisRound) return false;
      if (seat.currentBet < this.state.currentBetToCall && seat.stack > 0) return false;
    }
    return true;
  }

  private collectBetsIntoPot() {
    const contributors: ContributorInfo[] = this.seats
      .filter(s => s.totalInvested > 0)
      .map(s => ({ seatIndex: s.seatIndex, totalInvested: s.totalInvested, folded: s.status === 'folded' }));

    const pots = buildPots(contributors);
    const total = pots.reduce((s, p) => s + p.amount, 0);

    this.state.pots = pots;
    this.state.totalPot = total;

    // Reset current bets
    for (const seat of this.seats) {
      seat.currentBet = 0;
    }
  }

  private advanceStreet() {
    const stillIn = this.seats.filter(s => s.status === 'active' || s.status === 'all_in');

    // If only one player can still contest (or all-in run-out), go to showdown
    const canAct = stillIn.filter(s => s.status === 'active' && s.stack > 0);

    switch (this.state.street) {
      case 'preflop':
        this.state.street = 'flop';
        this.dealCommunityCards(3);
        break;
      case 'flop':
        this.state.street = 'turn';
        this.dealCommunityCards(1);
        break;
      case 'turn':
        this.state.street = 'river';
        this.dealCommunityCards(1);
        break;
      case 'river':
        this.runShowdown();
        return;
      default:
        return;
    }

    // Reset for new street
    for (const seat of this.seats) {
      seat.currentBet = 0;
      seat.hasActedThisRound = false;
    }
    this.state.currentBetToCall = 0;
    this.state.minRaiseAmount = this.config.bigBlind;
    this.state.lastRaiseAmount = this.config.bigBlind;

    if (canAct.length === 0) {
      // All players all-in — reveal cards immediately and run out the board
      this.state.allInRunOut = true;
      this.emit('state_changed');
      setTimeout(() => this.advanceStreet(), 1500);
      return;
    }

    // Post-flop: first active player left of dealer acts first
    this.state.actionOnSeatIndex = this.getFirstPostFlopSeat();
    this.emit('state_changed');
    this.startActionTimer();
  }

  private runShowdown() {
    this.state.street = 'showdown';
    this.clearActionTimer();

    const contenders = this.seats.filter(s => s.status === 'active' || s.status === 'all_in');
    const showdownResults: ShowdownResult[] = [];

    // Award each pot
    const potResults = new Map<string, number>(); // userId → amount won

    for (const pot of this.state.pots) {
      const potContenders: ShowdownEntry[] = pot.eligibleSeatIndices
        .map(idx => this.seats[idx])
        .filter(s => contenders.includes(s))
        .map(s => ({
          seatIndex: s.seatIndex,
          userId: s.userId!,
          displayName: s.displayName!,
          holeCards: s.holeCards,
          allCards: [...s.holeCards, ...this.state.communityCards],
        }));

      const winners = determineWinners(potContenders, pot.amount);
      for (const w of winners) {
        potResults.set(w.userId, (potResults.get(w.userId) || 0) + w.potShare);
      }

      // Build showdown result entries
      for (const w of winners) {
        const existing = showdownResults.find(r => r.userId === w.userId);
        if (existing) {
          existing.amountWon += w.potShare;
        } else {
          showdownResults.push({
            seatIndex: w.seatIndex,
            userId: w.userId,
            displayName: w.displayName,
            holeCards: w.holeCards,
            handDescription: w.handDescription,
            amountWon: w.potShare,
          });
        }
      }
    }

    // Update stacks
    for (const seat of this.seats) {
      if (seat.userId && potResults.has(seat.userId)) {
        seat.stack += potResults.get(seat.userId)!;
      }
    }

    this.state.lastShowdown = showdownResults;
    this.emit('showdown', showdownResults);
    this.emit('hand_ended', this.state.handNumber, showdownResults, this.state.rngSeedHash);
    this.emit('state_changed');

    // Reset for next hand
    setTimeout(() => this.endHand(), 4000);
  }

  private awardPotToLastPlayer(winner: SeatState) {
    this.collectBetsIntoPot();
    const total = this.state.totalPot;
    winner.stack += total;
    const result: ShowdownResult[] = [{
      seatIndex: winner.seatIndex,
      userId: winner.userId!,
      displayName: winner.displayName!,
      holeCards: [],
      handDescription: 'Everyone folded',
      amountWon: total,
    }];
    this.state.lastShowdown = result;
    this.state.street = 'showdown';
    this.emit('hand_ended', this.state.handNumber, result, this.state.rngSeedHash);
    this.emit('state_changed');
    setTimeout(() => this.endHand(), 2000);
  }

  private endHand() {
    // Remove broke, standing players
    for (const seat of this.seats) {
      if (seat.status !== 'empty' && seat.stack === 0 && !seat.isSittingOut) {
        seat.status = 'active'; // stay seated but broke until reload
      }
      // Reset hand-specific state
      if (seat.status !== 'empty') {
        seat.status = seat.isSittingOut ? 'sitting_out' : 'active';
        seat.holeCards = [];
        seat.currentBet = 0;
        seat.totalInvested = 0;
        seat.hasActedThisRound = false;
        seat.isDealer = false;
        seat.isSB = false;
        seat.isBB = false;
      }
    }

    this.state.phase = 'between_hands';
    this.state.pots = [];
    this.state.totalPot = 0;
    this.state.communityCards = [];
    this.state.currentBetToCall = 0;
    this.state.minRaiseAmount = this.config.bigBlind;
    this.state.actionOnSeatIndex = -1;
    this.actionTimerStartedAt = null;

    this.emit('state_changed');
    this.betweenHandsTimer = setTimeout(() => this.tryStartNextHand(), 3000);
  }

  private tryStartNextHand() {
    // Check session window
    const now = Date.now();
    if (now >= this.config.sessionWindowEnd) {
      this.state.phase = 'waiting';
      this.emit('session_ended');
      this.emit('state_changed');
      return;
    }
    this.state.phase = 'waiting';
    this.maybeStartHand();
  }

  // ─── TIMER ───────────────────────────────────────────────────────────────

  private startActionTimer() {
    this.clearActionTimer();
    this.actionTimerStartedAt = Date.now();
    this.actionTimer = setTimeout(() => this.onTimerExpired(), this.config.actionTimerSeconds * 1000);
    this.emit('state_changed');
  }

  private clearActionTimer() {
    if (this.actionTimer) {
      clearTimeout(this.actionTimer);
      this.actionTimer = null;
    }
    this.actionTimerStartedAt = null;
  }

  private onTimerExpired() {
    const seatIndex = this.state.actionOnSeatIndex;
    const seat = this.seats[seatIndex];
    if (!seat || seat.status !== 'active') return;

    // BB auto-check special case: preflop, no raise, action is on BB
    if (
      this.state.street === 'preflop' &&
      seat.isBB &&
      this.state.currentBetToCall === this.config.bigBlind &&
      seat.currentBet === this.config.bigBlind
    ) {
      this.handleAction(seat.userId!, 'check');
      return;
    }

    // Auto-fold
    this.handleAction(seat.userId!, 'fold');
  }

  // ─── HELPERS ─────────────────────────────────────────────────────────────

  getSeatByUser(userId: string): SeatState | undefined {
    return this.seats.find(s => s.userId === userId);
  }

  private getEligiblePlayers(): SeatState[] {
    return this.seats.filter(
      s => s.status !== 'empty' && !s.isSittingOut && s.stack > 0
    );
  }

  private getNextActiveSeat(fromSeatIndex: number): number {
    const max = this.config.maxSeats;
    for (let i = 1; i <= max; i++) {
      const idx = (fromSeatIndex + i) % max;
      const seat = this.seats[idx];
      if (seat.status === 'active' && !seat.isSittingOut) return idx;
    }
    return fromSeatIndex;
  }

  private getFirstPostFlopSeat(): number {
    // First active player left of dealer
    return this.getNextActiveSeat(this.state.dealerSeatIndex);
  }

  private getPosition(seatIndex: number): string {
    if (seatIndex === this.state.sbSeatIndex) return 'SB';
    if (seatIndex === this.state.bbSeatIndex) return 'BB';
    const eligible = this.getEligiblePlayers();
    const n = eligible.length;
    if (n <= 2) return seatIndex === this.state.dealerSeatIndex ? 'BTN' : 'BB';
    if (n === 3) return seatIndex === this.state.dealerSeatIndex ? 'BTN' : 'UTG';
    // 4-6 players
    const positions = ['UTG', 'MP', 'CO', 'BTN'];
    const dealerIdx = eligible.findIndex(s => s.seatIndex === this.state.dealerSeatIndex);
    const seatIdx = eligible.findIndex(s => s.seatIndex === seatIndex);
    const offset = (seatIdx - dealerIdx + n) % n;
    return positions[Math.max(0, offset - 1)] || 'UTG';
  }

  // ─── CLIENT STATE BUILDER ─────────────────────────────────────────────────

  buildClientState(forUserId?: string, isObserver = false): ClientTableState {
    const mySeat = forUserId ? this.getSeatByUser(forUserId) : undefined;

    const seats: ClientSeatState[] = this.seats.map(s => {
      const isMe = forUserId && s.userId === forUserId;
      let holeCards: CardStr[] | undefined;

      if ((this.state.street === 'showdown' || this.state.allInRunOut || isObserver) && s.holeCards.length > 0 && s.status !== 'folded') {
        holeCards = s.holeCards; // revealed at showdown, all-in run-out, or to observer
      } else if (isMe) {
        holeCards = s.holeCards.length > 0 ? s.holeCards : undefined;
      }

      return {
        seatIndex: s.seatIndex,
        userId: s.userId,
        displayName: s.displayName,
        stack: s.stack,
        status: s.status,
        currentBet: s.currentBet,
        isDealer: s.isDealer,
        isSB: s.isSB,
        isBB: s.isBB,
        isConnected: s.isConnected,
        isSittingOut: s.isSittingOut,
        holeCards,
      };
    });

    // Include live (uncollected) bets in the displayed pot total.
    const liveBets = this.seats.reduce((sum, s) => sum + s.currentBet, 0);
    const displayPot = this.state.totalPot + liveBets;

    return {
      tableId: this.config.tableId,
      sessionId: this.config.sessionId,
      phase: this.state.phase,
      street: this.state.street,
      handNumber: this.state.handNumber,
      seats,
      dealerSeatIndex: this.state.dealerSeatIndex,
      communityCards: this.state.communityCards,
      pots: this.state.pots,
      totalPot: displayPot,
      currentBetToCall: this.state.currentBetToCall,
      minRaiseAmount: this.state.minRaiseAmount,
      actionOnSeatIndex: this.state.actionOnSeatIndex,
      actionTimerStartedAt: this.actionTimerStartedAt,
      actionTimerSeconds: this.config.actionTimerSeconds,
      myHoleCards: mySeat?.holeCards?.length ? mySeat.holeCards : null,
      myStack: mySeat?.stack ?? 0,
      mySeatIndex: mySeat?.seatIndex ?? null,
      lastShowdown: this.state.lastShowdown,
      sessionWindowStart: this.config.sessionWindowStart,
      sessionWindowEnd: this.config.sessionWindowEnd,
      tableLabel: this.config.tableLabel,
    };
  }

  // Sum of every chip currently tracked by this table: player stacks, live bets, and collected pot.
  // Should equal the sum of all buy-ins minus any chips that have already been returned to chipBalance.
  getTotalChipsInPlay(): number {
    const stacksAndBets = this.seats.reduce((sum, s) => sum + s.stack + s.currentBet, 0);
    return stacksAndBets + this.state.totalPot;
  }

  destroy() {
    this.clearActionTimer();
    if (this.betweenHandsTimer) clearTimeout(this.betweenHandsTimer);
    this.removeAllListeners();
  }
}
