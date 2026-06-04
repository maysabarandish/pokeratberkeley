import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useTableStore } from '../store/tableStore';
import { getSocket } from '../socket';
import { CLIENT_EVENTS, SERVER_EVENTS, ClientTableState, ActionType, BUYIN_CHIPS } from '@poker/shared';
import { api } from '../api';
import PokerTable from '../components/table/PokerTable';
import ActionControls from '../components/table/ActionControls';

export default function TablePage() {
  const { tableId } = useParams<{ tableId: string }>();
  const user = useAuthStore(s => s.user);
  const accessToken = useAuthStore(s => s.accessToken);
  const updateBalance = useAuthStore(s => s.updateBalance);
  const navigate = useNavigate();
  const { tableState, setTableState, clearTableState } = useTableStore();
  const [error, setError] = useState<string | null>(null);
  const [tableNotFound, setTableNotFound] = useState(false);
  const [seated, setSeated] = useState(false);
  const [chipRequestState, setChipRequestState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const socketRef = useRef<ReturnType<typeof getSocket> | null>(null);

  useEffect(() => {
    if (!accessToken || !tableId) return;
    const socket = getSocket(accessToken);
    socketRef.current = socket;

    socket.emit(CLIENT_EVENTS.JOIN_TABLE, tableId);

    socket.on(SERVER_EVENTS.TABLE_STATE, (state: ClientTableState) => {
      setTableState(state);
      if (state.mySeatIndex !== null) setSeated(true);
    });

    socket.on(SERVER_EVENTS.ERROR, ({ code, message }: { code: string; message: string }) => {
      if (code === 'TABLE_NOT_FOUND') {
        setTableNotFound(true);
      } else {
        setError(message);
        setTimeout(() => setError(null), 4000);
      }
    });

    return () => {
      socket.off(SERVER_EVENTS.TABLE_STATE);
      socket.off(SERVER_EVENTS.ERROR);
    };
  }, [accessToken, tableId, setTableState]);

  const handleSitDown = () => {
    if (!tableId || !socketRef.current) return;
    if ((user?.chipBalance ?? 0) < BUYIN_CHIPS) return; // guard — button shouldn't show, but belt-and-suspenders
    socketRef.current.emit(CLIENT_EVENTS.SIT_DOWN, tableId);
  };

  const handleChipRequest = async () => {
    setChipRequestState('sending');
    try {
      await api.post('/accounts/chip-request');
      setChipRequestState('sent');
    } catch (err: any) {
      // 409 = already pending — treat as sent so the UI is consistent
      if (err.response?.status === 409) {
        setChipRequestState('sent');
      } else {
        setChipRequestState('idle');
        setError(err.response?.data?.error || 'Failed to send request');
      }
    }
  };

  const handleStandUp = async () => {
    if (!tableId || !socketRef.current) return;
    socketRef.current.emit(CLIENT_EVENTS.STAND_UP, tableId);
    setSeated(false);
    // Refresh balance
    try {
      const { api } = await import('../api');
      const res = await api.get('/auth/me');
      updateBalance(res.data.chipBalance);
    } catch {}
  };

  const handleSitOut = () => {
    if (!tableId || !socketRef.current) return;
    socketRef.current.emit(CLIENT_EVENTS.SIT_OUT, tableId);
  };

  const handleReturn = () => {
    if (!tableId || !socketRef.current) return;
    socketRef.current.emit(CLIENT_EVENTS.RETURN_FROM_SIT_OUT, tableId);
  };

  const handleAction = (action: ActionType, amount?: number) => {
    if (!tableId || !socketRef.current) return;
    socketRef.current.emit(CLIENT_EVENTS.PLAYER_ACTION, { tableId, action, amount });
  };

  const handleReload = () => {
    if (!tableId || !socketRef.current) return;
    socketRef.current.emit(CLIENT_EVENTS.REQUEST_RELOAD, tableId);
  };

  if (tableNotFound) {
    return (
      <div style={styles.deadTable}>
        <p style={styles.deadTitle}>Table not available</p>
        <p style={styles.deadSub}>This table is no longer active or doesn't exist.</p>
        <button style={styles.deadBackBtn} onClick={() => navigate(user?.accountType === 'staff' ? '/staff' : '/')}>
          ← Back to Dashboard
        </button>
      </div>
    );
  }

  if (!tableState) {
    return (
      <div style={styles.loading}>
        <p>Connecting to table…</p>
      </div>
    );
  }

  const canReload = tableState.mySeatIndex !== null &&
    tableState.phase !== 'hand_in_progress' &&
    tableState.myStack < 200;

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <button style={styles.backBtn} onClick={() => navigate(user?.accountType === 'staff' ? '/staff' : '/')}>← Dashboard</button>
        <div style={styles.tableInfo}>
          <span style={styles.tableLabel}>{tableState.tableLabel}</span>
          <span style={styles.sessionInfo}>
            {new Date(tableState.sessionWindowStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {' – '}
            {new Date(tableState.sessionWindowEnd).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
        <div style={styles.headerRight}>
          {user?.accountType === 'staff' ? (
            <span style={styles.observingBadge}>Observing</span>
          ) : (
            <>
              <span style={styles.balance}>{user?.chipBalance?.toLocaleString()} chips</span>
              {canReload && (
                <button style={styles.reloadBtn} onClick={handleReload}>Reload to 200</button>
              )}
              {tableState.mySeatIndex === null && (
                (user?.chipBalance ?? 0) >= BUYIN_CHIPS
                  ? <button style={styles.sitDownBtn} onClick={handleSitDown}>Sit Down</button>
                  : null
              )}
            </>
          )}
        </div>
      </header>

      {error && <div style={styles.errorBanner}>{error}</div>}

      {user?.accountType !== 'staff' && tableState.mySeatIndex === null && (user?.chipBalance ?? 0) < BUYIN_CHIPS && (
        <div style={styles.chipsBanner}>
          <span style={styles.chipsBannerText}>
            You need {BUYIN_CHIPS} chips to sit down. Your current balance is <strong>{(user?.chipBalance ?? 0).toLocaleString()}</strong> chips.
          </span>
          <button
            style={chipRequestState === 'sent' ? styles.chipRequestSentBtn : styles.chipRequestBtn}
            onClick={handleChipRequest}
            disabled={chipRequestState !== 'idle'}
          >
            {chipRequestState === 'sending' ? 'Sending…' : chipRequestState === 'sent' ? 'Request sent ✓' : 'Request chips'}
          </button>
        </div>
      )}

      <div style={styles.tableContainer}>
        <PokerTable
          state={tableState}
          onSitOut={handleSitOut}
          onReturn={handleReturn}
          onStandUp={handleStandUp}
        />
      </div>

      {tableState.mySeatIndex !== null && (
        <ActionControls tableState={tableState} onAction={handleAction} />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { display: 'flex', flexDirection: 'column', height: '100vh', background: '#0f0f1a', color: '#e0e0e0', overflow: 'hidden' },
  loading: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' },
  deadTable: { minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#0f0f1a', gap: 12 },
  deadTitle: { fontSize: 20, fontWeight: 700, color: '#e0e0e0', margin: 0 },
  deadSub: { fontSize: 14, color: '#666', margin: 0 },
  deadBackBtn: { marginTop: 8, padding: '10px 24px', background: '#1a1a2e', border: '1px solid #444', borderRadius: 8, color: '#aaa', cursor: 'pointer', fontSize: 14 },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px', background: '#1a1a2e', borderBottom: '1px solid #2a2a4a', flexShrink: 0 },
  backBtn: { background: 'none', border: '1px solid #444', color: '#888', borderRadius: 6, padding: '6px 12px', cursor: 'pointer', fontSize: 13 },
  tableInfo: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 },
  tableLabel: { fontSize: 16, fontWeight: 700, color: '#f5c842' },
  sessionInfo: { fontSize: 12, color: '#666' },
  headerRight: { display: 'flex', alignItems: 'center', gap: 12 },
  balance: { fontSize: 14, color: '#aaa', fontFamily: 'monospace' },
  reloadBtn: { padding: '6px 14px', background: '#2d2815', border: '1px solid #f5c84240', borderRadius: 6, color: '#f5c842', cursor: 'pointer', fontSize: 13 },
  sitDownBtn: { padding: '8px 20px', background: '#f5c842', border: 'none', borderRadius: 8, color: '#0f0f1a', fontWeight: 700, cursor: 'pointer', fontSize: 14 },
  observingBadge: { padding: '5px 12px', background: '#1a1a3e', border: '1px solid #4444aa', borderRadius: 6, color: '#8888ff', fontSize: 13, fontWeight: 600 },
  errorBanner: { background: '#2d1515', borderBottom: '1px solid #e74c3c40', color: '#e74c3c', padding: '10px 20px', textAlign: 'center', fontSize: 14, flexShrink: 0 },
  chipsBanner: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, background: '#1e1a10', borderBottom: '1px solid #f5c84230', padding: '10px 20px', flexShrink: 0 },
  chipsBannerText: { fontSize: 14, color: '#c8a83a' },
  chipRequestBtn: { padding: '6px 16px', background: '#f5c842', border: 'none', borderRadius: 6, color: '#0f0f1a', fontWeight: 700, cursor: 'pointer', fontSize: 13, flexShrink: 0 },
  chipRequestSentBtn: { padding: '6px 16px', background: '#2a3a1a', border: '1px solid #4caf5060', borderRadius: 6, color: '#4caf50', fontWeight: 600, fontSize: 13, cursor: 'default', flexShrink: 0 },
  tableContainer: { flex: 1, padding: '16px', overflow: 'hidden' },
};
