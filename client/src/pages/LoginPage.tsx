import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const login = useAuthStore(s => s.login);
  const user = useAuthStore(s => s.user);
  const navigate = useNavigate();

  if (user) {
    navigate(user.accountType === 'staff' ? '/staff' : '/');
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      const u = useAuthStore.getState().user;
      navigate(u?.accountType === 'staff' ? '/staff' : '/');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <h1 style={styles.title}>Poker@Berkeley</h1>
        <p style={styles.subtitle}>STAT 198: Introduction to Poker Theory</p>
        <form onSubmit={handleSubmit} style={styles.form}>
          <input
            style={styles.input}
            type="email"
            placeholder="Berkeley Email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
          />
          <input
            style={styles.input}
            type="password"
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
          />
          {error && <p style={styles.error}>{error}</p>}
          <button style={styles.button} type="submit" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
        <p style={styles.link}>
          New student? <Link to="/claim" style={styles.a}>Claim your account</Link>
        </p>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f0f1a' },
  card: { background: '#1a1a2e', border: '1px solid #2a2a4a', borderRadius: 12, padding: 40, width: 380, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' },
  title: { fontSize: 28, fontWeight: 700, color: '#f5c842', textAlign: 'center', marginBottom: 4 },
  subtitle: { fontSize: 13, color: '#888', textAlign: 'center', marginBottom: 32 },
  form: { display: 'flex', flexDirection: 'column', gap: 12 },
  input: { padding: '12px 16px', background: '#0f0f1a', border: '1px solid #333', borderRadius: 8, color: '#e0e0e0', fontSize: 15, outline: 'none' },
  button: { padding: '13px 0', background: '#f5c842', color: '#0f0f1a', border: 'none', borderRadius: 8, fontSize: 15, fontWeight: 700, cursor: 'pointer', marginTop: 4 },
  error: { color: '#ff6b6b', fontSize: 13, textAlign: 'center' },
  link: { marginTop: 20, textAlign: 'center', fontSize: 13, color: '#888' },
  a: { color: '#f5c842', textDecoration: 'none' },
};
