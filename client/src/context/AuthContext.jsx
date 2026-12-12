import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { configureApiAuth } from '../services/api';
import { authService } from '../services/authService';

export const AuthContext = createContext(null);

const TOKEN_STORAGE_KEY = 'fitzone_auth_token';

function readStoredToken() {
  try {
    return (
      localStorage.getItem(TOKEN_STORAGE_KEY) ||
      sessionStorage.getItem(TOKEN_STORAGE_KEY) ||
      null
    );
  } catch {
    return null;
  }
}

function persistToken(token, rememberMe = true) {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    if (rememberMe) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function AuthProvider({ children }) {
  const initialToken = readStoredToken();
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(initialToken);
  const [loading, setLoading] = useState(Boolean(initialToken));

  const tokenRef = useRef(token);
  tokenRef.current = token;

  const clearSession = useCallback(() => {
    persistToken(null);
    tokenRef.current = null;
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    configureApiAuth({
      getToken: () => tokenRef.current,
      onUnauthorized: clearSession,
    });
  }, [clearSession]);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      if (!tokenRef.current) {
        if (active) setLoading(false);
        return;
      }
      try {
        const data = await authService.getMe();
        if (active) {
          setUser(data.user || null);
        }
      } catch {
        if (active) {
          clearSession();
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    hydrateSession();
    return () => {
      active = false;
    };
  }, [clearSession]);

  const register = useCallback(async ({ name, email, phone, password }) => {
    const data = await authService.register({ name, email, phone, password });
    persistToken(data.token, true);
    tokenRef.current = data.token;
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(async ({ email, password, rememberMe = false }) => {
    const data = await authService.login({ email, password, rememberMe });
    persistToken(data.token, rememberMe);
    tokenRef.current = data.token;
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (tokenRef.current) {
        await authService.logout();
      }
    } catch {
      // Clear local session regardless of network failure
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    if (!tokenRef.current) return null;
    const data = await authService.getMe();
    setUser(data.user || null);
    return data.user;
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(user && token),
      register,
      login,
      logout,
      refreshUser,
    }),
    [user, token, loading, register, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
