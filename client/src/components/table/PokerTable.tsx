import React, { useRef, useEffect } from 'react';
import { ClientTableState, ClientSeatState } from '@poker/shared';
import Card from './Card';
import ActionTimer from './ActionTimer';

// Seat positions around an oval table (for 6 seats)
// Positions as percentages [left%, top%]
const SEAT_POSITIONS = [
  [50, 85],  // Seat 0 — bottom center
  [15, 65],  // Seat 1 — bottom left
  [8, 25],   // Seat 2 — top left
  [50, 8],   // Seat 3 — top center
  [84, 25],  // Seat 4 — top right
  [85, 65],  // Seat 5 — bottom right
];

interface Props {
  state: ClientTableState;
  onSitOut: () => void;
  onReturn: () => void;
  onStandUp: () => void;
}

export default function PokerTable({ state, onSitOut, onReturn, onStandUp }: Props) {
  const { seats, communityCards, pots, totalPot, dealerSeatIndex, actionOnSeatIndex,
    actionTimerStartedAt, actionTimerSeconds, mySeatIndex, myHoleCards, street, phase,
    lastShowdown, handNumber } = state;

  // Track previous counts so newly-appearing cards can be animated
  const prevHandNumberRef = useRef(-1);
  const prevCommunityCountRef = useRef(0);
  const communityStartIndex = prevCommunityCountRef.current;
  const isNewHand = handNumber !== prevHandNumberRef.current;

  useEffect(() => {
    prevHandNumberRef.current = handNumber;
    prevCommunityCountRef.current = communityCards.length;
  });


  return (
    <div style={styles.wrapper}>
      {/* Felt */}
      <div style={styles.felt}>
        {/* Community cards */}
        <div style={styles.community}>
          {communityCards.length > 0 && communityCards.map((c, i) => (
            <Card
              key={`${handNumber}-${i}`}
              card={c}
              dealDelay={i >= communityStartIndex ? (i - communityStartIndex) * 180 : undefined}
            />
          ))}
          {communityCards.length === 0 && phase === 'hand_in_progress' && (
            <span style={styles.streetLabel}>{street.toUpperCase()}</span>
          )}
        </div>

        {/* Pot */}
        {totalPot > 0 && (
          <div style={styles.pot}>
            <span style={styles.potLabel}>Pot</span>
            <span style={styles.potAmount}>{totalPot}</span>
            {pots.length > 1 && pots.map((p, i) => (
              <span key={i} style={styles.sidePot}>
                {i === 0 ? 'Main' : `Side ${i}`}: {p.amount}
              </span>
            ))}
          </div>
        )}

        {/* Showdown results */}
        {lastShowdown && lastShowdown.length > 0 && (
          <div style={styles.showdown}>
            {lastShowdown.map((r, i) => (
              <div key={i} style={styles.showdownEntry}>
                <strong>{r.displayName}</strong>
                {r.handDescription && <span style={styles.handDesc}> — {r.handDescription}</span>}
                <span style={styles.wonAmount}> +{r.amountWon}</span>
              </div>
            ))}
          </div>
        )}

        {/* Seats */}
        {seats.map((seat) => {
          const visualIndex = mySeatIndex !== null
            ? (seat.seatIndex - mySeatIndex + SEAT_POSITIONS.length) % SEAT_POSITIONS.length
            : seat.seatIndex;
          const [left, top] = SEAT_POSITIONS[visualIndex] || [50, 50];
          const activeSeat = seats.find(s => s.seatIndex === actionOnSeatIndex);
          const isAction = !!seat.userId && seat.userId === activeSeat?.userId && phase === 'hand_in_progress';
          const isMe = seat.seatIndex === mySeatIndex;

          return (
            <div
              key={seat.seatIndex}
              style={{
                ...styles.seat,
                left: `${left}%`,
                top: `${top}%`,
                transform: 'translate(-50%, -50%)',
                ...(isAction ? styles.seatActive : {}),
                ...(isMe ? styles.seatMe : {}),
                ...(seat.status === 'empty' ? styles.seatEmpty : {}),
                ...(seat.status === 'folded' ? styles.seatFolded : {}),
              }}
            >
              {seat.status === 'empty' ? (
                <span style={styles.emptyLabel}>Seat {seat.seatIndex + 1}</span>
              ) : (
                <>
                  <div style={styles.seatTop}>
                    {seat.isDealer && <span style={styles.dealerChip}>D</span>}
                    {seat.isSB && <span style={styles.sbChip}>SB</span>}
                    {seat.isBB && <span style={styles.bbChip}>BB</span>}
                    {!seat.isConnected && <span style={styles.disconnected}>⚡</span>}
                    {seat.isSittingOut && <span style={styles.sitOut}>AWAY</span>}
                  </div>

                  <div style={styles.playerName}>{seat.displayName}</div>
                  <div style={styles.stack}>{seat.stack} chips</div>

                  {seat.currentBet > 0 && (
                    <div style={styles.bet}>{seat.currentBet}</div>
                  )}

                  {/* Cards */}
                  <div style={styles.cardRow}>
                    {isMe && myHoleCards ? (
                      myHoleCards.map((c, i) => (
                        <Card key={`${handNumber}-${seat.seatIndex}-${i}`} card={c} small dealDelay={isNewHand ? i * 200 : undefined} />
                      ))
                    ) : seat.holeCards && seat.holeCards.length > 0 ? (
                      seat.holeCards.map((c, i) => (
                        <Card key={`${handNumber}-${seat.seatIndex}-${i}`} card={c} small dealDelay={isNewHand ? i * 200 : undefined} />
                      ))
                    ) : !isMe && seat.status !== 'folded' && phase === 'hand_in_progress' ? (
                      [0, 1].map(i => (
                        <Card key={`${handNumber}-${seat.seatIndex}-fd-${i}`} card="" faceDown small dealDelay={isNewHand ? i * 200 : undefined} />
                      ))
                    ) : null}
                  </div>

                  {isAction && (
                    <div style={styles.timer}>
                      <ActionTimer startedAt={actionTimerStartedAt} totalSeconds={actionTimerSeconds} />
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* My controls below felt */}
      {mySeatIndex !== null && (
        <div style={styles.controls}>
          {(() => {
            const mySeat = seats[mySeatIndex];
            if (!mySeat) return null;
            const handleLeaveSeat = () => {
              if (phase === 'hand_in_progress' && (mySeat.status === 'active' || mySeat.status === 'all_in')) {
                if (!window.confirm('Leaving now will fold your hand. Are you sure?')) return;
              }
              onStandUp();
            };
            return (
              <div style={styles.controlBtns}>
                {mySeat.isSittingOut ? (
                  <button style={styles.returnBtn} onClick={onReturn}>I'm Back</button>
                ) : (
                  <button style={styles.awayBtn} onClick={onSitOut}>Step Away</button>
                )}
                <button style={styles.leaveBtn} onClick={handleLeaveSeat}>Leave Seat</button>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: { display: 'flex', flexDirection: 'column', height: '100%' },
  felt: { position: 'relative', flex: 1, background: 'radial-gradient(ellipse at center, #1a6b3a 0%, #0d4a27 70%, #072e18 100%)', borderRadius: 16, minHeight: 460, overflow: 'hidden' },
  community: { position: 'absolute', top: '42%', left: '50%', transform: 'translate(-50%, -50%)', display: 'flex', gap: 8, zIndex: 10 },
  streetLabel: { color: '#fff5', fontSize: 13, letterSpacing: 2 },
  pot: { position: 'absolute', top: '56%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center', zIndex: 10 },
  potLabel: { display: 'block', fontSize: 11, color: '#fff8', marginBottom: 2 },
  potAmount: { display: 'block', fontSize: 22, fontWeight: 700, color: '#f5c842' },
  sidePot: { display: 'block', fontSize: 11, color: '#aaa' },
  showdown: { position: 'absolute', top: '48%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center', background: 'rgba(0,0,0,0.7)', padding: '10px 20px', borderRadius: 10, zIndex: 20 },
  showdownEntry: { fontSize: 14, color: '#fff', marginBottom: 4 },
  handDesc: { color: '#aaa', fontSize: 13 },
  wonAmount: { color: '#4caf50', fontWeight: 700 },
  seat: { position: 'absolute', width: 120, background: 'rgba(15,15,26,0.85)', border: '1px solid #2a2a4a', borderRadius: 12, padding: '10px 12px', zIndex: 5, transition: 'border-color 0.2s' },
  seatActive: { borderColor: '#f5c842', boxShadow: '0 0 12px #f5c84240' },
  seatMe: { borderColor: '#4caf50' },
  seatEmpty: { opacity: 0.4, borderStyle: 'dashed' },
  seatFolded: { opacity: 0.5 },
  emptyLabel: { fontSize: 12, color: '#555', display: 'block', textAlign: 'center' },
  seatTop: { display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 4 },
  dealerChip: { background: '#f5c842', color: '#000', borderRadius: '50%', width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 },
  sbChip: { background: '#3498db', color: '#fff', borderRadius: 4, padding: '1px 5px', fontSize: 10, fontWeight: 700 },
  bbChip: { background: '#e67e22', color: '#fff', borderRadius: 4, padding: '1px 5px', fontSize: 10, fontWeight: 700 },
  disconnected: { fontSize: 12 },
  sitOut: { fontSize: 10, background: '#ff6b6b22', color: '#ff6b6b', borderRadius: 4, padding: '1px 5px' },
  playerName: { fontSize: 13, fontWeight: 600, color: '#e0e0e0', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  stack: { fontSize: 12, color: '#f5c842', fontFamily: 'monospace' },
  bet: { position: 'absolute', bottom: -18, left: '50%', transform: 'translateX(-50%)', background: '#f5c842', color: '#000', borderRadius: 20, padding: '2px 8px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' },
  cardRow: { display: 'flex', gap: 4, marginTop: 6, justifyContent: 'center' },
  timer: { display: 'flex', justifyContent: 'center', marginTop: 6 },
  controls: { padding: '12px 16px', background: '#0f0f1a', borderTop: '1px solid #1e1e30' },
  controlBtns: { display: 'flex', gap: 10, justifyContent: 'center' },
  awayBtn: { padding: '8px 20px', background: '#1e1e10', border: '1px solid #a0880040', borderRadius: 8, color: '#a08800', cursor: 'pointer', fontSize: 13 },
  returnBtn: { padding: '8px 20px', background: '#152d1a', border: '1px solid #4caf5040', borderRadius: 8, color: '#4caf50', cursor: 'pointer', fontSize: 13 },
  leaveBtn: { padding: '8px 20px', background: '#1a1015', border: '1px solid #e74c3c30', borderRadius: 8, color: '#c0392b', cursor: 'pointer', fontSize: 13 },
};
