export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';

export interface PlayerAction {
  tableId: string;
  action: ActionType;
  amount?: number;
}

export interface ActionValidationError {
  code: 'NOT_YOUR_TURN' | 'INVALID_ACTION' | 'INVALID_AMOUNT' | 'NOT_ENOUGH_CHIPS' | 'NOT_IN_HAND' | 'TABLE_NOT_FOUND';
  message: string;
}
