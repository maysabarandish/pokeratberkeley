import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { api } from '../api';

interface Student {
  id: string;
  displayName: string;
  firstName: string;
  lastName: string;
  berkeleyEmail: string;
  chipBalance: number;
  refillCount: number;
  weeklyProgress: { weekNumber: number; eligibleMinutes: number; status: string; requirement: { requiredMinutes: number } }[];
}

interface ChipRequest {
  id: string;
  userId: string;
  createdAt: string;
  user: { displayName: string; berkeleyEmail: string; chipBalance: number; refillCount: number };
}

interface SessionInfo {
  id: string;
  label: string;
  weekNumber: number;
  status: string;
  tables: { id: string; label: string; status: string }[];
}

interface ChipSummary {
  totalInAccounts: number;
  totalInPlay: number;
  grandTotal: number;
  studentCount: number;
}

interface AttendanceStudent {
  id: string;
  displayName: string;
  firstName: string;
  lastName: string;
  progress: { weekNumber: number; eligibleMinutes: number; status: 'complete' | 'incomplete'; manuallyOverridden: boolean }[];
  grade: { numerator: number; denominator: number; pct: number | null };
}

interface AttendanceData {
  currentWeek: number;
  requirements: { weekNumber: number; requiredMinutes: number }[];
  students: AttendanceStudent[];
}

type Tab = 'students' | 'sessions' | 'attendance' | 'gradebook' | 'roster';

export default function StaffDashboard() {
  const user = useAuthStore(s => s.user);
  const logout = useAuthStore(s => s.logout);
  const navigate = useNavigate();

  const [tab, setTab] = useState<Tab>('students');
  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [currentWeek, setCurrentWeek] = useState(1);
  const [chipSummary, setChipSummary] = useState<ChipSummary | null>(null);
  const [chipRequests, setChipRequests] = useState<ChipRequest[]>([]);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<any | null>(null);
  const [overrideModal, setOverrideModal] = useState<{ userId: string; displayName: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [attendanceData, setAttendanceData] = useState<AttendanceData | null>(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [expandedWeek, setExpandedWeek] = useState<number | null>(null);

  // Session creation
  const [newSession, setNewSession] = useState({ label: '', date: '', windowStart: '', windowEnd: '', weekNumber: '' });
  const [sessionError, setSessionError] = useState('');

  // Override form
  const [override, setOverride] = useState({ type: 'attendance_minutes', newValue: '', reason: '', weekNumber: '' });
  const [overrideError, setOverrideError] = useState('');

  // Roster upload
  const [rosterFile, setRosterFile] = useState<File | null>(null);
  const [rosterResult, setRosterResult] = useState<string>('');

  const fetchData = useCallback(async () => {
    const [studRes, sessRes, chipRes, reqRes] = await Promise.all([
      api.get('/staff/students'),
      api.get('/sessions'),
      api.get('/staff/chip-summary'),
      api.get('/staff/chip-requests'),
    ]);
    setStudents(studRes.data.students);
    setCurrentWeek(studRes.data.currentWeek);
    setSessions(sessRes.data);
    setChipSummary(chipRes.data);
    setChipRequests(reqRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (tab !== 'attendance' && tab !== 'gradebook') return;
    if (attendanceData || attendanceLoading) return;
    setAttendanceLoading(true);
    api.get('/staff/attendance')
      .then(res => { setAttendanceData(res.data); setAttendanceLoading(false); })
      .catch(() => setAttendanceLoading(false));
  }, [tab, attendanceData, attendanceLoading]);

  const handleApproveChipRequest = async (requestId: string) => {
    setApprovingId(requestId);
    try {
      await api.post(`/staff/chip-requests/${requestId}/approve`);
      await fetchData();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Approval failed');
    } finally {
      setApprovingId(null);
    }
  };

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleLogout = async () => { await logout(); navigate('/login'); };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSessionError('');
    try {
      await api.post('/sessions', {
        ...newSession,
        weekNumber: parseInt(newSession.weekNumber),
        windowStart: new Date(`${newSession.date}T${newSession.windowStart}`).toISOString(),
        windowEnd: new Date(`${newSession.date}T${newSession.windowEnd}`).toISOString(),
      });
      setNewSession({ label: '', date: '', windowStart: '', windowEnd: '', weekNumber: '' });
      await fetchData();
    } catch (err: any) {
      setSessionError(err.response?.data?.error || 'Failed to create session');
    }
  };

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideModal) return;
    setOverrideError('');
    try {
      await api.post('/staff/override', {
        userId: overrideModal.userId,
        overrideType: override.type,
        newValue: override.newValue,
        reason: override.reason,
        weekNumber: override.weekNumber ? parseInt(override.weekNumber) : undefined,
      });
      setOverrideModal(null);
      await fetchData();
    } catch (err: any) {
      setOverrideError(err.response?.data?.error || 'Failed to save override');
    }
  };

  const handleRosterUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rosterFile) return;
    const form = new FormData();
    form.append('roster', rosterFile);
    try {
      const res = await api.post('/staff/roster/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setRosterResult(`Uploaded: ${res.data.created} created, ${res.data.skipped} skipped of ${res.data.total} rows`);
      setRosterFile(null);
    } catch (err: any) {
      setRosterResult(err.response?.data?.error || 'Upload failed');
    }
  };

  const handleViewStudent = async (id: string) => {
    const res = await api.get(`/staff/students/${id}`);
    setSelectedStudent(res.data);
  };

  if (loading) return <div style={styles.loading}>Loading…</div>;

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <span style={styles.logo}>Poker@Berkeley — Staff</span>
        <div style={styles.headerRight}>
          <span style={styles.name}>{user?.displayName} ({user?.staffTitle})</span>
          <a href="/api/staff/export.csv" style={styles.exportBtn}>Export CSV</a>
          <button style={styles.logoutBtn} onClick={handleLogout}>Sign out</button>
        </div>
      </header>

      {chipSummary && (
        <div style={styles.statsBar}>
          <div style={styles.statItem}>
            <span style={styles.statLabel}>Students</span>
            <span style={styles.statValue}>{chipSummary.studentCount}</span>
          </div>
          <div style={styles.statDivider} />
          <div style={styles.statItem}>
            <span style={styles.statLabel}>In Accounts</span>
            <span style={styles.statValue}>{chipSummary.totalInAccounts.toLocaleString()}</span>
          </div>
          <div style={styles.statDivider} />
          <div style={styles.statItem}>
            <span style={styles.statLabel}>In Play</span>
            <span style={styles.statValue}>{chipSummary.totalInPlay.toLocaleString()}</span>
          </div>
          <div style={styles.statDivider} />
          <div style={styles.statItem}>
            <span style={styles.statLabel}>Club Balance</span>
            <span style={{ ...styles.statValue, color: '#f5c842', fontWeight: 700 }}>
              {chipSummary.grandTotal.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      <div style={styles.tabs}>
        {([
          ['students', 'Students'],
          ['sessions', 'Sessions'],
          ['attendance', 'Weekly Attendance'],
          ['gradebook', 'Gradebook'],
          ['roster', 'Roster'],
        ] as [Tab, string][]).map(([t, label]) => (
          <button key={t} style={{ ...styles.tab, ...(tab === t ? styles.tabActive : {}) }} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>

      <div style={styles.content}>

        {/* STUDENTS TAB */}
        {tab === 'students' && !selectedStudent && (
          <>
            {chipRequests.length > 0 && (
              <div style={styles.requestsBox}>
                <h3 style={styles.requestsTitle}>Chip Requests ({chipRequests.length})</h3>
                {chipRequests.map(r => (
                  <div key={r.id} style={styles.requestRow}>
                    <div>
                      <span style={styles.requestName}>{r.user.displayName}</span>
                      <span style={styles.requestMeta}> · {r.user.berkeleyEmail} · {r.user.chipBalance.toLocaleString()} chips currently</span>
                      {r.user.refillCount > 0 && (
                        <span style={styles.refillBadge}>{ordinal(r.user.refillCount)}</span>
                      )}
                    </div>
                    <button
                      style={approvingId === r.id ? styles.approveDisabledBtn : styles.approveBtn}
                      disabled={approvingId === r.id}
                      onClick={() => handleApproveChipRequest(r.id)}
                    >
                      {approvingId === r.id ? 'Approving…' : 'Approve +10,000'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <h2 style={styles.sectionTitle}>Students — Week {currentWeek}</h2>
            <div style={styles.tableWrapper}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Name</th>
                    <th style={styles.th}>Email</th>
                    <th style={styles.th}>Chips</th>
                    <th style={styles.th}>Refills</th>
                    <th style={styles.th}>Wk {currentWeek} Minutes</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map(s => {
                    const prog = s.weeklyProgress[0];
                    const statusColor = prog?.status === 'complete' ? '#4caf50' : '#ff6b6b';
                    return (
                      <tr key={s.id} style={styles.tr}>
                        <td style={styles.td}>{s.displayName}</td>
                        <td style={{ ...styles.td, cursor: 'pointer', color: '#f5c842' }} onClick={() => handleViewStudent(s.id)}>{s.berkeleyEmail}</td>
                        <td style={styles.td}>{s.chipBalance.toLocaleString()}</td>
                        <td style={styles.td}>
                          {s.refillCount === 0 ? <span style={{ color: '#555' }}>—</span> : <span style={styles.refillBadge}>{ordinal(s.refillCount)}</span>}
                        </td>
                        <td style={styles.td}>{prog?.eligibleMinutes || 0} / {prog?.requirement?.requiredMinutes || 120}</td>
                        <td style={styles.td}>
                          <span style={{ color: statusColor, fontWeight: 600, fontSize: 12 }}>{prog?.status || 'incomplete'}</span>
                        </td>
                        <td style={styles.td}>
                          <button style={styles.overrideBtn} onClick={() => setOverrideModal({ userId: s.id, displayName: s.displayName })}>
                            Override
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Student detail view */}
        {tab === 'students' && selectedStudent && (
          <div>
            <button style={styles.backLink} onClick={() => setSelectedStudent(null)}>← Back to list</button>
            <h2 style={styles.sectionTitle}>{selectedStudent.displayName}</h2>
            <p style={styles.meta}>{selectedStudent.berkeleyEmail} · {selectedStudent.chipBalance.toLocaleString()} chips</p>
            <h3 style={styles.subTitle}>Weekly Progress</h3>
            <table style={styles.table}>
              <thead><tr>
                <th style={styles.th}>Week</th>
                <th style={styles.th}>Required</th>
                <th style={styles.th}>Completed</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Override</th>
              </tr></thead>
              <tbody>
                {selectedStudent.weeklyProgress.map((p: any) => (
                  <tr key={p.weekNumber} style={styles.tr}>
                    <td style={styles.td}>Week {p.weekNumber}</td>
                    <td style={styles.td}>{p.requirement?.requiredMinutes}m</td>
                    <td style={styles.td}>{p.eligibleMinutes}m</td>
                    <td style={styles.td}>{p.status}</td>
                    <td style={styles.td}>{p.manuallyOverridden && <span style={{ color: '#f5c842', fontSize: 12 }}>✎ {p.overrideReason}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 style={{ ...styles.subTitle, marginTop: 24 }}>Recent Sessions</h3>
            {selectedStudent.attendanceIntervals.slice(0, 10).map((i: any) => (
              <div key={i.id} style={styles.intervalRow}>
                <span>{new Date(i.seatedAt).toLocaleDateString()} {new Date(i.seatedAt).toLocaleTimeString()}</span>
                <span> → {i.leftAt ? new Date(i.leftAt).toLocaleTimeString() : 'Active'}</span>
                <span style={{ color: '#f5c842', marginLeft: 12 }}>{i.eligibleMinutes}m eligible</span>
              </div>
            ))}
            <h3 style={{ ...styles.subTitle, marginTop: 24 }}>Overrides</h3>
            {selectedStudent.adminOverridesReceived.map((o: any) => (
              <div key={o.id} style={styles.intervalRow}>
                <span style={{ color: '#aaa' }}>{new Date(o.createdAt).toLocaleDateString()}</span>
                <span style={{ marginLeft: 12 }}>{o.overrideType}: {o.oldValue} → {o.newValue}</span>
                <span style={{ marginLeft: 12, color: '#888', fontStyle: 'italic' }}>"{o.reason}" by {o.staffUser.displayName}</span>
              </div>
            ))}
          </div>
        )}

        {/* WEEKLY ATTENDANCE TAB */}
        {tab === 'attendance' && (
          <>
            <h2 style={styles.sectionTitle}>Weekly Attendance</h2>
            {attendanceLoading && <p style={styles.meta}>Loading…</p>}
            {attendanceData && (
              <div>
                {attendanceData.requirements.map(req => {
                  const isPast = req.weekNumber < attendanceData.currentWeek;
                  const isCurrent = req.weekNumber === attendanceData.currentWeek;
                  const isExpanded = expandedWeek === req.weekNumber;

                  const roster = attendanceData.students.map(s => {
                    const p = s.progress.find(x => x.weekNumber === req.weekNumber);
                    return { ...s, eligibleMinutes: p?.eligibleMinutes ?? 0, status: p?.status ?? 'incomplete', manuallyOverridden: p?.manuallyOverridden ?? false };
                  });
                  const completeCount = isPast ? roster.filter(r => r.status === 'complete').length : null;

                  return (
                    <div key={req.weekNumber} style={styles.weekRow}>
                      <button
                        style={styles.weekHeader}
                        onClick={() => setExpandedWeek(isExpanded ? null : req.weekNumber)}
                        disabled={!isPast && !isCurrent}
                      >
                        <span style={styles.weekLabel}>Week {req.weekNumber}</span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          {isPast && completeCount !== null && (
                            <span style={styles.weekMeta}>{completeCount}/{roster.length} complete</span>
                          )}
                          <span style={{ ...styles.weekStatus, color: isPast ? '#4caf50' : isCurrent ? '#f5c842' : '#555' }}>
                            {isPast ? 'past' : isCurrent ? 'in progress' : 'upcoming'}
                          </span>
                          {(isPast || isCurrent) && <span style={{ color: '#666', fontSize: 13 }}>{isExpanded ? '▲' : '▼'}</span>}
                        </span>
                      </button>

                      {isExpanded && (
                        <div style={styles.rosterTable}>
                          <table style={styles.table}>
                            <thead>
                              <tr>
                                <th style={styles.th}>Student</th>
                                <th style={styles.th}>Minutes</th>
                                <th style={styles.th}>Required</th>
                                <th style={styles.th}>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {roster.map(r => {
                                const statusColor = r.status === 'complete' ? '#4caf50' : '#ff6b6b';
                                return (
                                  <tr key={r.id} style={styles.tr}>
                                    <td style={styles.td}>{r.displayName}{r.manuallyOverridden && <span style={{ color: '#f5c842', fontSize: 11, marginLeft: 6 }}>✎</span>}</td>
                                    <td style={{ ...styles.td, fontFamily: 'monospace' }}>{fmtMin(r.eligibleMinutes)}</td>
                                    <td style={{ ...styles.td, fontFamily: 'monospace' }}>{fmtMin(req.requiredMinutes)}</td>
                                    <td style={styles.td}>
                                      <span style={{ color: statusColor, fontWeight: 700, fontSize: 13 }}>
                                        {r.status === 'complete' ? '✓' : '✗'}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* GRADEBOOK TAB */}
        {tab === 'gradebook' && (
          <>
            <h2 style={styles.sectionTitle}>Gradebook</h2>
            {attendanceLoading && <p style={styles.meta}>Loading…</p>}
            {attendanceData && (() => {
              const { requirements, students: gbStudents, currentWeek } = attendanceData;
              return (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ ...styles.table, whiteSpace: 'nowrap' }}>
                    <thead>
                      <tr>
                        <th style={{ ...styles.th, textAlign: 'left', minWidth: 160 }}>Student</th>
                        {requirements.map(r => (
                          <th key={r.weekNumber} style={{ ...styles.th, textAlign: 'center', minWidth: 52 }}>
                            <span style={{ color: r.weekNumber < currentWeek ? '#aaa' : '#444' }}>
                              Wk {r.weekNumber}
                            </span>
                          </th>
                        ))}
                        <th style={{ ...styles.th, textAlign: 'center', minWidth: 80, color: '#f5c842' }}>Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gbStudents.map(s => (
                        <tr key={s.id} style={styles.tr}>
                          <td style={styles.td}>{s.displayName}</td>
                          {requirements.map(r => {
                            const p = s.progress.find(x => x.weekNumber === r.weekNumber);
                            const isPast = r.weekNumber < currentWeek;
                            if (!isPast) return <td key={r.weekNumber} style={{ ...styles.td, textAlign: 'center', color: '#333' }}>—</td>;
                            const done = (p?.eligibleMinutes ?? 0) >= r.requiredMinutes;
                            return (
                              <td key={r.weekNumber} style={{ ...styles.td, textAlign: 'center', fontWeight: 700, color: done ? '#4caf50' : '#ff6b6b' }}>
                                {done ? '✓' : '✗'}
                              </td>
                            );
                          })}
                          <td style={{ ...styles.td, textAlign: 'center', fontFamily: 'monospace', color: '#f5c842', fontWeight: 700 }}>
                            {s.grade.denominator === 0 ? '—' : `${s.grade.numerator}/${s.grade.denominator} (${s.grade.pct}%)`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </>
        )}

        {/* SESSIONS TAB */}
        {tab === 'sessions' && (
          <>
            <h2 style={styles.sectionTitle}>Create Session</h2>
            <form onSubmit={handleCreateSession} style={styles.form}>
              <input style={styles.input} placeholder="Label (e.g. Week 3 Session)" value={newSession.label} onChange={e => setNewSession({ ...newSession, label: e.target.value })} required />
              <input style={styles.input} type="date" value={newSession.date} onChange={e => setNewSession({ ...newSession, date: e.target.value })} required />
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <label style={styles.label}>Window Start</label>
                  <input style={styles.input} type="time" value={newSession.windowStart} onChange={e => setNewSession({ ...newSession, windowStart: e.target.value })} required />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={styles.label}>Window End</label>
                  <input style={styles.input} type="time" value={newSession.windowEnd} onChange={e => setNewSession({ ...newSession, windowEnd: e.target.value })} required />
                </div>
              </div>
              <input style={styles.input} type="number" placeholder="Week number" value={newSession.weekNumber} onChange={e => setNewSession({ ...newSession, weekNumber: e.target.value })} required />
              {sessionError && <p style={styles.error}>{sessionError}</p>}
              <button style={styles.submitBtn} type="submit">Create Session + Table 1</button>
            </form>

            <h2 style={{ ...styles.sectionTitle, marginTop: 32 }}>All Sessions</h2>
            {(() => {
              const byWeek = new Map<number, typeof sessions>();
              for (const s of sessions) {
                if (!byWeek.has(s.weekNumber)) byWeek.set(s.weekNumber, []);
                byWeek.get(s.weekNumber)!.push(s);
              }
              const weeks = Array.from(byWeek.keys()).sort((a, b) => a - b);
              return weeks.map(w => (
                <div key={w} style={{ marginBottom: 24 }}>
                  <div style={styles.weekGroupHeader}>Week {w}</div>
                  {byWeek.get(w)!
                    .slice()
                    .sort((a, b) => new Date(a.label).getTime() - new Date(b.label).getTime() || a.id.localeCompare(b.id))
                    .map(s => (
                      <div key={s.id} style={styles.sessionCard}>
                        <div style={styles.sessionLabel}>{s.label}</div>
                        <div style={styles.sessionMeta}>{s.status}</div>
                        <div style={{ marginTop: 8, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                          {s.tables.map(t => t.status === 'closed' ? (
                            <span key={t.id} style={styles.tableTag}>
                              {t.label} (closed)
                            </span>
                          ) : (
                            <span
                              key={t.id}
                              style={{ ...styles.tableTag, cursor: 'pointer', ...styles.tableTagObserve }}
                              onClick={() => navigate(`/table/${t.id}`)}
                              title="Click to observe"
                            >
                              {t.label} ({t.status}) 👁
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              ));
            })()}
          </>
        )}

        {/* ROSTER TAB */}
        {tab === 'roster' && (
          <>
            <h2 style={styles.sectionTitle}>Upload Roster CSV</h2>
            <p style={styles.meta}>Required columns: berkeley_email, sid, first_name, last_name. Optional: section, enrollment_status.</p>
            <form onSubmit={handleRosterUpload} style={{ ...styles.form, marginTop: 16 }}>
              <input
                type="file"
                accept=".csv"
                style={styles.fileInput}
                onChange={e => setRosterFile(e.target.files?.[0] || null)}
              />
              {rosterFile && <p style={{ color: '#888', fontSize: 13 }}>Selected: {rosterFile.name}</p>}
              <button style={styles.submitBtn} type="submit" disabled={!rosterFile}>Upload Roster</button>
            </form>
            {rosterResult && <p style={{ color: '#4caf50', marginTop: 12, fontSize: 14 }}>{rosterResult}</p>}
          </>
        )}
      </div>

      {/* Override modal */}
      {overrideModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <h3 style={styles.modalTitle}>Override: {overrideModal.displayName}</h3>
            <form onSubmit={handleOverride} style={styles.form}>
              <select style={styles.input} value={override.type} onChange={e => setOverride({ ...override, type: e.target.value })}>
                <option value="attendance_minutes">Attendance Minutes</option>
                <option value="week_status">Week Status</option>
                <option value="balance">Chip Balance</option>
              </select>
              {(override.type === 'attendance_minutes' || override.type === 'week_status') && (
                <input style={styles.input} type="number" placeholder="Week number" value={override.weekNumber} onChange={e => setOverride({ ...override, weekNumber: e.target.value })} required />
              )}
              <input style={styles.input} placeholder={override.type === 'week_status' ? 'complete / incomplete / excused' : 'New value'} value={override.newValue} onChange={e => setOverride({ ...override, newValue: e.target.value })} required />
              <textarea style={{ ...styles.input, height: 80, resize: 'vertical' }} placeholder="Reason (required)" value={override.reason} onChange={e => setOverride({ ...override, reason: e.target.value })} required />
              {overrideError && <p style={styles.error}>{overrideError}</p>}
              <div style={{ display: 'flex', gap: 10 }}>
                <button style={styles.submitBtn} type="submit">Save Override</button>
                <button style={{ ...styles.submitBtn, background: '#333', color: '#aaa' }} type="button" onClick={() => setOverrideModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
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

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]) + ' refill';
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', background: '#0f0f1a', color: '#e0e0e0' },
  loading: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 32px', background: '#1a1a2e', borderBottom: '1px solid #2a2a4a' },
  logo: { fontSize: 18, fontWeight: 700, color: '#f5c842' },
  headerRight: { display: 'flex', alignItems: 'center', gap: 16 },
  name: { fontSize: 13, color: '#aaa' },
  exportBtn: { padding: '6px 14px', background: '#152d1a', border: '1px solid #4caf5040', borderRadius: 6, color: '#4caf50', cursor: 'pointer', fontSize: 13, textDecoration: 'none' },
  logoutBtn: { padding: '6px 14px', background: 'transparent', border: '1px solid #444', borderRadius: 6, color: '#888', cursor: 'pointer', fontSize: 13 },
  tabs: { display: 'flex', gap: 0, background: '#1a1a2e', borderBottom: '1px solid #2a2a4a', padding: '0 32px' },
  tab: { padding: '12px 20px', background: 'none', border: 'none', color: '#666', cursor: 'pointer', fontSize: 14, borderBottom: '2px solid transparent' },
  tabActive: { color: '#f5c842', borderBottomColor: '#f5c842' },
  content: { maxWidth: 1000, margin: '0 auto', padding: '28px 24px' },
  sectionTitle: { fontSize: 18, fontWeight: 600, color: '#f5c842', marginBottom: 16 },
  subTitle: { fontSize: 15, fontWeight: 600, color: '#aaa', marginBottom: 10 },
  meta: { fontSize: 13, color: '#666', marginBottom: 16 },
  tableWrapper: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { padding: '9px 14px', textAlign: 'left', fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '1px solid #2a2a4a' },
  tr: { borderBottom: '1px solid #1a1a2e' },
  td: { padding: '11px 14px', fontSize: 13 },
  overrideBtn: { padding: '4px 12px', background: '#2a2815', border: '1px solid #f5c84240', borderRadius: 6, color: '#f5c842', cursor: 'pointer', fontSize: 12 },
  backLink: { background: 'none', border: 'none', color: '#f5c842', cursor: 'pointer', fontSize: 14, marginBottom: 16, padding: 0 },
  intervalRow: { fontSize: 13, color: '#aaa', padding: '6px 0', borderBottom: '1px solid #1a1a2e' },
  form: { display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 480 },
  input: { padding: '10px 14px', background: '#0f0f1a', border: '1px solid #2a2a4a', borderRadius: 8, color: '#e0e0e0', fontSize: 14, outline: 'none', width: '100%' },
  label: { display: 'block', fontSize: 12, color: '#666', marginBottom: 4 },
  submitBtn: { padding: '11px 0', background: '#f5c842', color: '#0f0f1a', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer' },
  error: { color: '#ff6b6b', fontSize: 13 },
  fileInput: { padding: '8px 0', color: '#e0e0e0', fontSize: 13 },
  weekGroupHeader: { fontSize: 13, fontWeight: 700, color: '#f5c842', textTransform: 'uppercase' as const, letterSpacing: '0.07em', marginBottom: 8, paddingLeft: 2 },
  sessionCard: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 10, padding: 16, marginBottom: 12 },
  sessionLabel: { fontSize: 15, fontWeight: 600, color: '#e0e0e0' },
  sessionMeta: { fontSize: 12, color: '#666', marginTop: 4 },
  tableTag: { padding: '4px 10px', background: '#0f0f1a', border: '1px solid #333', borderRadius: 6, fontSize: 12, color: '#aaa' },
  tableTagObserve: { borderColor: '#4444aa', color: '#8888ff' },
  requestsBox: { background: '#1a1a10', border: '1px solid #f5c84240', borderRadius: 10, padding: '16px 20px', marginBottom: 24 },
  requestsTitle: { fontSize: 14, fontWeight: 700, color: '#f5c842', margin: '0 0 12px 0' },
  requestRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #2a2a1a' },
  requestName: { fontSize: 14, fontWeight: 600, color: '#e0e0e0' },
  requestMeta: { fontSize: 12, color: '#666' },
  refillBadge: { marginLeft: 8, padding: '2px 8px', background: '#2d1f00', border: '1px solid #f5c84240', borderRadius: 10, fontSize: 11, color: '#f5c842', fontWeight: 600 },
  approveBtn: { padding: '6px 16px', background: '#4caf50', border: 'none', borderRadius: 6, color: '#0f0f1a', fontWeight: 700, cursor: 'pointer', fontSize: 13, flexShrink: 0 },
  approveDisabledBtn: { padding: '6px 16px', background: '#2a3a1a', border: '1px solid #4caf5040', borderRadius: 6, color: '#4caf5080', fontWeight: 600, fontSize: 13, cursor: 'default', flexShrink: 0 },
  weekRow: { borderBottom: '1px solid #1a1a2e', marginBottom: 2 },
  weekHeader: { width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#1a1a2e', border: 'none', borderRadius: 8, padding: '12px 16px', cursor: 'pointer', marginBottom: 2 },
  weekLabel: { fontSize: 14, fontWeight: 600, color: '#e0e0e0' },
  weekMeta: { fontSize: 12, color: '#666' },
  weekStatus: { fontSize: 11, fontWeight: 600, textTransform: 'uppercase' as const, letterSpacing: '0.06em' },
  rosterTable: { background: '#12121e', borderRadius: '0 0 8px 8px', marginBottom: 8, padding: '0 4px 4px' },
  statsBar: { display: 'flex', alignItems: 'center', gap: 0, background: '#12122a', borderBottom: '1px solid #2a2a4a', padding: '10px 32px' },
  statItem: { display: 'flex', flexDirection: 'column' as const, alignItems: 'center', padding: '0 24px' },
  statLabel: { fontSize: 10, color: '#555', textTransform: 'uppercase' as const, letterSpacing: '0.08em', marginBottom: 2 },
  statValue: { fontSize: 15, color: '#ccc', fontFamily: 'monospace' },
  statDivider: { width: 1, height: 32, background: '#2a2a4a' },
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  modal: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 14, padding: 32, width: 420 },
  modalTitle: { fontSize: 16, fontWeight: 700, color: '#f5c842', marginBottom: 20 },
};
