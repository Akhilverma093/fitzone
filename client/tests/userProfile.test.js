import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import {
  hasProfileChanges,
  validatePasswordForm,
  validateProfileForm,
} from '../src/utils/userValidators.js';

let tempDir = '';
let bundlePromise = null;

after(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

async function loadProfileTestBundle() {
  if (bundlePromise) return bundlePromise;

  bundlePromise = (async () => {
    const cacheRoot = path.resolve('node_modules/.cache');
    await fs.mkdir(cacheRoot, { recursive: true });
    tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-profile92-test-'));
    const outfile = path.join(tempDir, 'UserProfile.bundle.mjs');

    const mockDepsPlugin = {
      name: 'mock-profile-test-deps',
      setup(build) {
        build.onResolve({ filter: /^react-router-dom$/ }, () => ({
          path: 'react-router-dom',
          namespace: 'mock-router',
        }));
        build.onLoad({ filter: /.*/, namespace: 'mock-router' }, () => ({
          contents: `
            import React from 'react';
            export function Link({ to, children, ...rest }) {
              return React.createElement('a', { href: to, ...rest }, children);
            }
            export function NavLink({ to, children, className }) {
              return React.createElement(
                'a',
                { href: to, className: typeof className === 'function' ? className({ isActive: false }) : className },
                children
              );
            }
            export function Outlet() {
              return React.createElement('div', { 'data-outlet': 'true' });
            }
            export const navigateCalls = [];
            export function useNavigate() {
              return (to, options) => {
                navigateCalls.push({ to, options });
              };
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
          export { default as api, configureApiAuth } from './src/services/api.js';
          export { userService } from './src/services/userService.js';
          export { AuthContext } from './src/context/AuthContext.jsx';
          export { default as Input } from './src/components/ui/Input.jsx';
          export { default as DashboardLayout } from './src/layouts/DashboardLayout.jsx';
          export { default as UserProfilePage } from './src/pages/user/UserProfilePage.jsx';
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
        'import.meta.env': '{"VITE_API_URL":"http://localhost:5000/api"}',
      },
      outfile,
      plugins: [mockDepsPlugin],
      external: ['react', 'react-dom', 'lucide-react', 'axios'],
    });

    return import(pathToFileURL(outfile).href);
  })();

  return bundlePromise;
}

/**
 * Lightweight deterministic hook runtime for rendering functional React trees
 * in Node tests without introducing external DOM dependencies.
 */
function mountWithHooks(rootFactory) {
  const instanceHooks = new Map();
  const pendingEffects = [];
  let activeKey = '';
  let hookIndex = 0;

  const currentDispatcher = React.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED
    .ReactCurrentDispatcher;

  function makeHooksProxy() {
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
          stateList[idx] = `fitzone-id-${activeKey}-${idx}`;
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
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((child, idx) => expand(child, `${pathKey}.${idx}`));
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
    const prevDispatcher = currentDispatcher.current;
    currentDispatcher.current = makeHooksProxy();
    try {
      const tree = expand(rootFactory(), '0');
      return tree;
    } finally {
      currentDispatcher.current = prevDispatcher;
    }
  }

  async function flushEffects() {
    while (pendingEffects.length > 0) {
      const fn = pendingEffects.shift();
      await fn();
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  return { render, flushEffects };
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
  return textContent(node.props?.children);
}

describe('Phase 9 Subtask 9.2 User Profile Validators', () => {
  it('validates profile name and phone rules and detects dirty changes accurately', () => {
    assert.deepEqual(
      validateProfileForm({ name: 'Aarav Sharma', phone: '+91 98111 22334' }),
      {}
    );
    assert.deepEqual(
      validateProfileForm({ name: 'Aarav Sharma', phone: '' }),
      {}
    );

    const invalid = validateProfileForm({ name: 'A', phone: 'bad-phone!' });
    assert.equal(invalid.name, 'Full name must be at least 2 characters.');
    assert.equal(invalid.phone, 'Please enter a valid phone number.');

    const saved = { name: 'Aarav Sharma', phone: '+91 98111 22334' };
    assert.equal(
      hasProfileChanges(saved, { name: '  Aarav Sharma ', phone: '+91 98111 22334' }),
      false
    );
    assert.equal(
      hasProfileChanges(saved, { name: 'Aarav Verma', phone: '+91 98111 22334' }),
      true
    );
    assert.equal(
      hasProfileChanges(saved, { name: 'Aarav Sharma', phone: '' }),
      true
    );
  });

  it('validates change-password strength, reuse, and confirmation rules', () => {
    assert.deepEqual(
      validatePasswordForm({
        currentPassword: 'Password123',
        newPassword: 'UpdatedPassword99',
        confirmPassword: 'UpdatedPassword99',
      }),
      {}
    );

    const emptyErrs = validatePasswordForm({
      currentPassword: '',
      newPassword: 'short',
      confirmPassword: '',
    });
    assert.ok(emptyErrs.currentPassword);
    assert.ok(emptyErrs.newPassword);
    assert.ok(emptyErrs.confirmPassword);

    const reuseErrs = validatePasswordForm({
      currentPassword: 'Password123',
      newPassword: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.match(reuseErrs.newPassword, /different from your current password/i);

    const mismatchErrs = validatePasswordForm({
      currentPassword: 'Password123',
      newPassword: 'UpdatedPassword99',
      confirmPassword: 'DifferentPassword99',
    });
    assert.match(mismatchErrs.confirmPassword, /do not match/i);
  });
});

describe('Phase 9 Subtask 9.2 userService & API Error Handling', () => {
  it('calls /users/profile and /users/change-password with JWT and normalizes API errors', async () => {
    const { api, configureApiAuth, userService } = await loadProfileTestBundle();
    const originalAdapter = api.defaults.adapter;
    const requests = [];
    let unauthorizedCalled = 0;

    configureApiAuth({
      getToken: () => 'jwt-token-92',
      onUnauthorized: () => {
        unauthorizedCalled += 1;
      },
    });

    api.defaults.adapter = async (config) => {
      requests.push({
        method: config.method,
        url: config.url,
        auth: config.headers?.Authorization,
        data: config.data ? JSON.parse(config.data) : null,
      });

      if (config.url === '/users/profile' && config.method === 'get') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            user: {
              id: 'u1',
              name: 'Aarav Sharma',
              email: 'aarav@fitzone.in',
              phone: '+91 98111 22334',
              role: 'user',
              isActive: true,
            },
          },
        };
      }

      if (config.url === '/users/change-password' && config.method === 'put') {
        const err = new Error('Request failed with status code 400');
        err.response = {
          status: 400,
          data: {
            success: false,
            message: 'Current password is incorrect.',
            errors: [],
          },
        };
        throw err;
      }

      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: { success: true },
      };
    };

    try {
      const profileRes = await userService.getProfile();
      assert.equal(profileRes.user.name, 'Aarav Sharma');
      assert.equal(requests[0].auth, 'Bearer jwt-token-92');

      await userService.updateProfile({ name: 'Aarav K.', phone: '' });
      assert.equal(requests[1].method, 'put');
      assert.equal(requests[1].url, '/users/profile');
      assert.deepEqual(requests[1].data, { name: 'Aarav K.', phone: '' });

      await assert.rejects(
        () =>
          userService.changePassword({
            currentPassword: 'Wrong',
            newPassword: 'Password999',
            confirmPassword: 'Password999',
          }),
        (err) => {
          assert.equal(err.status, 400);
          assert.equal(err.normalizedMessage, 'Current password is incorrect.');
          return true;
        }
      );
      assert.equal(unauthorizedCalled, 0);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});

describe('Phase 9 Subtask 9.2 UserProfilePage Behavior, Layout & Error Handling', () => {
  it('renders DashboardLayout and initial UserProfilePage loading state cleanly', async () => {
    const { AuthContext, DashboardLayout, UserProfilePage } =
      await loadProfileTestBundle();

    const html = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'u1', name: 'Aarav Sharma', role: 'user' },
            logout: () => {},
            refreshUser: async () => {},
          },
        },
        React.createElement(DashboardLayout)
      )
    );
    assert.match(html, /My Profile/);
    assert.match(html, /min-w-0/);

    const profileLoadingHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'u1', role: 'user' },
            refreshUser: async () => {},
          },
        },
        React.createElement(UserProfilePage)
      )
    );
    assert.match(profileLoadingHtml, /Loading member profile/i);
  });

  it('loads profile, enforces validation, saves updates, skips unchanged saves, resets on Cancel, and changes password cleanly', async () => {
    const { api, configureApiAuth, AuthContext, UserProfilePage, toastCalls } =
      await loadProfileTestBundle();
    const originalAdapter = api.defaults.adapter;
    toastCalls.success.length = 0;
    toastCalls.error.length = 0;

    let refreshUserCalls = 0;
    let profileUpdatesCount = 0;
    let shouldFailNextPassword = true;

    const currentDbUser = {
      id: 'u-prof-1',
      name: 'Rohan Kulkarni',
      email: 'rohan@fitzone.in',
      phone: '+91 98220 11223',
      role: 'user',
      isActive: true,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-12-10T10:30:00.000Z',
    };

    configureApiAuth({ getToken: () => 'valid-jwt' });
    AuthContext._currentValue = {
      user: currentDbUser,
      token: 'valid-jwt',
      loading: false,
      isAuthenticated: true,
      refreshUser: async () => {
        refreshUserCalls += 1;
        return currentDbUser;
      },
    };

    api.defaults.adapter = async (config) => {
      if (config.url === '/users/profile' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, user: { ...currentDbUser } },
        };
      }
      if (config.url === '/users/profile' && config.method === 'put') {
        profileUpdatesCount += 1;
        const body = JSON.parse(config.data);
        currentDbUser.name = body.name;
        currentDbUser.phone = body.phone;
        currentDbUser.updatedAt = '2026-12-19T12:00:00.000Z';
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            message: 'Profile updated successfully.',
            user: { ...currentDbUser },
          },
        };
      }
      if (config.url === '/users/change-password' && config.method === 'put') {
        if (shouldFailNextPassword) {
          shouldFailNextPassword = false;
          const err = new Error('Bad Request');
          err.response = {
            status: 400,
            data: {
              success: false,
              message: 'Current password is incorrect.',
              errors: [],
            },
          };
          throw err;
        }
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            message: 'Password updated successfully.',
            user: { ...currentDbUser },
          },
        };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    try {
      const app = mountWithHooks(() => React.createElement(UserProfilePage));
      // Initial loading render + fetch effect
      let tree = app.render();
      assert.match(textContent(tree), /Loading member profile/i);
      await app.flushEffects();
      tree = app.render();

      const fullText = textContent(tree);
      assert.match(fullText, /Personal Information/i);
      assert.match(fullText, /Change Password/i);
      assert.match(fullText, /10 Jan 2026/);

      const findInput = (root, name) =>
        collectNodes(
          root,
          (n) => n.type === 'input' && n.props?.name === name
        )[0];

      const nameInput = findInput(tree, 'name');
      const emailInput = findInput(tree, 'email');
      const phoneInput = findInput(tree, 'phone');

      assert.equal(nameInput.props.value, 'Rohan Kulkarni');
      assert.equal(emailInput.props.value, 'rohan@fitzone.in');
      assert.equal(emailInput.props.disabled, true);
      assert.equal(emailInput.props.readOnly, true);
      assert.equal(phoneInput.props.value, '+91 98220 11223');

      const forms = collectNodes(tree, (n) => n.type === 'form');
      const [profileFormEl] = forms;

      // Attempting submit with no edits triggers zero PUT requests
      await profileFormEl.props.onSubmit({ preventDefault() {} });
      assert.equal(profileUpdatesCount, 0);

      // Edit name and test Cancel reset
      nameInput.props.onChange({ target: { value: 'Temporary Unsaved' } });
      tree = app.render();
      assert.equal(findInput(tree, 'name').props.value, 'Temporary Unsaved');

      const cancelBtn = collectNodes(
        tree,
        (n) => n.type === 'button' && textContent(n).includes('Cancel')
      )[0];
      cancelBtn.props.onClick();
      tree = app.render();
      assert.equal(findInput(tree, 'name').props.value, 'Rohan Kulkarni');

      // Invalid short name stops before API call
      findInput(tree, 'name').props.onChange({ target: { value: 'X' } });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();
      assert.equal(profileUpdatesCount, 0);
      assert.match(textContent(tree), /at least 2 characters/i);

      // Valid update calls PUT /users/profile and AuthContext.refreshUser()
      findInput(tree, 'name').props.onChange({ target: { value: 'Rohan Desai' } });
      findInput(tree, 'phone').props.onChange({ target: { value: '+91 99000 12345' } });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();
      assert.equal(profileUpdatesCount, 1);
      assert.equal(refreshUserCalls, 1);
      assert.equal(findInput(tree, 'name').props.value, 'Rohan Desai');
      assert.equal(findInput(tree, 'phone').props.value, '+91 99000 12345');
      assert.match(textContent(tree), /Profile updated successfully/i);

      // Toggle show/hide password control on Current Password input
      const showBtn = collectNodes(
        tree,
        (n) => n.type === 'button' && n.props?.['aria-label'] === 'Show password'
      )[0];
      assert.equal(findInput(tree, 'currentPassword').props.type, 'password');
      showBtn.props.onClick();
      tree = app.render();
      assert.equal(findInput(tree, 'currentPassword').props.type, 'text');

      // Password API error (wrong current password) surfaces banner + toast without clearing fields
      findInput(tree, 'currentPassword').props.onChange({ target: { value: 'WrongPass1' } });
      findInput(tree, 'newPassword').props.onChange({ target: { value: 'NewPass123' } });
      findInput(tree, 'confirmPassword').props.onChange({ target: { value: 'NewPass123' } });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[1].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();
      assert.match(textContent(tree), /Current password is incorrect/i);
      assert.equal(toastCalls.error.at(-1), 'Current password is incorrect.');

      // Successful password change clears all password fields
      findInput(tree, 'currentPassword').props.onChange({ target: { value: 'OldPass123' } });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[1].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();
      assert.equal(findInput(tree, 'currentPassword').props.value, '');
      assert.equal(findInput(tree, 'newPassword').props.value, '');
      assert.equal(findInput(tree, 'confirmPassword').props.value, '');
      assert.match(textContent(tree), /Password updated successfully/i);
      assert.match(
        toastCalls.success.at(-1),
        /Password updated successfully/i
      );
    } finally {
      api.defaults.adapter = originalAdapter;
      AuthContext._currentValue = null;
    }
  });

  it('displays retry error state when initial profile fetch fails', async () => {
    const { api, configureApiAuth, AuthContext, UserProfilePage } =
      await loadProfileTestBundle();
    const originalAdapter = api.defaults.adapter;

    configureApiAuth({ getToken: () => 'valid-jwt' });
    AuthContext._currentValue = {
      user: { id: 'u1', role: 'user' },
      token: 'valid-jwt',
      loading: false,
      isAuthenticated: true,
      refreshUser: async () => {},
    };

    api.defaults.adapter = async () => {
      const err = new Error('Network unavailable');
      err.response = {
        status: 500,
        data: { message: 'Database temporarily unavailable.' },
      };
      throw err;
    };

    try {
      const app = mountWithHooks(() => React.createElement(UserProfilePage));
      app.render();
      await app.flushEffects();
      const tree = app.render();
      const content = textContent(tree);
      assert.match(content, /Database temporarily unavailable/i);
      assert.match(content, /Retry/);
    } finally {
      api.defaults.adapter = originalAdapter;
      AuthContext._currentValue = null;
    }
  });

  it('preserves updated profile and success feedback when refreshUser fails transiently', async () => {
    const { api, configureApiAuth, AuthContext, UserProfilePage, toastCalls } =
      await loadProfileTestBundle();
    const originalAdapter = api.defaults.adapter;
    toastCalls.success.length = 0;
    toastCalls.error.length = 0;

    const currentDbUser = {
      id: 'u-refresh-1',
      name: 'Meera Old',
      email: 'meera@fitzone.in',
      phone: '+91 98000 11111',
      role: 'user',
      isActive: true,
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    configureApiAuth({ getToken: () => 'valid-jwt' });
    AuthContext._currentValue = {
      user: currentDbUser,
      token: 'valid-jwt',
      loading: false,
      isAuthenticated: true,
      refreshUser: async () => {
        throw new Error('Transient /auth/me failure');
      },
    };

    api.defaults.adapter = async (config) => {
      if (config.url === '/users/profile' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, user: { ...currentDbUser } },
        };
      }
      if (config.url === '/users/profile' && config.method === 'put') {
        const body = JSON.parse(config.data);
        const updated = {
          ...currentDbUser,
          name: body.name,
          phone: body.phone,
          updatedAt: '2026-12-19T15:00:00.000Z',
        };
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            message: 'Profile updated successfully.',
            user: updated,
          },
        };
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    try {
      const app = mountWithHooks(() => React.createElement(UserProfilePage));
      app.render();
      await app.flushEffects();
      let tree = app.render();

      const findInput = (root, name) =>
        collectNodes(
          root,
          (n) => n.type === 'input' && n.props?.name === name
        )[0];

      findInput(tree, 'name').props.onChange({ target: { value: 'Meera Nair' } });
      findInput(tree, 'phone').props.onChange({ target: { value: '+91 98100 55667' } });
      tree = app.render();

      await collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();

      assert.equal(findInput(tree, 'name').props.value, 'Meera Nair');
      assert.equal(findInput(tree, 'phone').props.value, '+91 98100 55667');
      assert.match(textContent(tree), /Profile updated successfully/i);
      assert.doesNotMatch(textContent(tree), /Unable to update your profile/i);
      assert.equal(toastCalls.success.at(-1), 'Profile updated successfully.');
      assert.equal(toastCalls.error.length, 0);
    } finally {
      api.defaults.adapter = originalAdapter;
      AuthContext._currentValue = null;
    }
  });

  it('guards against duplicate in-flight profile and password submissions', async () => {
    const { api, configureApiAuth, AuthContext, UserProfilePage } =
      await loadProfileTestBundle();
    const originalAdapter = api.defaults.adapter;

    let profilePutCount = 0;
    let passwordPutCount = 0;
    let resolveProfilePut;
    let resolvePasswordPut;

    const currentDbUser = {
      id: 'u-dup-1',
      name: 'Kabir Gill',
      email: 'kabir@fitzone.in',
      phone: '+91 98000 22222',
      role: 'user',
      isActive: true,
      createdAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    configureApiAuth({ getToken: () => 'valid-jwt' });
    AuthContext._currentValue = {
      user: currentDbUser,
      token: 'valid-jwt',
      loading: false,
      isAuthenticated: true,
      refreshUser: async () => currentDbUser,
    };

    api.defaults.adapter = async (config) => {
      if (config.url === '/users/profile' && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, user: { ...currentDbUser } },
        };
      }
      if (config.url === '/users/profile' && config.method === 'put') {
        profilePutCount += 1;
        return new Promise((resolve) => {
          resolveProfilePut = () =>
            resolve({
              status: 200,
              headers: {},
              config,
              data: {
                success: true,
                message: 'Profile updated successfully.',
                user: { ...currentDbUser, name: 'Kabir Singh' },
              },
            });
        });
      }
      if (config.url === '/users/change-password' && config.method === 'put') {
        passwordPutCount += 1;
        return new Promise((resolve) => {
          resolvePasswordPut = () =>
            resolve({
              status: 200,
              headers: {},
              config,
              data: {
                success: true,
                message: 'Password updated successfully.',
                user: { ...currentDbUser },
              },
            });
        });
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    try {
      const app = mountWithHooks(() => React.createElement(UserProfilePage));
      app.render();
      await app.flushEffects();
      let tree = app.render();

      const findInput = (root, name) =>
        collectNodes(
          root,
          (n) => n.type === 'input' && n.props?.name === name
        )[0];

      // Duplicate profile submit guard while first request is in-flight
      findInput(tree, 'name').props.onChange({ target: { value: 'Kabir Singh' } });
      tree = app.render();

      const firstProfilePromise = collectNodes(
        tree,
        (n) => n.type === 'form'
      )[0].props.onSubmit({ preventDefault() {} });
      tree = app.render();

      const saveBtn = collectNodes(
        tree,
        (n) => n.type === 'button' && textContent(n).includes('Save Changes')
      )[0];
      assert.equal(saveBtn.props.disabled, true);

      await collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(profilePutCount, 1);

      resolveProfilePut();
      await firstProfilePromise;
      tree = app.render();
      assert.equal(profilePutCount, 1);

      // Duplicate password submit guard while first request is in-flight
      findInput(tree, 'currentPassword').props.onChange({
        target: { value: 'OldPass123' },
      });
      findInput(tree, 'newPassword').props.onChange({
        target: { value: 'NewPass456' },
      });
      findInput(tree, 'confirmPassword').props.onChange({
        target: { value: 'NewPass456' },
      });
      tree = app.render();

      const firstPasswordPromise = collectNodes(
        tree,
        (n) => n.type === 'form'
      )[1].props.onSubmit({ preventDefault() {} });
      tree = app.render();

      const updatePwdBtn = collectNodes(
        tree,
        (n) => n.type === 'button' && textContent(n).includes('Update Password')
      )[0];
      assert.equal(updatePwdBtn.props.disabled, true);

      await collectNodes(tree, (n) => n.type === 'form')[1].props.onSubmit({
        preventDefault() {},
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      assert.equal(passwordPutCount, 1);

      resolvePasswordPut();
      await firstPasswordPromise;
      tree = app.render();
      assert.equal(passwordPutCount, 1);
    } finally {
      api.defaults.adapter = originalAdapter;
      AuthContext._currentValue = null;
    }
  });
});
