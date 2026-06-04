import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';

export default function ClaimPage() {
  const [email, setEmail] = useState('');
  const [sid, setSid] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) { setError('Passwords do not match'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      await api.post('/accounts/claim', { email, sid, password });
      setSuccess(true);
      setTimeout(() => navigate('/login'), 2500);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to claim account');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div style={styles.container}>
        <div style={styles.card}>
          <div style={{ fontSize: 48, textAlign: 'center' }}>✓</div>
          <h2 style={{ ...styles.title, fontSize: 22, marginTop: 12 }}>Account created!</h2>
          <p style={{ color: '#888', textAlign: 'center', marginTop: 8 }}>Redirecting to login…</p>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <h1 style={styles.title}>Claim Your Account</h1>
        <p style={styles.subtitle}>Enter your Berkeley email and Student ID to activate your account.</p>
        <form onSubmit={handleSubmit} style={styles.form}>
          <input style={styles.input} type="email" placeholder="Berkeley Email (@berkeley.edu)" value={email} onChange={e => setEmail(e.target.value)} required />
          <input style={styles.input} type="text" placeholder="Student ID (SID)" value={sid} onChange={e => setSid(e.target.value)} required />
          <input style={styles.input} type="password" placeholder="Choose a password (min 8 chars)" value={password} onChange={e => setPassword(e.target.value)} required />
          <input style={styles.input} type="password" placeholder="Confirm password" value={confirm} onChange={e => setConfirm(e.target.value)} required />
          {error && <p style={styles.error}>{error}</p>}
          <button style={styles.button} type="submit" disabled={loading}>{loading ? 'Creating account…' : 'Claim Account'}</button>
        </form>
        <p style={styles.link}>Already claimed? <Link to="/login" style={styles.a}>Sign in</Link></p>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f0f1a' },
  card: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 12, padding: 40, width: 400, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' },
  title: { fontSize: 24, fontWeight: 700, color: '#f5c842', textAlign: 'center', marginBottom: 4 },
  subtitle: { fontSize: 13, color: '#888', textAlign: 'center', marginBottom: 28, lineHeight: 1.5 },
  form: { display: 'flex', flexDirection: 'column', gap: 12 },
  input: { padding: '12px 16px', background: '#0f0f1a', border: '1px solid #333', borderRadius: 8, color: '#e0e0e0', fontSize: 15 },
  button: { padding: '13px 0', background: '#f5c842', color: '#0f0f1a', border: 'none', borderRadius: 8, fontSize: 15, fontWeight: 700, cursor: 'pointer', marginTop: 4 },
  error: { color: '#ff6b6b', fontSize: 13, textAlign: 'center' },
  link: { marginTop: 20, textAlign: 'center', fontSize: 13, color: '#888' },
  a: { color: '#f5c842', textDecoration: 'none' },
};
