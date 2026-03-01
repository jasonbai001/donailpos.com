import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';

interface SessionUser {
  account_id: string;
  username: string;
  display_name: string;
  role: string;
}

interface AuthContextType {
  user: SessionUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

const SESSION_KEY = 'nail-pos-session';

function generateToken() {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkSession();
  }, []);

  async function checkSession() {
    const token = localStorage.getItem(SESSION_KEY);
    if (!token) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase.rpc('validate_session', {
      p_session_token: token,
    });

    if (error || !data || data.length === 0) {
      localStorage.removeItem(SESSION_KEY);
      setLoading(false);
      return;
    }

    const row = data[0];
    setUser({
      account_id: row.account_id,
      username: row.username,
      display_name: row.display_name,
      role: row.role,
    });
    setLoading(false);
  }

  const login = useCallback(async (username: string, password: string) => {
    const token = generateToken();

    const { data, error } = await supabase.rpc('login_account', {
      p_username: username,
      p_password: password,
      p_ip_address: '',
      p_session_token: token,
    });

    if (error || !data || data.length === 0) {
      return { success: false, error: 'invalid_credentials' };
    }

    const row = data[0];
    localStorage.setItem(SESSION_KEY, row.session_token);
    setUser({
      account_id: row.account_id,
      username: row.username,
      display_name: row.display_name,
      role: row.role,
    });

    return { success: true };
  }, []);

  const logout = useCallback(async () => {
    const token = localStorage.getItem(SESSION_KEY);
    if (token) {
      await supabase.rpc('logout_session', { p_session_token: token });
      localStorage.removeItem(SESSION_KEY);
    }
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
