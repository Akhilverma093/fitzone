import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  VALID_MEMBERSHIP_PLAN_SLUGS,
  buildAuthSwitchPath,
  extractSafeInternalRedirect,
  resolveLoginRedirectTarget,
  resolvePlanFromAuthContext,
  resolveSignupRedirectTarget,
  sanitizePlanSlug,
} from '../src/utils/authRedirect.js';

describe('Signup Plan Redirect Utility', () => {
  it('supports monthly, half-yearly, and yearly plan slugs and normalizes case/whitespace', () => {
    assert.deepEqual(VALID_MEMBERSHIP_PLAN_SLUGS, [
      'monthly',
      'half-yearly',
      'yearly',
    ]);

    for (const slug of VALID_MEMBERSHIP_PLAN_SLUGS) {
      assert.equal(sanitizePlanSlug(slug), slug);
      assert.equal(
        resolveSignupRedirectTarget({ planParam: slug, userRole: 'user' }),
        `/dashboard/membership?plan=${slug}`
      );
    }

    assert.equal(sanitizePlanSlug('  HALF-YEARLY  '), 'half-yearly');
    assert.equal(
      resolveSignupRedirectTarget({ planParam: ' Monthly ', userRole: 'user' }),
      '/dashboard/membership?plan=monthly'
    );
  });

  it('falls back safely to /dashboard when plan parameter is missing or invalid', () => {
    const invalidInputs = [
      undefined,
      null,
      '',
      '   ',
      'quarterly',
      'vip',
      '../admin',
      'monthly&admin=true',
      '<script>alert(1)</script>',
      123,
    ];

    for (const input of invalidInputs) {
      assert.equal(sanitizePlanSlug(input), null);
      assert.equal(
        resolveSignupRedirectTarget({ planParam: input, userRole: 'user' }),
        '/dashboard'
      );
    }
  });

  it('preserves /admin redirect priority for admin accounts', () => {
    assert.equal(
      resolveSignupRedirectTarget({ planParam: 'monthly', userRole: 'admin' }),
      '/admin'
    );
    assert.equal(
      resolveSignupRedirectTarget({ planParam: null, userRole: 'admin' }),
      '/admin'
    );
  });

  it('preserves full location.state.from search/hash on login and blocks unsafe or role-mismatched redirects', () => {
    assert.equal(
      extractSafeInternalRedirect(
        { pathname: '/dashboard/membership', search: '?plan=yearly', hash: '#pay' },
        { userRole: 'user' }
      ),
      '/dashboard/membership?plan=yearly#pay'
    );
    assert.equal(
      extractSafeInternalRedirect({ pathname: '//evil.example/steal', search: '?a=1' }),
      null
    );
    assert.equal(
      extractSafeInternalRedirect({ pathname: '/login', search: '?plan=yearly' }),
      null
    );
    assert.equal(
      extractSafeInternalRedirect({ pathname: '/admin/users', search: '?page=2' }, { userRole: 'user' }),
      null
    );
    assert.equal(
      extractSafeInternalRedirect({ pathname: '/admin/users', search: '?page=2' }, { userRole: 'admin' }),
      '/admin/users?page=2'
    );

    assert.equal(
      resolveLoginRedirectTarget({
        fromLocation: { pathname: '/dashboard/membership', search: '?plan=half-yearly' },
        userRole: 'user',
      }),
      '/dashboard/membership?plan=half-yearly'
    );
    assert.equal(
      resolveLoginRedirectTarget({
        fromLocation: null,
        planParam: 'monthly',
        userRole: 'user',
      }),
      '/dashboard/membership?plan=monthly'
    );
    assert.equal(
      resolveLoginRedirectTarget({
        fromLocation: { pathname: '/admin/payments', search: '?status=paid' },
        userRole: 'user',
      }),
      '/dashboard'
    );
    assert.equal(
      resolveLoginRedirectTarget({
        fromLocation: { pathname: '/dashboard', search: '' },
        userRole: 'admin',
      }),
      '/admin'
    );
    assert.equal(
      resolveLoginRedirectTarget({
        fromLocation: { pathname: '/admin/enquiries', search: '?status=new' },
        userRole: 'admin',
      }),
      '/admin/enquiries?status=new'
    );
  });

  it('preserves valid ?plan= slug when switching between /signup and /login', () => {
    assert.equal(
      resolvePlanFromAuthContext({
        planParam: null,
        fromLocation: { pathname: '/dashboard/membership', search: '?plan=yearly' },
      }),
      'yearly'
    );
    assert.equal(
      buildAuthSwitchPath('/login', { planParam: 'HALF-YEARLY' }),
      '/login?plan=half-yearly'
    );
    assert.equal(
      buildAuthSwitchPath('/signup', {
        planParam: null,
        fromLocation: { pathname: '/dashboard/membership', search: '?plan=monthly' },
      }),
      '/signup?plan=monthly'
    );
    assert.equal(
      buildAuthSwitchPath('/login', {
        planParam: 'invalid-slug',
        fromLocation: { pathname: '/dashboard/payments', search: '?page=2' },
      }),
      '/login'
    );
  });
});

describe('SignupPage Component Redirect Behavior', () => {
  let tempDir = '';
  let loadPromise = null;

  after(async () => {
    delete globalThis.__FITZONE_TEST_SEARCH__;
    delete globalThis.__FITZONE_TEST_LOCATION__;
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  async function loadSignupBundle() {
    if (loadPromise) return loadPromise;

    loadPromise = (async () => {
      const cacheRoot = path.resolve('node_modules/.cache');
      await fs.mkdir(cacheRoot, { recursive: true });
      tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-signup-test-'));
      const outfile = path.join(tempDir, 'SignupPage.bundle.mjs');

      const mockRouterPlugin = {
        name: 'mock-react-router-dom',
        setup(build) {
          build.onResolve({ filter: /^react-router-dom$/ }, () => ({
            path: 'react-router-dom',
            namespace: 'mock-router',
          }));
          build.onLoad({ filter: /.*/, namespace: 'mock-router' }, () => ({
            contents: `
              import React from 'react';
              export function useSearchParams() {
                return [new URLSearchParams(globalThis.__FITZONE_TEST_SEARCH__ || ''), () => {}];
              }
              export function useLocation() {
                return (
                  globalThis.__FITZONE_TEST_LOCATION__ || {
                    pathname: '/',
                    search: globalThis.__FITZONE_TEST_SEARCH__ || '',
                    hash: '',
                    state: null,
                  }
                );
              }
              export function useNavigate() {
                return () => {};
              }
              export function Navigate({ to, replace }) {
                return React.createElement('div', {
                  'data-redirect-to': to,
                  'data-redirect-replace': String(Boolean(replace)),
                });
              }
              export function Link({ to, children, ...rest }) {
                return React.createElement('a', { href: to, ...rest }, children);
              }
            `,
            loader: 'js',
          }));
        },
      };

      await esbuild.build({
        stdin: {
          contents: `
            export { default as SignupPage } from './src/pages/auth/SignupPage.jsx';
            export { default as LoginPage } from './src/pages/auth/LoginPage.jsx';
            export { AuthContext } from './src/context/AuthContext.jsx';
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
        plugins: [mockRouterPlugin],
        external: ['react', 'react-dom', 'lucide-react', 'react-hot-toast', 'axios'],
      });

      return import(pathToFileURL(outfile).href);
    })();

    return loadPromise;
  }

  function renderAuthenticatedSignup({ SignupPage, AuthContext }, search, role = 'user') {
    globalThis.__FITZONE_TEST_SEARCH__ = search;
    return renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'user-1', role },
            register: async () => ({ id: 'user-1', role }),
          },
        },
        React.createElement(SignupPage)
      )
    );
  }

  it('redirects authenticated user to /dashboard/membership?plan=<slug> for valid plans', async () => {
    const bundle = await loadSignupBundle();

    for (const slug of VALID_MEMBERSHIP_PLAN_SLUGS) {
      const html = renderAuthenticatedSignup(bundle, `?plan=${slug}`);
      assert.match(
        html,
        new RegExp(`data-redirect-to="/dashboard/membership\\?plan=${slug}"`)
      );
      assert.match(html, /data-redirect-replace="true"/);
    }
  });

  it('redirects to /dashboard when plan parameter is missing or invalid', async () => {
    const bundle = await loadSignupBundle();

    for (const search of ['', '?plan=', '?plan=invalid-plan', '?plan=quarterly']) {
      const html = renderAuthenticatedSignup(bundle, search);
      assert.match(html, /data-redirect-to="\/dashboard"/);
      assert.doesNotMatch(html, /\/dashboard\/membership\?plan=/);
    }
  });

  it('redirects admin users to /admin even when ?plan= is present', async () => {
    const bundle = await loadSignupBundle();
    const html = renderAuthenticatedSignup(bundle, '?plan=yearly', 'admin');
    assert.match(html, /data-redirect-to="\/admin"/);
  });

  it('preserves ?plan= when switching between SignupPage and LoginPage and preserves state.from.search on LoginPage', async () => {
    const { LoginPage, SignupPage, AuthContext } = await loadSignupBundle();

    // Unauthenticated SignupPage with ?plan=yearly -> "Log in here" keeps ?plan=yearly
    globalThis.__FITZONE_TEST_SEARCH__ = '?plan=yearly';
    globalThis.__FITZONE_TEST_LOCATION__ = {
      pathname: '/signup',
      search: '?plan=yearly',
      hash: '',
      state: null,
    };
    const signupHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: false,
            loading: false,
            user: null,
            register: async () => ({}),
          },
        },
        React.createElement(SignupPage)
      )
    );
    assert.match(signupHtml, /href="\/login\?plan=yearly"/);

    // Unauthenticated LoginPage redirected from /dashboard/membership?plan=monthly -> "Create an account" keeps ?plan=monthly
    globalThis.__FITZONE_TEST_SEARCH__ = '';
    globalThis.__FITZONE_TEST_LOCATION__ = {
      pathname: '/login',
      search: '',
      hash: '',
      state: {
        from: {
          pathname: '/dashboard/membership',
          search: '?plan=monthly',
          hash: '',
        },
      },
    };
    const unauthLoginHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: false,
            loading: false,
            user: null,
            login: async () => ({}),
          },
        },
        React.createElement(LoginPage)
      )
    );
    assert.match(unauthLoginHtml, /href="\/signup\?plan=monthly"/);

    // Authenticated LoginPage preserves location.state.from.pathname + search
    const authLoginFromHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'u1', role: 'user' },
            login: async () => ({}),
          },
        },
        React.createElement(LoginPage)
      )
    );
    assert.match(
      authLoginFromHtml,
      /data-redirect-to="\/dashboard\/membership\?plan=monthly"/
    );

    // Authenticated LoginPage with ?plan=half-yearly preserves query target
    globalThis.__FITZONE_TEST_SEARCH__ = '?plan=half-yearly';
    globalThis.__FITZONE_TEST_LOCATION__ = {
      pathname: '/login',
      search: '?plan=half-yearly',
      hash: '',
      state: null,
    };
    const authLoginPlanHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'u1', role: 'user' },
            login: async () => ({}),
          },
        },
        React.createElement(LoginPage)
      )
    );
    assert.match(
      authLoginPlanHtml,
      /data-redirect-to="\/dashboard\/membership\?plan=half-yearly"/
    );
  });
});
