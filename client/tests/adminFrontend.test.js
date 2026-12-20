import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  isValidPlanDurationPair,
  validateGrantMembershipForm,
  validateMembershipUpdateForm,
  validatePaymentDateRange,
  validatePlanForm,
  validateUserUpdateForm,
} from '../src/utils/adminValidators.js';

let tempDir = '';
let loadPromise = null;

after(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

async function loadAdminBundle() {
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const cacheRoot = path.resolve('node_modules/.cache');
    await fs.mkdir(cacheRoot, { recursive: true });
    tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-admin8b-test-'));
    const outfile = path.join(tempDir, 'AdminPages.bundle.mjs');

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
            export function Navigate({ to }) {
              return React.createElement('div', { 'data-navigate-to': to });
            }
            export function Outlet() {
              return React.createElement('div', { 'data-outlet': 'true' });
            }
            export function Link({ to, children, ...rest }) {
              return React.createElement('a', { href: to, ...rest }, children);
            }
            export function NavLink({ to, children, className }) {
              return React.createElement('a', { href: to, className: typeof className === 'function' ? className({ isActive: false }) : className }, children);
            }
            export function useLocation() {
              return { pathname: '/admin/users', search: '', hash: '', state: null };
            }
          `,
          loader: 'js',
        }));
      },
    };

    await esbuild.build({
      stdin: {
        contents: `
          export { cleanQueryParams, extractApiErrorMessage } from './src/services/adminService.js';
          export { default as RoleRoute } from './src/components/common/RoleRoute.jsx';
          export { AuthContext } from './src/context/AuthContext.jsx';
          export { default as AdminOverviewPage } from './src/pages/admin/AdminOverviewPage.jsx';
          export { default as AdminUsersPage } from './src/pages/admin/AdminUsersPage.jsx';
          export { default as AdminMembershipsPage } from './src/pages/admin/AdminMembershipsPage.jsx';
          export { default as AdminPlansPage } from './src/pages/admin/AdminPlansPage.jsx';
          export { default as AdminPaymentsPage } from './src/pages/admin/AdminPaymentsPage.jsx';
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

describe('Phase 8B Admin Service & Form Validators', () => {
  it('cleans empty, whitespace, null, and undefined query parameters', async () => {
    const { cleanQueryParams } = await loadAdminBundle();
    const cleaned = cleanQueryParams({
      search: '   ',
      status: 'paid',
      from: '',
      to: undefined,
      page: 1,
      limit: null,
    });
    assert.deepEqual(cleaned, { status: 'paid', page: 1 });
  });

  it('extracts backend validation messages cleanly', async () => {
    const { extractApiErrorMessage } = await loadAdminBundle();
    const msg = extractApiErrorMessage({
      normalizedMessage: 'Fallback normalized',
      response: {
        data: {
          errors: [{ field: 'price', message: 'Plan price cannot be negative.' }],
        },
      },
    });
    assert.equal(msg, 'Plan price cannot be negative.');
  });

  it('validates user updates, manual grants, membership updates, plans, and payment date filters matching Phase 8A rules', () => {
    assert.deepEqual(
      validateUserUpdateForm({ name: 'Arjun Mehta', phone: '+91 98450 12345' }),
      {}
    );
    assert.ok(validateUserUpdateForm({ name: 'A', phone: 'bad' }).name);
    assert.ok(validateUserUpdateForm({ name: 'A', phone: 'bad' }).phone);

    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const grantErrs = validateGrantMembershipForm({
      userId: 'bad-id',
      planId: '6b1fbd4d256daddf88f8b11e',
      startDate: yesterday,
      notes: 'test',
    });
    assert.ok(grantErrs.userId);
    assert.ok(grantErrs.startDate);
    assert.equal(grantErrs.planId, undefined);

    const membershipErrs = validateMembershipUpdateForm({
      extendDays: '10',
      endDate: '2027-01-01',
      notes: '',
    });
    assert.ok(membershipErrs.extendDays);

    assert.equal(isValidPlanDurationPair(1, 30), true);
    assert.equal(isValidPlanDurationPair(6, 180), true);
    assert.equal(isValidPlanDurationPair(12, 365), true);
    assert.equal(isValidPlanDurationPair(12, 30), false);

    const planErrs = validatePlanForm({
      name: 'Yearly Plan',
      slug: 'yearly',
      description: 'Valid description for yearly',
      price: -10,
      durationMonths: 12,
      durationDays: 30,
      featuresText: 'Gym access',
    });
    assert.ok(planErrs.price);
    assert.ok(planErrs.durationDays);

    assert.equal(
      validatePaymentDateRange({ from: '2026-12-20', to: '2026-12-19' }),
      'From date must be on or before To date.'
    );
    assert.equal(
      validatePaymentDateRange({ from: '2026-12-19', to: '2026-12-19' }),
      ''
    );
  });
});

describe('Phase 8B RoleRoute & Admin Pages SSR Bundle Verification', () => {
  it('enforces RoleRoute redirection for unauthenticated and normal users and renders admin outlet only for admin', async () => {
    const { RoleRoute, AuthContext } = await loadAdminBundle();

    const unauthHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        { value: { isAuthenticated: false, loading: false, user: null } },
        React.createElement(RoleRoute, { allowedRoles: ['admin'] })
      )
    );
    assert.match(unauthHtml, /data-navigate-to="\/login"/);

    const userHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'u1', role: 'user' },
          },
        },
        React.createElement(RoleRoute, { allowedRoles: ['admin'] })
      )
    );
    assert.match(userHtml, /data-navigate-to="\/dashboard"/);

    const adminHtml = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'a1', role: 'admin' },
          },
        },
        React.createElement(RoleRoute, { allowedRoles: ['admin'] })
      )
    );
    assert.match(adminHtml, /data-outlet="true"/);
  });

  it('renders all five Admin pages cleanly without runtime errors or mock data', async () => {
    const {
      AuthContext,
      AdminOverviewPage,
      AdminUsersPage,
      AdminMembershipsPage,
      AdminPlansPage,
      AdminPaymentsPage,
    } = await loadAdminBundle();

    const authValue = {
      isAuthenticated: true,
      loading: false,
      user: { id: 'a1', role: 'admin', name: 'FitZone Admin' },
    };

    for (const Page of [
      AdminOverviewPage,
      AdminUsersPage,
      AdminMembershipsPage,
      AdminPlansPage,
      AdminPaymentsPage,
    ]) {
      const html = renderToStaticMarkup(
        React.createElement(
          AuthContext.Provider,
          { value: authValue },
          React.createElement(Page)
        )
      );
      assert.ok(html.length > 0);
      assert.doesNotMatch(html, /2,418|18\.4L|Arjun Mehta|Kavya Menon/);
    }
  });
});
