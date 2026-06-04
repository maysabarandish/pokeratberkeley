import { create } from 'zustand';
import axios from 'axios';

interface AuthUser {
  id: string;
  displayName: string;
  accountType: 'enrolled_student' | 'staff';
  staffTitle?: string;
  chipBalance: number;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<boolean>;
  updateBalance: (balance: number) => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,

  login: async (email, password) => {
    const res = await axios.post('/api/auth/login', { email, password }, { withCredentials: true });
    set({ user: res.data.user, accessToken: res.data.accessToken });
  },

  logout: async () => {
    await axios.post('/api/auth/logout', {}, {
      headers: { Authorization: `Bearer ${get().accessToken}` },
      withCredentials: true,
    });
    set({ user: null, accessToken: null });
  },

  refresh: async () => {
    try {
      const res = await axios.post('/api/auth/refresh', {}, { withCredentials: true });
      const meRes = await axios.get('/api/auth/me', {
        headers: { Authorization: `Bearer ${res.data.accessToken}` },
      });
      set({ accessToken: res.data.accessToken, user: meRes.data });
      return true;
    } catch {
      set({ user: null, accessToken: null });
      return false;
    }
  },

  updateBalance: (balance) => {
    const u = get().user;
    if (u) set({ user: { ...u, chipBalance: balance } });
  },
}));
