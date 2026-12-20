import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let tempDir = '';
let bundlePromise = null;

after(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

async function loadStage35Bundle() {
  if (bundlePromise) return bundlePromise;

  bundlePromise = (async () => {
    const cacheRoot = path.resolve('node_modules/.cache');
    await fs.mkdir(cacheRoot, { recursive: true });
    tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-stage35-test-'));
    const outfile = path.join(tempDir, 'Stage35.bundle.mjs');

    const mockPlugin = {
      name: 'mock-stage35-deps',
      setup(build) {
        build.onResolve({ filter: /^react-router-dom$/ }, () => ({
          path: 'react-router-dom',
          namespace: 'mock-router',
        }));
        build.onLoad({ filter: /.*/, namespace: 'mock-router' }, () => ({
          contents: `
            import React from 'react';
            export const routerState = {
              location: { pathname: '/login', search: '', hash: '', state: null },
              searchParams: new URLSearchParams(''),
              params: { token: 'reset-tok-1234567890' },
              navigations: [],
            };
            export function Navigate({ to, state, replace }) {
              return React.createElement('div', {
                'data-navigate-to': to,
                'data-navigate-replace': String(Boolean(replace)),
                'data-navigate-state': state ? JSON.stringify(state) : '',
              });
            }
            export function Outlet() {
              return React.createElement('div', { 'data-outlet': 'true' });
            }
            export function Link({ to, children, ...rest }) {
              return React.createElement('a', { href: to, ...rest }, children);
            }
            export function NavLink({ to, children, className }) {
              return React.createElement('a', {
                href: to,
                className: typeof className === 'function' ? className({ isActive: false }) : className,
              }, children);
            }
            export function useNavigate() {
              return (to, options) => {
                routerState.navigations.push({ to, options });
              };
            }
            export function useLocation() {
              return routerState.location;
            }
            export function useSearchParams() {
              return [routerState.searchParams];
            }
            export function useParams() {
              return routerState.params;
            }
          `,
          loader: 'js',
        }));

        build.onResolve({ filter: /^react-hot-toast$/ }, () => ({
          path: 'react-hot-toast',
          namespace: 'mock-toast',
        }));
        build.onLoad({ filter: /.*/, namespace: 'mock-toast' }, () => ({
          contents: `
            export const toastCalls = { success: [], error: [] };
            const toast = {
              success(msg) { toastCalls.success.push(msg); },
              error(msg) { toastCalls.error.push(msg); },
            };
            export default toast;
          `,
          loader: 'js',
        }));
      },
    };

    await esbuild.build({
      stdin: {
        contents: `
          export {
            default as api,
            configureApiAuth,
            resetApiAuthState,
          } from './src/services/api.js';
          export { AuthContext, AuthProvider } from './src/context/AuthContext.jsx';
          export { default as UserProfilePage } from './src/pages/user/UserProfilePage.jsx';
          export { default as AdminLayout } from './src/layouts/AdminLayout.jsx';
          export { default as LoginPage } from './src/pages/auth/LoginPage.jsx';
          export { default as ResetPasswordPage } from './src/pages/auth/ResetPasswordPage.jsx';
          export { default as ProtectedRoute } from './src/components/common/ProtectedRoute.jsx';
          export { default as RoleRoute } from './src/components/common/RoleRoute.jsx';
          export { routerState } from 'react-router-dom';
          export { toastCalls } from 'react-hot-toast';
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
      external: ['react', 'axios', 'lucide-react'],
      plugins: [mockPlugin],
      outfile,
    });

    return import(pathToFileURL(outfile).href);
  })();

  return bundlePromise;
}

function mountHooks(rootFactory) {
  const instanceHooks = new Map();
  const pendingEffects = [];
  const cleanups = [];
  let activeKey = '';
  let hookIndex = 0;
  let capturedContextValue = null;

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
      useId() {
        const stateList = instanceHooks.get(activeKey);
        const idx = hookIndex++;
        if (!(idx in stateList)) {
          stateList[idx] = `fitzone-35-${activeKey}-${idx}`;
        }
        return stateList[idx];
      },
      useContext(ctx) {
        return ctx._currentValue;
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
    };
  }

  function expand(node, pathKey = 'root') {
    if (
      node == null ||
      typeof node === 'boolean' ||
      typeof node === 'string' ||
      typeof node === 'number'
    ) {
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((child, idx) => expand(child, `${pathKey}.${idx}`));
    }
    if (node.type && node.type.$$typeof && node.props && 'value' in node.props) {
      capturedContextValue = node.props.value;
    }
    if (typeof node.type === 'function') {
      if (!instanceHooks.has(pathKey)) {
        instanceHooks.set(pathKey, []);
      }
      activeKey = pathKey;
      hookIndex = 0;
      const rendered = node.type(node.props);
      return expand(rendered, `${pathKey}>${node.type.name || 'Comp'}`);
    }
    if (node.props && node.props.children !== undefined) {
      return {
        ...node,
        props: {
          ...node.props,
          children: expand(node.props.children, `${pathKey}.c`),
        },
      };
    }
    return node;
  }

  function render() {
    const prev = currentDispatcher.current;
    currentDispatcher.current = makeProxy();
    try {
      return expand(rootFactory(), '0');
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
    return render();
  }

  function unmount() {
    while (cleanups.length > 0) {
      cleanups.pop()();
    }
  }

  return {
    render,
    flushEffects,
    unmount,
    getContext: () => capturedContextValue,
  };
}

function collectNodes(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    node.forEach((n) => collectNodes(n, predicate, out));
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props?.children) {
    collectNodes(node.props.children, predicate, out);
  }
  return out;
}

function textContent(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textContent).join(' ');
  if (node.props?.children !== undefined) return textContent(node.props.children);
  return '';
}

describe('Phase 11C Stage 3.5 Authentication UX & Session Management', () => {
  it('preserves local session when logoutAll API fails and sets sessionNotice once on expiration after active session', async () => {
    const { api, AuthProvider, resetApiAuthState } = await loadStage35Bundle();
    const originalAdapter = api.defaults.adapter;
    const prevWindow = globalThis.window;
    const prevBroadcast = globalThis.BroadcastChannel;

    const postedEvents = [];
    globalThis.window = {
      addEventListener() {},
      removeEventListener() {},
    };
    globalThis.BroadcastChannel = class MockChannel {
      postMessage(msg) {
        postedEvents.push(msg);
      }
      close() {}
    };

    let shouldFailLogoutAll = true;
    let shouldFailRefresh = false;

    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        if (shouldFailRefresh) {
          const err = new Error('Refresh expired');
          err.config = config;
          err.response = {
            status: 401,
            data: { message: 'Session has expired. Please log in again.' },
          };
          throw err;
        }
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            token: 'mem-jwt-1',
            csrfToken: 'csrf-1',
            user: { id: 'u1', name: 'Aarav', role: 'user' },
          },
        };
      }

      if (config.url === '/auth/logout-all') {
        if (shouldFailLogoutAll) {
          const err = new Error('Server error');
          err.config = config;
          err.response = {
            status: 500,
            data: { message: 'Unable to revoke sessions right now.' },
          };
          throw err;
        }
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true },
        };
      }

      if (config.url === '/protected-resource') {
        const err = new Error('Token expired');
        err.config = config;
        err.response = { status: 401, data: { message: 'Expired' } };
        throw err;
      }

      throw new Error(`Unexpected call: ${config.url}`);
    };

    const mounted = mountHooks(() =>
      React.createElement(AuthProvider, null, React.createElement('div'))
    );

    try {
      mounted.render();
      await mounted.flushEffects();
      let ctx = mounted.getContext();
      assert.equal(ctx.isAuthenticated, true);
      assert.equal(ctx.sessionNotice, null);

      // 1. Failed logoutAll MUST NOT clear local session!
      await assert.rejects(() => ctx.logoutAll(), (err) => err.status === 500);
      mounted.render();
      ctx = mounted.getContext();
      assert.equal(ctx.isAuthenticated, true);
      assert.equal(ctx.token, 'mem-jwt-1');

      // 2. When active session later fails silent refresh, sessionNotice is populated cleanly
      shouldFailRefresh = true;
      await assert.rejects(
        () => api.get('/protected-resource'),
        (err) => err.status === 401
      );
      mounted.render();
      ctx = mounted.getContext();
      assert.equal(ctx.isAuthenticated, false);
      assert.equal(ctx.token, null);
      assert.equal(ctx.sessionNotice?.type, 'error');
      assert.match(ctx.sessionNotice?.message || '', /session has expired/i);
      assert.ok(postedEvents.some((e) => e.type === 'SESSION_CLEARED'));
    } finally {
      mounted.unmount();
      api.defaults.adapter = originalAdapter;
      globalThis.window = prevWindow;
      globalThis.BroadcastChannel = prevBroadcast;
      resetApiAuthState();
    }
  });

  it('supports Logout All Devices modal with failure recovery and clears session + redirects on password change in UserProfilePage', async () => {
    const {
      api,
      configureApiAuth,
      resetApiAuthState,
      AuthContext,
      UserProfilePage,
      routerState,
      toastCalls,
    } = await loadStage35Bundle();
    const originalAdapter = api.defaults.adapter;
    const prevWindow = globalThis.window;

    globalThis.window = {
      addEventListener() {},
      removeEventListener() {},
    };
    routerState.navigations = [];
    toastCalls.success = [];
    toastCalls.error = [];

    let failNextLogoutAll = true;
    let clearSessionCalls = [];
    let logoutAllCalls = 0;

    configureApiAuth({ getToken: () => 'valid-jwt' });
    AuthContext._currentValue = {
      user: { id: 'u1', name: 'Rohan', role: 'user' },
      token: 'valid-jwt',
      loading: false,
      isAuthenticated: true,
      refreshUser: async () => ({ id: 'u1', name: 'Rohan', role: 'user' }),
      clearSession: (opts) => clearSessionCalls.push(opts),
      logoutAll: async () => {
        logoutAllCalls += 1;
        if (failNextLogoutAll) {
          throw { normalizedMessage: 'Network error revoking sessions.' };
        }
        return { success: true };
      },
    };

    api.defaults.adapter = async (config) => {
      if (config.url === '/users/profile' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            user: {
              id: 'u1',
              name: 'Rohan',
              email: 'rohan@fitzone.in',
              phone: '9876543210',
              role: 'user',
              isActive: true,
              createdAt: '2026-01-10T00:00:00.000Z',
              updatedAt: '2026-01-10T00:00:00.000Z',
            },
          },
        };
      }
      if (config.url === '/users/change-password' && config.method === 'put') {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, message: 'Password updated successfully.' },
        };
      }
      throw new Error(`Unexpected request: ${config.url}`);
    };

    const app = mountHooks(() => React.createElement(UserProfilePage));
    try {
      app.render();
      let tree = await app.flushEffects();

      // 1. Open Session Security -> Log Out All Devices confirmation modal
      const openBtn = collectNodes(
        tree,
        (n) =>
          n.type === 'button' &&
          textContent(n).includes('Log Out All Devices')
      )[0];
      assert.ok(openBtn);
      openBtn.props.onClick();
      tree = app.render();
      assert.ok(
        collectNodes(tree, (n) => n.props?.role === 'dialog').length === 1
      );

      // 2. API failure displays inline alert inside modal and keeps modal open & user un-redirected
      const confirmBtn = collectNodes(
        tree,
        (n) =>
          n.type === 'button' &&
          textContent(n).includes('Confirm Logout All')
      )[0];
      await confirmBtn.props.onClick();
      tree = app.render();
      assert.equal(logoutAllCalls, 1);
      assert.equal(routerState.navigations.length, 0);
      assert.match(textContent(tree), /Network error revoking sessions/i);

      // 3. Retry succeeds -> closes modal and navigates to /login
      failNextLogoutAll = false;
      const retryBtn = collectNodes(
        tree,
        (n) =>
          n.type === 'button' &&
          textContent(n).includes('Confirm Logout All')
      )[0];
      await retryBtn.props.onClick();
      tree = app.render();
      assert.equal(logoutAllCalls, 2);
      assert.equal(
        collectNodes(tree, (n) => n.props?.role === 'dialog').length,
        0
      );
      assert.equal(routerState.navigations.at(-1).to, '/login');
      assert.equal(routerState.navigations.at(-1).options.replace, true);

      // 4. Password change clears session across tabs and redirects to /login
      const findInput = (name) =>
        collectNodes(
          tree,
          (n) => n.type === 'input' && n.props?.name === name
        )[0];
      findInput('currentPassword').props.onChange({
        target: { value: 'OldPass123' },
      });
      findInput('newPassword').props.onChange({
        target: { value: 'NewPass456' },
      });
      findInput('confirmPassword').props.onChange({
        target: { value: 'NewPass456' },
      });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[1].props.onSubmit({
        preventDefault() {},
      });

      assert.equal(clearSessionCalls.length, 1);
      assert.equal(clearSessionCalls[0].broadcast, true);
      assert.match(
        clearSessionCalls[0].notice.message,
        /Password updated.*log in/i
      );
      assert.equal(routerState.navigations.at(-1).to, '/login');
    } finally {
      app.unmount();
      api.defaults.adapter = originalAdapter;
      globalThis.window = prevWindow;
      AuthContext._currentValue = null;
      resetApiAuthState();
    }
  });

  it('provides Logout All Devices confirmation flow in AdminLayout and preserves expired session notices in guards & LoginPage', async () => {
    const {
      AuthContext,
      AdminLayout,
      LoginPage,
      ResetPasswordPage,
      ProtectedRoute,
      RoleRoute,
      api,
      routerState,
    } = await loadStage35Bundle();
    const prevWindow = globalThis.window;
    globalThis.window = {
      addEventListener() {},
      removeEventListener() {},
    };

    try {
      // 1. ProtectedRoute & RoleRoute forward sessionNotice cleanly on redirect
      routerState.location = {
        pathname: '/dashboard/membership',
        search: '?plan=yearly',
        hash: '',
        state: null,
      };
      const expiredNotice = {
        type: 'error',
        message: 'Your session has expired. Please log in again.',
      };

      const guardHtml = renderToStaticMarkup(
        React.createElement(
          AuthContext.Provider,
          {
            value: {
              isAuthenticated: false,
              loading: false,
              user: null,
              sessionNotice: expiredNotice,
            },
          },
          React.createElement(ProtectedRoute)
        )
      );
      assert.match(guardHtml, /data-navigate-to="\/login"/);
      assert.match(guardHtml, /Your session has expired/);
      assert.match(guardHtml, /plan=yearly/);

      const roleGuardHtml = renderToStaticMarkup(
        React.createElement(
          AuthContext.Provider,
          {
            value: {
              isAuthenticated: false,
              loading: false,
              user: null,
              sessionNotice: expiredNotice,
            },
          },
          React.createElement(RoleRoute, { allowedRoles: ['admin'] })
        )
      );
      assert.match(roleGuardHtml, /data-navigate-to="\/login"/);
      assert.match(roleGuardHtml, /Your session has expired/);

      // 2. LoginPage renders authNotice banner cleanly
      routerState.location = {
        pathname: '/login',
        search: '?plan=monthly',
        hash: '',
        state: { authNotice: expiredNotice },
      };
      const loginHtml = renderToStaticMarkup(
        React.createElement(
          AuthContext.Provider,
          {
            value: {
              isAuthenticated: false,
              loading: false,
              user: null,
              login: async () => {},
              sessionNotice: null,
            },
          },
          React.createElement(LoginPage)
        )
      );
      assert.match(loginHtml, /Your session has expired\. Please log in again\./);

      // 3. AdminLayout exposes Log Out All Devices button & AdminModal confirmation
      routerState.navigations = [];
      let adminLogoutAllCalls = 0;
      AuthContext._currentValue = {
        isAuthenticated: true,
        loading: false,
        user: { id: 'a1', role: 'admin' },
        logout: () => {},
        logoutAll: async () => {
          adminLogoutAllCalls += 1;
        },
      };
      const adminApp = mountHooks(() => React.createElement(AdminLayout));
      let adminTree = adminApp.render();
      const adminBtn = collectNodes(
        adminTree,
        (n) =>
          n.type === 'button' &&
          textContent(n).includes('Log Out All Devices')
      )[0];
      assert.ok(adminBtn);
      adminBtn.props.onClick();
      adminTree = adminApp.render();
      const adminConfirm = collectNodes(
        adminTree,
        (n) =>
          n.type === 'button' &&
          textContent(n).includes('Confirm Logout All')
      )[0];
      await adminConfirm.props.onClick();
      assert.equal(adminLogoutAllCalls, 1);
      assert.equal(routerState.navigations.at(-1).to, '/login');
      adminApp.unmount();

      // 4. ResetPasswordPage clears stale session across tabs on password reset
      const origAdapter = api.defaults.adapter;
      const resetClearCalls = [];
      AuthContext._currentValue = {
        clearSession: (opts) => resetClearCalls.push(opts),
      };
      api.defaults.adapter = async (config) => ({
        status: 200,
        headers: {},
        config,
        data: { success: true, message: 'Password reset done.' },
      });
      routerState.navigations = [];
      const resetApp = mountHooks(() => React.createElement(ResetPasswordPage));
      let resetTree = resetApp.render();
      const resetInputs = collectNodes(resetTree, (n) => n.type === 'input');
      resetInputs[0].props.onChange({ target: { value: 'NewReset123' } });
      resetInputs[1].props.onChange({ target: { value: 'NewReset123' } });
      resetTree = resetApp.render();
      await collectNodes(resetTree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      assert.equal(resetClearCalls.length, 1);
      assert.equal(resetClearCalls[0].broadcast, true);
      assert.equal(routerState.navigations.at(-1).to, '/login');
      resetApp.unmount();
      api.defaults.adapter = origAdapter;
    } finally {
      AuthContext._currentValue = null;
      globalThis.window = prevWindow;
    }
  });
});
