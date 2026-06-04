import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import LoginPage from './pages/LoginPage';
import ClaimPage from './pages/ClaimPage';
import StudentDashboard from './pages/StudentDashboard';
import TablePage from './pages/TablePage';
import StaffDashboard from './pages/StaffDashboard';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const user = useAuthStore(s => s.user);
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireStaff({ children }: { children: React.ReactNode }) {
  const user = useAuthStore(s => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (user.accountType !== 'staff') return <Navigate to="/" replace />;
  return <>{children}</>;
}

function HomeRedirect() {
  const user = useAuthStore(s => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (user.accountType === 'staff') return <Navigate to="/staff" replace />;
  return <StudentDashboard />;
}

export default function App() {
  const refresh = useAuthStore(s => s.refresh);
  const [ready, setReady] = React.useState(false);

  useEffect(() => {
    refresh().finally(() => setReady(true));
  }, []);

  if (!ready) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f0f1a', color: '#f5c842', fontSize: 18 }}>
      Loading…
    </div>
  );

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/claim" element={<ClaimPage />} />
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/table/:tableId" element={<RequireAuth><TablePage /></RequireAuth>} />
        <Route path="/staff" element={<RequireStaff><StaffDashboard /></RequireStaff>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
