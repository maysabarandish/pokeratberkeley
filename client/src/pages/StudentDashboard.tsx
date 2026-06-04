import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuthStore } from '../store/authStore';
import { getSocket } from '../socket';
import { SERVER_EVENTS } from '@poker/shared';

interface WeekRow {
  weekNumber: number;
  requiredMinutes: number;
  isRequired: boolean;
  eligibleMinutes: number;
  handsPlayed: number;
  status: string;
  manuallyOverridden: boolean;
  overrideReason: string | null;
}

interface SessionInfo {
  id: string;
  label: string;
  tables: { id: string; label: string; status: string }[];
}

interface SessionHistory {
  sessionId: string;
  weekNumber: number;
  label: string;
  date: string;
  windowStart: string;
  windowEnd: string;
  eligibleMinutes: number;
  requiredMinutes: number;
  metRequirement: boolean;
}

type Tab = 'schedule' | 'past-sessions' | 'attendance';

const PRE_COURSE_CUTOFF = new Date('2026-09-01T00:00:00Z');

export default function StudentDashboard() {
  const user = useAuthStore(s => s.user);
  const accessToken = useAuthStore(s => s.accessToken);
  const logout = useAuthStore(s => s.logout);
  const navigate = useNavigate();

  const [tab, setTab] = useState<Tab>('schedule');
  const [weeks, setWeeks] = useState<WeekRow[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [sessionHistory, setSessionHistory] = useState<SessionHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [preCourseExpanded, setPreCourseExpanded] = useState(false);

  const fetchData = useCallback(async () => {
    const [weeksRes, sessionsRes, historyRes] = await Promise.all([
      api.get('/attendance/me/weekly'),
      api.get('/sessions'),
      api.get('/attendance/me/sessions'),
    ]);
    setWeeks(weeksRes.data);
    setSessions(sessionsRes.data.filter((s: any) => s.status === 'active'));
    setSessionHistory(historyRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!accessToken) return;
    const socket = getSocket(accessToken);
    socket.on(SERVER_EVENTS.ATTENDANCE_UPDATE, () => fetchData());
    return () => { socket.off(SERVER_EVENTS.ATTENDANCE_UPDATE); };
  }, [accessToken, fetchData]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  if (loading) return <div style={styles.loading}>Loading…</div>;

  const activeSessions = sessions.filter(s => s.tables.some(t => t.status !== 'closed'));

  const mainSessions = sessionHistory.filter(s => new Date(s.date) >= PRE_COURSE_CUTOFF);
  const preSessions = sessionHistory.filter(s => new Date(s.date) < PRE_COURSE_CUTOFF);

  // Group main sessions by week
  const byWeek = new Map<number, SessionHistory[]>();
  for (const s of mainSessions) {
    if (!byWeek.has(s.weekNumber)) byWeek.set(s.weekNumber, []);
    byWeek.get(s.weekNumber)!.push(s);
  }
  const sortedWeeks = Array.from(byWeek.entries()).sort((a, b) => a[0] - b[0]);

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <span style={styles.logo}>Poker@Berkeley</span>
        <div style={styles.headerRight}>
          <span style={styles.balance}>⬛ {user?.chipBalance?.toLocaleString()} chips</span>
          <span style={styles.name}>{user?.displayName}</span>
          <button style={styles.logoutBtn} onClick={handleLogout}>Sign out</button>
        </div>
      </header>

      {activeSessions.length > 0 && (
        <div style={styles.liveSection}>
          <h2 style={styles.liveSectionTitle}>Live Tables</h2>
          <div style={styles.tableGrid}>
            {activeSessions.flatMap(s =>
              s.tables.filter(t => t.status !== 'closed').map(t => (
                <button
                  key={t.id}
                  style={styles.tableCard}
                  onClick={() => navigate(`/table/${t.id}`)}
                >
                  <div style={styles.tableCardLabel}>{s.label}</div>
                  <div style={styles.tableCardSub}>{t.label}</div>
                  <div style={styles.joinBtn}>Join Table →</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      <div style={styles.tabBar}>
        {(['schedule', 'past-sessions', 'attendance'] as Tab[]).map(t => (
          <button
            key={t}
            style={{ ...styles.tabBtn, ...(tab === t ? styles.tabBtnActive : {}) }}
            onClick={() => setTab(t)}
          >
            {t === 'schedule' ? 'Schedule' : t === 'past-sessions' ? 'Past Sessions' : 'Attendance'}
          </button>
        ))}
      </div>

      <div style={styles.tabContent}>
        {tab === 'schedule' && (
          <div style={styles.placeholder}>
            <span style={styles.placeholderIcon}>📅</span>
            <div style={styles.placeholderText}>Calendar coming soon</div>
          </div>
        )}

        {tab === 'past-sessions' && (
          <div>
            {sessionHistory.length === 0 && (
              <div style={styles.empty}>No past sessions yet.</div>
            )}

            {sortedWeeks.map(([weekNum, wSessions]) => (
              <div key={weekNum} style={styles.weekGroup}>
                <div style={styles.weekHeader}>Week {weekNum}</div>
                {wSessions.map(s => (
                  <SessionRow key={s.sessionId} session={s} />
                ))}
              </div>
            ))}

            {preSessions.length > 0 && (
              <div style={styles.weekGroup}>
                <button
                  style={styles.preCourseToggle}
                  onClick={() => setPreCourseExpanded(x => !x)}
                >
                  <span>{preCourseExpanded ? '▾' : '▸'} Pre-Course / Testing</span>
                  <span style={styles.preCourseCount}>{preSessions.length} session{preSessions.length !== 1 ? 's' : ''}</span>
                </button>
                {preCourseExpanded && preSessions.map(s => (
                  <SessionRow key={s.sessionId} session={s} />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'attendance' && (
          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Week</th>
                  <th style={styles.th}>Required</th>
                  <th style={styles.th}>Completed</th>
                  <th style={styles.th}>Remaining</th>
                  <th style={styles.th}>Hands</th>
                  <th style={styles.th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map(w => {
                  const remaining = Math.max(0, w.requiredMinutes - w.eligibleMinutes);
                  const statusColor = w.status === 'complete' ? '#4caf50' : w.status === 'excused' ? '#f5c842' : '#ff6b6b';
                  return (
                    <tr key={w.weekNumber} style={styles.tr}>
                      <td style={styles.td}>Week {w.weekNumber}</td>
                      <td style={styles.td}>{fmtMin(w.requiredMinutes)}</td>
                      <td style={styles.td}>{fmtMin(w.eligibleMinutes)}</td>
                      <td style={styles.td}>{remaining > 0 ? fmtMin(remaining) : '—'}</td>
                      <td style={styles.td}>{w.handsPlayed}</td>
                      <td style={styles.td}>
                        <span style={{ ...styles.statusBadge, background: statusColor + '22', color: statusColor }}>
                          {w.status}{w.manuallyOverridden ? ' ✎' : ''}
                        </span>
                        {w.overrideReason && <div style={styles.overrideNote}>{w.overrideReason}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SessionRow({ session: s }: { session: SessionHistory }) {
  const date = new Date(s.date);
  const windowStart = new Date(s.windowStart);
  const windowEnd = new Date(s.windowEnd);
  const met = s.metRequirement;
  const statusColor = met ? '#4caf50' : '#ff6b6b';

  return (
    <div style={styles.sessionRow}>
      <div style={styles.sessionLeft}>
        <div style={styles.sessionLabel}>{s.label}</div>
        <div style={styles.sessionMeta}>
          {fmtDate(date)} &nbsp;·&nbsp; {fmtTime(windowStart)} – {fmtTime(windowEnd)}
        </div>
      </div>
      <div style={styles.sessionRight}>
        <div style={styles.sessionMinutes}>{fmtMin(s.eligibleMinutes)} played</div>
        <span style={{ ...styles.statusBadge, background: statusColor + '22', color: statusColor }}>
          {met ? 'complete' : 'incomplete'}
        </span>
      </div>
    </div>
  );
}

function fmtMin(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' });
}

function fmtTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Los_Angeles' });
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', background: '#0f0f1a', color: '#e0e0e0' },
  loading: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 32px', background: '#1a1a2e', borderBottom: '1px solid #2a2a4a' },
  logo: { fontSize: 20, fontWeight: 700, color: '#f5c842' },
  headerRight: { display: 'flex', alignItems: 'center', gap: 20 },
  balance: { fontSize: 14, color: '#aaa', fontFamily: 'monospace' },
  name: { fontSize: 14, color: '#ccc' },
  logoutBtn: { padding: '6px 14px', background: 'transparent', border: '1px solid #444', borderRadius: 6, color: '#888', cursor: 'pointer', fontSize: 13 },
  liveSection: { maxWidth: 900, margin: '0 auto', padding: '28px 24px 0' },
  liveSectionTitle: { fontSize: 18, fontWeight: 600, color: '#f5c842', marginBottom: 16 },
  tableGrid: { display: 'flex', gap: 16, flexWrap: 'wrap' },
  tableCard: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 12, padding: 20, cursor: 'pointer', textAlign: 'left', width: 200, transition: 'border-color 0.2s' },
  tableCardLabel: { fontSize: 13, color: '#888', marginBottom: 4 },
  tableCardSub: { fontSize: 18, fontWeight: 600, color: '#e0e0e0', marginBottom: 12 },
  joinBtn: { fontSize: 13, color: '#f5c842' },
  tabBar: { maxWidth: 900, margin: '28px auto 0', padding: '0 24px', display: 'flex', gap: 4, borderBottom: '1px solid #2a2a4a' },
  tabBtn: { padding: '10px 20px', background: 'transparent', border: 'none', borderBottom: '2px solid transparent', color: '#888', cursor: 'pointer', fontSize: 14, fontWeight: 500, marginBottom: -1 },
  tabBtnActive: { color: '#f5c842', borderBottomColor: '#f5c842' },
  tabContent: { maxWidth: 900, margin: '0 auto', padding: '28px 24px' },
  placeholder: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 0', gap: 12 },
  placeholderIcon: { fontSize: 40 },
  placeholderText: { fontSize: 16, color: '#555' },
  empty: { color: '#555', fontSize: 14, padding: '40px 0', textAlign: 'center' },
  weekGroup: { marginBottom: 28 },
  weekHeader: { fontSize: 13, fontWeight: 600, color: '#666', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 },
  sessionRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 10, padding: '14px 18px', marginBottom: 8 },
  sessionLeft: { display: 'flex', flexDirection: 'column', gap: 4 },
  sessionLabel: { fontSize: 15, fontWeight: 600, color: '#e0e0e0' },
  sessionMeta: { fontSize: 13, color: '#666' },
  sessionRight: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 },
  sessionMinutes: { fontSize: 14, color: '#ccc' },
  preCourseToggle: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', background: 'transparent', border: 'none', color: '#555', cursor: 'pointer', fontSize: 13, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', padding: '4px 0', marginBottom: 8 },
  preCourseCount: { fontSize: 12, color: '#444', fontWeight: 400, textTransform: 'none', letterSpacing: 0 },
  tableWrapper: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { padding: '10px 16px', textAlign: 'left', fontSize: 12, color: '#666', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '1px solid #2a2a4a' },
  tr: { borderBottom: '1px solid #1e1e30' },
  td: { padding: '12px 16px', fontSize: 14 },
  statusBadge: { padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600 },
  overrideNote: { fontSize: 11, color: '#888', marginTop: 4, fontStyle: 'italic' },
};
