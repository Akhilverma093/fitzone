import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { configureApiAuth } from '../services/api';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(false);

  const loginPlaceholder = useCallback(async (userData = null, authToken = null) => {
    // Phase 4 will replace this placeholder with real backend JWT authentication
    setUser(userData);
    setToken(authToken);
  }, []);

  const logoutPlaceholder = useCallback(() => {
    // Phase 4 will clear persisted session/tokens and notify backend if required
    setUser(null);
    setToken(null);
  }, []);

  useEffect(() => {
    configureApiAuth({
      getToken: () => token,
      onUnauthorized: logoutPlaceholder,
    });
  }, [token, logoutPlaceholder]);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      setLoading,
      isAuthenticated: Boolean(user),
      login: loginPlaceholder,
      logout: logoutPlaceholder,
    }),
    [user, token, loading, loginPlaceholder, logoutPlaceholder]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
