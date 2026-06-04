import React, { useState } from 'react';
import { ClientTableState } from '@poker/shared';
import { ActionType } from '@poker/shared';

interface Props {
  tableState: ClientTableState;
  onAction: (action: ActionType, amount?: number) => void;
}

export default function ActionControls({ tableState, onAction }: Props) {
  const { currentBetToCall, minRaiseAmount, myStack, mySeatIndex, actionOnSeatIndex, phase } = tableState;

  const mySeat = mySeatIndex !== null ? tableState.seats[mySeatIndex] : null;
  const myCurrentBet = mySeat?.currentBet || 0;
  const toCall = Math.max(0, currentBetToCall - myCurrentBet);
  const minRaise = currentBetToCall + minRaiseAmount;
  const maxRaise = myStack + myCurrentBet;

  const [raiseAmount, setRaiseAmount] = useState<number>(minRaise);

  React.useEffect(() => {
    setRaiseAmount(minRaise);
  }, [minRaise, actionOnSeatIndex]);

  const isMyTurn = mySeatIndex !== null && mySeatIndex === actionOnSeatIndex && phase === 'hand_in_progress';

  if (!isMyTurn) return null;

  const canCheck = toCall === 0;
  const canCall = toCall > 0 && myStack > 0;
  const callAmount = Math.min(toCall, myStack);
  const canRaise = myStack > toCall;
  const effectiveRaise = Math.min(Math.max(raiseAmount || minRaise, minRaise), maxRaise);

  return (
    <div style={styles.container}>
      <div style={styles.yourTurn}>YOUR TURN</div>
      <div style={styles.row}>
        <button style={{ ...styles.btn, ...styles.fold }} onClick={() => onAction('fold')}>
          Fold
        </button>

        {canCheck && (
          <button style={{ ...styles.btn, ...styles.check }} onClick={() => onAction('check')}>
            Check
          </button>
        )}

        {canCall && (
          <button style={{ ...styles.btn, ...styles.call }} onClick={() => onAction('call')}>
            Call {callAmount}
          </button>
        )}

        {canRaise && (
          <button
            style={{ ...styles.btn, ...styles.raise }}
            onClick={() => onAction(currentBetToCall === 0 ? 'bet' : 'raise', effectiveRaise)}
          >
            {currentBetToCall === 0 ? 'Bet' : 'Raise to'} {effectiveRaise}
          </button>
        )}

        {myStack > 0 && (
          <button style={{ ...styles.btn, ...styles.allin }} onClick={() => onAction('allin')}>
            All In ({myStack + myCurrentBet})
          </button>
        )}
      </div>

      {canRaise && (
        <div style={styles.sliderRow}>
          <span style={styles.sliderLabel}>Raise to:</span>
          <input
            type="range"
            min={minRaise}
            max={maxRaise}
            step={tableState.currentBetToCall > 0 ? 1 : 1}
            value={effectiveRaise}
            onChange={e => setRaiseAmount(Number(e.target.value))}
            style={styles.slider}
          />
          <input
            type="number"
            min={minRaise}
            max={maxRaise}
            value={effectiveRaise}
            onChange={e => setRaiseAmount(Number(e.target.value))}
            style={styles.numInput}
          />
          <div style={styles.presets}>
            {[0.33, 0.5, 0.75, 1].map(frac => {
              const pot = tableState.totalPot;
              const v = Math.round(pot * frac + currentBetToCall);
              if (v > maxRaise) return null;
              const label = frac === 1 ? 'Pot' : `${Math.round(frac * 100)}%`;
              return (
                <button key={frac} style={styles.presetBtn} onClick={() => setRaiseAmount(Math.max(minRaise, v))}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { background: '#0f0f1a', borderTop: '1px solid #2a2a4a', padding: '16px 20px' },
  yourTurn: { textAlign: 'center', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', color: '#f5c842', marginBottom: 12 },
  row: { display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' },
  btn: { padding: '12px 24px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 700, minWidth: 100 },
  fold: { background: '#2d1515', color: '#e74c3c', border: '1px solid #e74c3c40' },
  check: { background: '#152d1a', color: '#4caf50', border: '1px solid #4caf5040' },
  call: { background: '#152d1a', color: '#4caf50', border: '1px solid #4caf5040' },
  raise: { background: '#2d2815', color: '#f5c842', border: '1px solid #f5c84240' },
  allin: { background: '#1a1a2e', color: '#9b59b6', border: '1px solid #9b59b640' },
  sliderRow: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 12, justifyContent: 'center', flexWrap: 'wrap' },
  sliderLabel: { fontSize: 12, color: '#888' },
  slider: { flex: 1, minWidth: 120, maxWidth: 260 },
  numInput: { width: 70, background: '#1a1a2e', border: '1px solid #333', color: '#e0e0e0', borderRadius: 6, padding: '6px 8px', fontSize: 14 },
  presets: { display: 'flex', gap: 6 },
  presetBtn: { padding: '4px 10px', background: '#2a2a4a', border: '1px solid #3a3a5a', borderRadius: 6, color: '#aaa', cursor: 'pointer', fontSize: 12 },
};
