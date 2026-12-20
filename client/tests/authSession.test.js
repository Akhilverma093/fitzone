import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';

let tempDir = '';
let bundlePromise = null;

after(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

async function loadAuthSessionBundle() {
  if (bundlePromise) return bundlePromise;

  bundlePromise = (async () => {
    const cacheRoot = path.resolve('node_modules/.cache');
    await fs.mkdir(cacheRoot, { recursive: true });
    tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-auth34-test-'));
    const outfile = path.join(tempDir, 'AuthSession.bundle.mjs');

    await esbuild.build({
      stdin: {
        contents: `
          export {
            default as api,
            configureApiAuth,
            resetApiAuthState,
            readCookieValue,
            normalizeRequestPath,
            performSingleFlightRefresh,
          } from './src/services/api.js';
          export { authService } from './src/services/authService.js';
          export {
            AuthContext,
            AuthProvider,
            purgeLegacyStoredTokens,
          } from './src/context/AuthContext.jsx';
        `,
        resolveDir: path.resolve('.'),
        loader: 'js',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      jsx: 'automatic',
      define: {
        'import.meta.env.VITE_API_URL': '"http://localhost:5000/api"',
      },
      external: ['react', 'axios'],
      outfile,
    });

    return import(pathToFileURL(outfile).href);
  })();

  return bundlePromise;
}

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    get size() {
      return store.size;
    },
  };
}

function mountHookComponent(elementFactory) {
  const instanceHooks = new Map();
  const pendingEffects = [];
  let cleanups = [];
  let activeKey = '';
  let hookIndex = 0;

  const currentDispatcher =
    React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED
      .ReactCurrentDispatcher;

  function makeProxy() {
    return {
      useState(initial) {
        const stateList = instanceHooks.get(activeKey);
        const idx = hookIndex++;
        if (!(idx in stateList)) {
          stateList[idx] = typeof initial === 'function' ? initial() : initial;
        }
        const setState = (updater) => {
          stateList[idx] =
            typeof updater === 'function' ? updater(stateList[idx]) : updater;
        };
        return [stateList[idx], setState];
      },
      useCallback(fn) {
        return fn;
      },
      useMemo(fn) {
        return fn();
      },
      useRef(initial) {
        const stateList = instanceHooks.get(activeKey);
        const idx = hookIndex++;
        if (!(idx in stateList)) {
          stateList[idx] = { current: initial };
        }
        return stateList[idx];
      },
      useEffect(effect, deps) {
        const stateList = instanceHooks.get(activeKey);
        const idx = hookIndex++;
        const prev = stateList[idx];
        const changed =
          !prev ||
          !deps ||
          deps.length !== prev.deps.length ||
          deps.some((d, i) => !Object.is(d, prev.deps[i]));
        if (changed) {
          stateList[idx] = { deps: deps || [] };
          pendingEffects.push(effect);
        }
      },
      useContext(ctx) {
        return ctx._currentValue;
      },
    };
  }

  let latestContextValue = null;

  function walk(node, pathKey = 'root') {
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      if (!instanceHooks.has(pathKey)) {
        instanceHooks.set(pathKey, []);
      }
      activeKey = pathKey;
      hookIndex = 0;
      const out = node.type(node.props);
      return walk(out, `${pathKey}>${node.type.name || 'Fn'}`);
    }
    if (node.type && node.type.$$typeof && node.props && 'value' in node.props) {
      latestContextValue = node.props.value;
    }
    return node;
  }

  function render() {
    const prev = currentDispatcher.current;
    currentDispatcher.current = makeProxy();
    try {
      walk(elementFactory(), '0');
      return latestContextValue;
    } finally {
      currentDispatcher.current = prev;
    }
  }

  async function flushEffects() {
    while (pendingEffects.length > 0) {
      const fn = pendingEffects.shift();
      const cleanup = await fn();
      if (typeof cleanup === 'function') {
        cleanups.push(cleanup);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
    render();
  }

  function unmount() {
    while (cleanups.length > 0) {
      const cleanup = cleanups.pop();
      cleanup();
    }
  }

  return { render, flushEffects, unmount, getContext: () => latestContextValue };
}

describe('Phase 11C Stage 3.4 Frontend Cookie Auth & Single-Flight Refresh', () => {
  it('enforces withCredentials, cookie/memory CSRF attachment, and safe header behavior in api.js', async () => {
    const {
      api,
      configureApiAuth,
      resetApiAuthState,
      readCookieValue,
      normalizeRequestPath,
    } = await loadAuthSessionBundle();

    assert.equal(api.defaults.withCredentials, true);
    assert.equal(
      readCookieValue('fitzone_csrf', 'other=1; fitzone_csrf=sid1.nonce.sig'),
      'sid1.nonce.sig'
    );
    assert.equal(normalizeRequestPath('/api/auth/refresh?x=1'), '/auth/refresh');
    assert.equal(
      normalizeRequestPath('http://localhost:5000/api/auth/logout-all'),
      '/auth/logout-all'
    );

    const prevDocument = globalThis.document;
    const originalAdapter = api.defaults.adapter;
    const captured = [];

    try {
      globalThis.document = { cookie: 'fitzone_csrf=cookie_csrf_from_reload' };
      let currentToken = 'stale-or-active-jwt';
      let currentCsrf = null;

      configureApiAuth({
        getToken: () => currentToken,
        getCsrfToken: () => currentCsrf,
      });

      api.defaults.adapter = async (config) => {
        captured.push({
          method: config.method,
          url: config.url,
          withCredentials: config.withCredentials,
          auth: config.headers?.Authorization || config.headers?.get?.('Authorization') || null,
          csrf: config.headers?.['X-CSRF-Token'] || config.headers?.get?.('X-CSRF-Token') || null,
        });
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: true },
        };
      };

      // 1. /auth/refresh falls back to document.cookie fitzone_csrf and never attaches Bearer
      await api.post('/auth/refresh', null, { skipAuthRefresh: true });
      assert.equal(captured[0].withCredentials, true);
      assert.equal(captured[0].auth, null);
      assert.equal(captured[0].csrf, 'cookie_csrf_from_reload');

      // 2. When in-memory CSRF exists, /auth/logout prefers memory CSRF + attaches Bearer if present
      currentCsrf = 'memory_csrf_token_val';
      await api.post('/auth/logout', null, { skipAuthRefresh: true });
      assert.equal(captured[1].csrf, 'memory_csrf_token_val');
      assert.equal(captured[1].auth, 'Bearer stale-or-active-jwt');

      // 3. /auth/logout-all attaches both Bearer and X-CSRF-Token
      await api.post('/auth/logout-all');
      assert.equal(captured[2].csrf, 'memory_csrf_token_val');
      assert.equal(captured[2].auth, 'Bearer stale-or-active-jwt');

      // 4. Regular API GET/POST routes do not attach X-CSRF-Token
      await api.get('/auth/me');
      await api.post('/payments/create-order', { planId: 'p1' });
      assert.equal(captured[3].csrf, null);
      assert.equal(captured[4].csrf, null);
      assert.equal(captured[4].auth, 'Bearer stale-or-active-jwt');
    } finally {
      api.defaults.adapter = originalAdapter;
      globalThis.document = prevDocument;
      resetApiAuthState();
    }
  });

  it('deduplicates concurrent 401 responses into one /auth/refresh call and replays all queued requests', async () => {
    const { api, configureApiAuth, resetApiAuthState } =
      await loadAuthSessionBundle();
    const originalAdapter = api.defaults.adapter;

    let accessToken = 'expired-access-token';
    let csrfToken = 'old-csrf';
    let refreshCount = 0;
    let unauthorizedCount = 0;
    const retriedAuthHeaders = [];

    configureApiAuth({
      getToken: () => accessToken,
      getCsrfToken: () => csrfToken,
      setAuthSession: (next) => {
        accessToken = next.token;
        csrfToken = next.csrfToken;
      },
      onUnauthorized: () => {
        unauthorizedCount += 1;
      },
    });

    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            token: 'fresh-access-token',
            csrfToken: 'fresh-csrf',
            user: { id: 'u1', name: 'Aarav', role: 'user' },
          },
        };
      }

      const authHeader =
        config.headers?.Authorization || config.headers?.get?.('Authorization');
      if (authHeader !== 'Bearer fresh-access-token') {
        const err = new Error('Unauthorized');
        err.config = config;
        err.response = {
          status: 401,
          data: { success: false, message: 'Token expired.' },
        };
        throw err;
      }

      retriedAuthHeaders.push({ url: config.url, authHeader });
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: { success: true, path: config.url },
      };
    };

    try {
      const results = await Promise.all([
        api.get('/users/profile'),
        api.get('/memberships/current'),
        api.get('/payments/history'),
      ]);

      assert.equal(refreshCount, 1);
      assert.equal(unauthorizedCount, 0);
      assert.equal(accessToken, 'fresh-access-token');
      assert.equal(csrfToken, 'fresh-csrf');
      assert.equal(results.length, 3);
      assert.equal(retriedAuthHeaders.length, 3);
      assert.ok(
        retriedAuthHeaders.every(
          (entry) => entry.authHeader === 'Bearer fresh-access-token'
        )
      );
    } finally {
      api.defaults.adapter = originalAdapter;
      resetApiAuthState();
    }
  });

  it('prevents infinite refresh loops on /auth/login, /auth/refresh, and failed retry responses', async () => {
    const { api, authService, configureApiAuth, resetApiAuthState } =
      await loadAuthSessionBundle();
    const originalAdapter = api.defaults.adapter;

    let refreshAttempts = 0;
    let unauthorizedCalls = 0;
    let failRefresh = true;

    configureApiAuth({
      getToken: () => 'expired-token',
      onUnauthorized: () => {
        unauthorizedCalls += 1;
      },
    });

    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshAttempts += 1;
        if (failRefresh) {
          const err = new Error('Refresh rejected');
          err.config = config;
          err.response = {
            status: 401,
            data: { success: false, message: 'Session revoked.' },
          };
          throw err;
        }
        return {
          status: 200,
          headers: {},
          config,
          data: { token: 'new-token', csrfToken: 'new-csrf' },
        };
      }

      const err = new Error('Unauthorized');
      err.config = config;
      err.response = {
        status: 401,
        data: { success: false, message: 'Invalid credentials or unauthorized.' },
      };
      throw err;
    };

    try {
      // 1. Wrong password on /auth/login must NEVER trigger /auth/refresh or onUnauthorized
      await assert.rejects(
        () => authService.login({ email: 'a@b.com', password: 'wrong' }),
        (err) => err.status === 401
      );
      await assert.rejects(
        () => authService.resetPassword('tok123', { password: 'Password123' }),
        (err) => err.status === 401
      );
      assert.equal(refreshAttempts, 0);
      assert.equal(unauthorizedCalls, 0);

      // 2. Protected route 401 -> /auth/refresh 401 clears session once and stops without looping
      await assert.rejects(
        () => api.get('/users/profile'),
        (err) => err.status === 401
      );
      assert.equal(refreshAttempts, 1);
      assert.equal(unauthorizedCalls, 1);

      // 3. Protected route 401 -> /auth/refresh 200 -> retry STILL returns 401 -> no second refresh!
      failRefresh = false;
      refreshAttempts = 0;
      await assert.rejects(
        () => api.get('/users/profile'),
        (err) => err.status === 401
      );
      assert.equal(refreshAttempts, 1);
    } finally {
      api.defaults.adapter = originalAdapter;
      resetApiAuthState();
    }
  });

  it('stores tokens strictly in memory in AuthProvider, purges legacy Web Storage, and supports reload + logoutAll', async () => {
    const { api, AuthProvider, resetApiAuthState } =
      await loadAuthSessionBundle();
    const originalAdapter = api.defaults.adapter;

    const prevLocalStorage = globalThis.localStorage;
    const prevSessionStorage = globalThis.sessionStorage;
    const prevDocument = globalThis.document;
    const prevNavigatorDesc = Object.getOwnPropertyDescriptor(
      globalThis,
      'navigator'
    );
    const prevBroadcastChannel = globalThis.BroadcastChannel;

    const mockLocal = createMemoryStorage({ fitzone_auth_token: 'legacy-ls-jwt' });
    const mockSession = createMemoryStorage({ fitzone_auth_token: 'legacy-ss-jwt' });
    const postedBroadcasts = [];
    let lockCalls = 0;
    const requestLog = [];

    globalThis.localStorage = mockLocal;
    globalThis.sessionStorage = mockSession;
    globalThis.document = { cookie: 'fitzone_csrf=reload-csrf-cookie' };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      writable: true,
      value: {
        locks: {
          async request(_name, fn) {
            lockCalls += 1;
            return fn();
          },
        },
      },
    });
    globalThis.BroadcastChannel = class MockBroadcastChannel {
      postMessage(msg) {
        postedBroadcasts.push(msg);
      }
      close() {}
    };

    let bootstrapRefreshAuthorized = true;

    api.defaults.adapter = async (config) => {
      requestLog.push({
        url: config.url,
        method: config.method,
        auth: config.headers?.Authorization || config.headers?.get?.('Authorization') || null,
        csrf: config.headers?.['X-CSRF-Token'] || config.headers?.get?.('X-CSRF-Token') || null,
        data: config.data ? JSON.parse(config.data) : null,
      });

      if (config.url === '/auth/refresh') {
        if (!bootstrapRefreshAuthorized) {
          const err = new Error('No session');
          err.config = config;
          err.response = { status: 401, data: { message: 'Missing token' } };
          throw err;
        }
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            token: 'bootstrapped-mem-jwt',
            csrfToken: 'bootstrapped-mem-csrf',
            user: { id: 'u1', name: 'Bootstrapped User', role: 'user' },
          },
        };
      }

      if (config.url === '/auth/login') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            token: 'login-mem-jwt',
            csrfToken: 'login-mem-csrf',
            user: { id: 'u1', name: 'Logged User', role: 'user' },
          },
        };
      }

      if (config.url === '/auth/register') {
        return {
          status: 201,
          headers: {},
          config,
          data: {
            success: true,
            token: 'register-mem-jwt',
            csrfToken: 'register-mem-csrf',
            user: { id: 'u2', name: 'New User', role: 'user' },
          },
        };
      }

      if (config.url === '/auth/logout' || config.url === '/auth/logout-all') {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true },
        };
      }

      throw new Error(`Unexpected request: ${config.url}`);
    };

    const mounted = mountHookComponent(() =>
      React.createElement(AuthProvider, null, React.createElement('div'))
    );

    try {
      // Initial render before hydration finishes: legacy storage is cleared on mount effect
      const loadingCtx = mounted.render();
      assert.equal(loadingCtx.loading, true);
      assert.equal(loadingCtx.isAuthenticated, false);

      await mounted.flushEffects();

      // 1. Legacy storage purged and bootstrapped strictly into memory
      assert.equal(mockLocal.getItem('fitzone_auth_token'), null);
      assert.equal(mockSession.getItem('fitzone_auth_token'), null);
      assert.equal(mockLocal.size, 0);
      assert.equal(mockSession.size, 0);
      assert.equal(lockCalls, 1);

      let ctx = mounted.getContext();
      assert.equal(ctx.loading, false);
      assert.equal(ctx.isAuthenticated, true);
      assert.equal(ctx.token, 'bootstrapped-mem-jwt');
      assert.equal(ctx.user.name, 'Bootstrapped User');
      assert.equal(requestLog[0].url, '/auth/refresh');
      assert.equal(requestLog[0].csrf, 'reload-csrf-cookie');

      // 2. Login even with rememberMe=true writes ZERO tokens to Web Storage
      await ctx.login({
        email: 'user@fitzone.in',
        password: 'Password123',
        rememberMe: true,
      });
      ctx = mounted.render();
      assert.equal(ctx.token, 'login-mem-jwt');
      assert.equal(mockLocal.size, 0);
      assert.equal(mockSession.size, 0);
      assert.equal(requestLog[1].data.rememberMe, true);

      // 3. Logout sends X-CSRF-Token and clears memory state
      await ctx.logout();
      ctx = mounted.render();
      assert.equal(ctx.isAuthenticated, false);
      assert.equal(ctx.token, null);
      assert.equal(requestLog[2].url, '/auth/logout');
      assert.equal(requestLog[2].csrf, 'login-mem-csrf');

      // 4. Register updates memory only, and logoutAll sends Bearer + X-CSRF-Token
      await ctx.register({
        name: 'New User',
        email: 'new@fitzone.in',
        phone: '9876543210',
        password: 'Password123',
      });
      ctx = mounted.render();
      assert.equal(ctx.token, 'register-mem-jwt');
      assert.equal(mockLocal.size, 0);
      assert.equal(mockSession.size, 0);

      await ctx.logoutAll();
      ctx = mounted.render();
      assert.equal(ctx.isAuthenticated, false);
      assert.equal(ctx.token, null);
      assert.equal(requestLog[4].url, '/auth/logout-all');
      assert.equal(requestLog[4].auth, 'Bearer register-mem-jwt');
      assert.equal(requestLog[4].csrf, 'register-mem-csrf');
      assert.ok(postedBroadcasts.some((m) => m.type === 'SESSION_CLEARED'));
      assert.ok(postedBroadcasts.some((m) => m.type === 'SESSION_UPDATED'));

      // 5. Cold reload without refresh cookie finishes with loading=false, unauthenticated
      mounted.unmount();
      bootstrapRefreshAuthorized = false;
      const coldMount = mountHookComponent(() =>
        React.createElement(AuthProvider, null, React.createElement('div'))
      );
      try {
        coldMount.render();
        await coldMount.flushEffects();
        const coldCtx = coldMount.getContext();
        assert.equal(coldCtx.loading, false);
        assert.equal(coldCtx.isAuthenticated, false);
        assert.equal(coldCtx.user, null);
        assert.equal(coldCtx.token, null);
      } finally {
        coldMount.unmount();
      }
    } finally {
      mounted.unmount();
      api.defaults.adapter = originalAdapter;
      globalThis.localStorage = prevLocalStorage;
      globalThis.sessionStorage = prevSessionStorage;
      globalThis.document = prevDocument;
      if (prevNavigatorDesc) {
        Object.defineProperty(globalThis, 'navigator', prevNavigatorDesc);
      } else {
        delete globalThis.navigator;
      }
      globalThis.BroadcastChannel = prevBroadcastChannel;
      resetApiAuthState();
    }
  });

  it('sends valid JSON object {} on /auth/refresh & /auth/logout, preserves single-flight promise across StrictMode configureApiAuth, and keeps active session on temporary network errors', async () => {
    const {
      api,
      authService,
      configureApiAuth,
      performSingleFlightRefresh,
      resetApiAuthState,
    } = await loadAuthSessionBundle();
    const originalAdapter = api.defaults.adapter;

    const recordedPayloads = [];
    let refreshCount = 0;
    let unauthorizedCount = 0;
    let refreshMode = 'success';

    configureApiAuth({
      getToken: () => 'active-jwt',
      getCsrfToken: () => 'active-csrf',
      setAuthSession: () => {},
      onUnauthorized: () => {
        unauthorizedCount += 1;
      },
    });

    api.defaults.adapter = async (config) => {
      recordedPayloads.push({
        url: config.url,
        data: config.data,
        withCredentials: config.withCredentials,
      });

      if (config.url === '/auth/refresh') {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));

        if (refreshMode === 'network_error') {
          const netErr = new Error('Network Error');
          netErr.code = 'ERR_NETWORK';
          netErr.config = config;
          throw netErr;
        }
        if (refreshMode === 'server_503') {
          const srvErr = new Error('Service Unavailable');
          srvErr.config = config;
          srvErr.response = { status: 503, data: { message: 'Temporary outage' } };
          throw srvErr;
        }

        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            token: 'restored-jwt',
            csrfToken: 'restored-csrf',
            user: { id: 'u1', role: 'user' },
          },
        };
      }

      if (config.url === '/auth/logout') {
        return { status: 200, headers: {}, config, data: { success: true } };
      }

      const unauth = new Error('Unauthorized');
      unauth.config = config;
      unauth.response = { status: 401, data: { message: 'Expired' } };
      throw unauth;
    };

    try {
      // 1. StrictMode remount calling configureApiAuth() while refresh is in-flight must NOT start a second /auth/refresh!
      const p1 = performSingleFlightRefresh();
      configureApiAuth({
        getToken: () => 'active-jwt',
        getCsrfToken: () => 'active-csrf',
        setAuthSession: () => {},
        onUnauthorized: () => {
          unauthorizedCount += 1;
        },
      });
      const p2 = performSingleFlightRefresh();
      const [r1, r2] = await Promise.all([p1, p2]);
      assert.equal(refreshCount, 1);
      assert.equal(r1.token, 'restored-jwt');
      assert.equal(r2.token, 'restored-jwt');

      // 2. Auth payloads must be JSON '{}' (never literal 'null' rejected 400 by express.json())
      await authService.refresh();
      await authService.logout();
      const refreshEntry = recordedPayloads.find((e) => e.url === '/auth/refresh');
      const logoutEntry = recordedPayloads.find((e) => e.url === '/auth/logout');
      assert.equal(refreshEntry.data, '{}');
      assert.equal(logoutEntry.data, '{}');
      assert.equal(refreshEntry.withCredentials, true);

      // 3. Temporary network error and 503 during refresh must NOT call onUnauthorized / wipe session
      refreshMode = 'network_error';
      await assert.rejects(
        () => api.get('/users/profile'),
        (err) => /Network Error/.test(err.normalizedMessage)
      );
      assert.equal(unauthorizedCount, 0);

      refreshMode = 'server_503';
      await assert.rejects(
        () => api.get('/users/profile'),
        (err) => err.status === 503
      );
      assert.equal(unauthorizedCount, 0);
    } finally {
      api.defaults.adapter = originalAdapter;
      resetApiAuthState();
    }
  });
});
