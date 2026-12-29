import { translate as ui, useLanguage } from '../i18n/locale';
import { evaluation } from '../services/evaluation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  clearStoredToken,
  onProfileRevisionChanged,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../services/api';
import { obsolete, readQueue } from '../services/readQueue';
import { startLive, observe } from '../services/live';
import { loginAccount, logoutAccount } from '../services/authService';
import { fetchCurrentUser } from '../services/userService';
import type { LoginRequest, UserResponse } from '../types/auth';

interface AuthContextValue {
  features: ReturnType<typeof evaluation>;
  user: UserResponse | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginRequest) => Promise<UserResponse>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserResponse | null>;
  setUser: (user: UserResponse) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  useLanguage();
  const [features,setFeatures] = useState(()=>evaluation());
  const {live,calendar} = features;
  const [user, setUser] = useState<UserResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const clearSession = useCallback(() => {
    clearStoredToken();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const refreshUser = useCallback(async (): Promise<UserResponse | null> => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return null;
    }
    try {
      const {user:current,features:settings} = await fetchCurrentUser();
      if (token !== getStoredToken()) return null;
      setFeatures(settings);
      setUser(current);
      return current;
    } catch {
      if (token === getStoredToken()) clearSession();
      return null;
    } finally {
      if (!getStoredToken() || token === getStoredToken()) setIsLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    const initial = window.setTimeout(() => void refreshUser(), 0);
    return () => window.clearTimeout(initial);
  }, [refreshUser]);

  const [readyFor, setReadyFor] = useState<string>();
  const [stale, setStale] = useState(false);
  const userId = user?.id;
  const businessId = user?.businessId;
  useEffect(() => {
    if (!live || !user) { setReadyFor(undefined); setStale(false); return; }
    setStale(false);
    const stop = startLive(user, calendar, clearSession, setStale, () => setReadyFor(user.id));
    const session = readQueue(async signal => {
      const token = getStoredToken();
      if (!token) return;
      try {
        const {user:current} = await fetchCurrentUser(signal);
        if (!obsolete(signal) && token === getStoredToken()) {
          setUser(previous => JSON.stringify(previous) === JSON.stringify(current) ? previous : current);
        }
      } catch {
        if (!obsolete(signal) && token === getStoredToken()) setStale(true);
      }
    });
    onProfileRevisionChanged(session.invalidate);
    const off = observe((h, scheduled) => {
      // Multi-query views receive profile revisions on their regular REST reads.
      if (scheduled && ['/admin', '/matches'].includes(location.pathname)) return;
      if (!h || h.ids.userId === userId || (h.type === 'BUSINESS_CHANGED' && h.ids.businessId === businessId)) {
        session.invalidate();
      }
    });
    return () => { onProfileRevisionChanged(); stop?.(); off(); session.dispose(); };
  }, [userId, businessId, live, calendar, clearSession]);

  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === 'wastetrade_access_token' || event.key === null) {
        setUser(null);
        void refreshUser();
      }
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [refreshUser]);

  const login = useCallback(async (credentials: LoginRequest): Promise<UserResponse> => {
    const session = await loginAccount(credentials);
    setStoredToken(session.accessToken);
    setFeatures(session.features);
    setUser(session.user);
    return session.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await logoutAccount();
      }
    } catch {
      // Clear local session even if the server session has already expired
    } finally {
      clearSession();
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        features,
        isAuthenticated: Boolean(user),
        isLoading,
        login,
        logout,
        refreshUser,
        setUser,
      }}
    >
      {user && stale && <div role="status" className="fixed bottom-4 left-4 z-50 rounded bg-ink px-3 py-2 text-sm text-white">
        {ui("Reconnecting. Displayed data may be out of date.")}
      </div>}
      {live && user && user.id !== readyFor ? <p role="status">{ui("Connecting…")}</p> : children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
