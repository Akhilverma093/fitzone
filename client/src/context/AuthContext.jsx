import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { configureApiAuth, performSingleFlightRefresh } from '../services/api';
import { authService } from '../services/authService';

export const AuthContext = createContext(null);

const LEGACY_TOKEN_STORAGE_KEY = 'fitzone_auth_token';
const AUTH_BROADCAST_CHANNEL = 'fitzone_auth';

/**
 * Purges any legacy Step 2 Web Storage JWTs so tokens never persist outside memory.
 */
export function purgeLegacyStoredTokens() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState(null);

  const tokenRef = useRef(null);
  const csrfTokenRef = useRef(null);
  const channelRef = useRef(null);
  const hadSessionRef = useRef(false);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const broadcastAuthEvent = useCallback((message) => {
    try {
      channelRef.current?.postMessage(message);
    } catch {
      // Ignore BroadcastChannel errors on closed channels
    }
  }, []);

  const applyAuthSession = useCallback(
    (
      { user: nextUser = null, token: nextToken = null, csrfToken = null } = {},
      { broadcast = false } = {}
    ) => {
      purgeLegacyStoredTokens();
      tokenRef.current = nextToken || null;
      csrfTokenRef.current = csrfToken || null;
      if (nextToken) {
        hadSessionRef.current = true;
        setSessionNotice(null);
      }
      setToken(nextToken || null);
      setUser(nextUser || null);

      if (broadcast && nextToken) {
        broadcastAuthEvent({
          type: 'SESSION_UPDATED',
          user: nextUser || null,
          token: nextToken,
          csrfToken: csrfToken || null,
        });
      }
    },
    [broadcastAuthEvent]
  );

  const clearSession = useCallback(
    ({ broadcast = false, notice = undefined } = {}) => {
      purgeLegacyStoredTokens();
      tokenRef.current = null;
      csrfTokenRef.current = null;
      hadSessionRef.current = false;
      setToken(null);
      setUser(null);

      if (notice !== undefined) {
        setSessionNotice(notice);
      }

      if (broadcast) {
        broadcastAuthEvent({
          type: 'SESSION_CLEARED',
          notice: notice !== undefined ? notice : null,
        });
      }
    },
    [broadcastAuthEvent]
  );

  const handleUnauthorized = useCallback(
    (reasonPayload = null) => {
      const wasAuthenticated = hadSessionRef.current;
      const expiredNotice = wasAuthenticated
        ? {
            type: 'error',
            message:
              reasonPayload?.status === 403 && reasonPayload?.message
                ? reasonPayload.message
                : 'Your session has expired. Please log in again.',
          }
        : null;

      clearSession({
        broadcast: wasAuthenticated,
        notice: expiredNotice,
      });
    },
    [clearSession]
  );

  useEffect(() => {
    configureApiAuth({
      getToken: () => tokenRef.current,
      getCsrfToken: () => csrfTokenRef.current,
      setAuthSession: (payload) => applyAuthSession(payload, { broadcast: true }),
      onUnauthorized: handleUnauthorized,
    });
  }, [applyAuthSession, handleUnauthorized]);

  useEffect(() => {
    purgeLegacyStoredTokens();

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
      channelRef.current = channel;
      channel.onmessage = (event) => {
        const msg = event?.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'SESSION_UPDATED' && msg.token) {
          applyAuthSession(
            {
              user: msg.user || null,
              token: msg.token,
              csrfToken: msg.csrfToken || null,
            },
            { broadcast: false }
          );
          setLoading(false);
        } else if (msg.type === 'SESSION_CLEARED') {
          clearSession({
            broadcast: false,
            ...(msg.notice ? { notice: msg.notice } : {}),
          });
          setLoading(false);
        }
      };
    }

    let active = true;

    async function hydrateSession() {
      if (tokenRef.current) {
        if (active) setLoading(false);
        return;
      }
      try {
        const data = await performSingleFlightRefresh();
        if (active && data?.token) {
          applyAuthSession(
            {
              user: data.user || null,
              token: data.token,
              csrfToken: data.csrfToken || null,
            },
            { broadcast: true }
          );
        }
      } catch (error) {
        const status = error?.response?.status;
        if (active && (status === 401 || status === 403 || !tokenRef.current)) {
          clearSession({ broadcast: false });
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
      if (channel) {
        channel.close();
        if (channelRef.current === channel) {
          channelRef.current = null;
        }
      }
    };
  }, [applyAuthSession, clearSession]);

  const register = useCallback(
    async ({ name, email, phone, password }) => {
      const data = await authService.register({ name, email, phone, password });
      applyAuthSession(
        {
          user: data.user,
          token: data.token,
          csrfToken: data.csrfToken || null,
        },
        { broadcast: true }
      );
      return data.user;
    },
    [applyAuthSession]
  );

  const login = useCallback(
    async ({ email, password, rememberMe = false }) => {
      const data = await authService.login({ email, password, rememberMe });
      applyAuthSession(
        {
          user: data.user,
          token: data.token,
          csrfToken: data.csrfToken || null,
        },
        { broadcast: true }
      );
      return data.user;
    },
    [applyAuthSession]
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Clear local session regardless of network failure
    } finally {
      clearSession({ broadcast: true, notice: null });
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    const data = await authService.logoutAll();
    clearSession({
      broadcast: true,
      notice: {
        type: 'info',
        message:
          'You have been signed out from all devices. Please log in again.',
      },
    });
    return data;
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
      sessionNotice,
      isAuthenticated: Boolean(user && token),
      register,
      login,
      logout,
      logoutAll,
      refreshUser,
      clearSession,
      clearSessionNotice,
    }),
    [
      user,
      token,
      loading,
      sessionNotice,
      register,
      login,
      logout,
      logoutAll,
      refreshUser,
      clearSession,
      clearSessionNotice,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
