import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import {
  calculateCoverageProgress,
  getPrimaryPaymentReference,
} from '../src/utils/formatters.js';

let tempDir = '';
let bundlePromise = null;

after(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

async function loadDashboardTestBundle() {
  if (bundlePromise) return bundlePromise;

  bundlePromise = (async () => {
    const cacheRoot = path.resolve('node_modules/.cache');
    await fs.mkdir(cacheRoot, { recursive: true });
    tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-dash93-test-'));
    const outfile = path.join(tempDir, 'UserDashboard.bundle.mjs');

    const mockDepsPlugin = {
      name: 'mock-dashboard-test-deps',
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
            export function useSearchParams() {
              return [new URLSearchParams(''), () => {}];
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
            const toast = () => {};
            toast.success = () => {};
            toast.error = () => {};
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
          export { AuthContext } from './src/context/AuthContext.jsx';
          export { default as MembershipSummaryCard } from './src/components/dashboard/MembershipSummaryCard.jsx';
          export { default as UserOverviewPage } from './src/pages/user/UserOverviewPage.jsx';
          export { default as UserPaymentsPage } from './src/pages/user/UserPaymentsPage.jsx';
          export { default as UserMembershipPage } from './src/pages/user/UserMembershipPage.jsx';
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
      return expand(rootFactory(), '0');
    } finally {
      currentDispatcher.current = prevDispatcher;
    }
  }

  async function flushEffects() {
    while (pendingEffects.length > 0) {
      const fn = pendingEffects.shift();
      await fn();
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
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
  if (Array.isArray(node)) return node.map(textContent).join('');
  return textContent(node.props?.children);
}

describe('Phase 9 Subtask 9.3 Dashboard Pure Formatters', () => {
  it('computes coverage progress percentages and primary payment references safely', () => {
    const prog = calculateCoverageProgress({
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2026-12-31T00:00:00.000Z',
      remainingDays: 15,
    });
    assert.equal(prog.totalDays, 30);
    assert.equal(prog.remainingPercent, 50);
    assert.equal(prog.elapsedPercent, 50);

    assert.deepEqual(calculateCoverageProgress({}), {
      totalDays: 0,
      remainingPercent: 0,
      elapsedPercent: 0,
    });

    assert.equal(
      getPrimaryPaymentReference({
        razorpayPaymentId: 'pay_123',
        razorpayOrderId: 'order_123',
        receipt: 'rcpt_123',
      }),
      'pay_123'
    );
    assert.equal(
      getPrimaryPaymentReference({
        razorpayOrderId: 'order_123',
        receipt: 'rcpt_123',
      }),
      'order_123'
    );
    assert.equal(getPrimaryPaymentReference({ receipt: 'rcpt_123' }), 'rcpt_123');
    assert.equal(getPrimaryPaymentReference(null), '—');
  });
});

describe('Phase 9 Subtask 9.3 MembershipSummaryCard', () => {
  it('renders progress indicator and current-period breakdown for active membership with queued renewals', async () => {
    const { MembershipSummaryCard } = await loadDashboardTestBundle();
    const app = mountWithHooks(() =>
      React.createElement(MembershipSummaryCard, {
        membershipData: {
          status: 'active',
          membership: {
            id: 'm1',
            plan: { name: 'Monthly Plan', durationMonths: 1 },
          },
          coverage: {
            startDate: '2026-12-01T00:00:00.000Z',
            endDate: '2027-01-30T00:00:00.000Z',
            currentPeriodEndDate: '2026-12-31T00:00:00.000Z',
            remainingDays: 30,
            currentPeriodRemainingDays: 12,
            startsInDays: 0,
            isExpiringSoon: false,
            queuedRenewalsCount: 1,
          },
        },
      })
    );

    const tree = app.render();
    const bars = collectNodes(
      tree,
      (n) => n.props?.role === 'progressbar'
    );
    assert.equal(bars.length, 1);
    assert.equal(bars[0].props['aria-valuenow'], 50);

    const text = textContent(tree);
    assert.match(text, /Coverage Remaining/i);
    assert.match(text, /Current billing period ends/i);
    assert.match(text, /\+1 Queued Renewal/i);
  });
});

describe('Phase 9 Subtask 9.3 UserOverviewPage, UserPaymentsPage & UserMembershipPage', () => {
  it('loads overview with Last Payment metric, Recent Payment History, payment detail modal, and partial error tolerance', async () => {
    const { api, configureApiAuth, AuthContext, UserOverviewPage } =
      await loadDashboardTestBundle();
    const originalAdapter = api.defaults.adapter;

    configureApiAuth({ getToken: () => 'jwt-93' });
    AuthContext._currentValue = {
      user: { id: 'u93', name: 'Ananya Verma', role: 'user' },
      token: 'jwt-93',
      loading: false,
      isAuthenticated: true,
    };

    const samplePayment = {
      id: 'pay1',
      receipt: 'rcpt_ananya_1',
      razorpayOrderId: 'order_ananya_1',
      razorpayPaymentId: 'pay_ananya_1',
      amount: 8999,
      currency: 'INR',
      paymentMethod: 'upi',
      status: 'paid',
      verifiedVia: 'checkout',
      paidAt: '2026-12-15T10:00:00.000Z',
      createdAt: '2026-12-15T09:58:00.000Z',
      plan: { id: 'p3', name: 'Yearly Plan', durationDays: 365 },
      membership: {
        id: 'm93',
        startDate: '2026-12-15T10:00:00.000Z',
        endDate: '2027-12-15T10:00:00.000Z',
        status: 'active',
      },
    };

    let failPaymentsOnly = false;

    api.defaults.adapter = async (config) => {
      if (config.url === '/memberships/my-current') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            status: 'active',
            membership: {
              id: 'm93',
              plan: {
                id: 'p3',
                name: 'Yearly Plan',
                price: 8999,
                durationMonths: 12,
                durationDays: 365,
              },
            },
            coverage: {
              startDate: '2026-12-15T10:00:00.000Z',
              endDate: '2027-12-15T10:00:00.000Z',
              remainingDays: 361,
              startsInDays: 0,
              isExpiringSoon: false,
              queuedRenewalsCount: 0,
            },
          },
        };
      }
      if (config.url === '/memberships/my-history') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            memberships: [],
            pagination: { page: 1, limit: 1, total: 2, totalPages: 2 },
          },
        };
      }
      if (config.url === '/payments/my-history') {
        if (failPaymentsOnly) {
          const err = new Error('Payments unavailable');
          err.response = {
            status: 500,
            data: { message: 'Recent payment history could not be loaded.' },
          };
          throw err;
        }
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            payments: [samplePayment],
            pagination: { page: 1, limit: 5, total: 1, totalPages: 1 },
          },
        };
      }
      throw new Error(`Unexpected request: ${config.url}`);
    };

    try {
      const app = mountWithHooks(() => React.createElement(UserOverviewPage));
      app.render();
      await app.flushEffects();
      let tree = app.render();

      const text = textContent(tree);
      assert.match(text, /ANANYA VERMA/i);
      assert.match(text, /Edit Profile/i);
      assert.match(text, /Last Payment/i);
      assert.match(text, /Recent Payment History/i);
      assert.match(text, /pay_ananya_1/);
      assert.match(text, /Yearly Plan/);

      // Regression guard: Last Payment header/badge wraps cleanly at desktop 1280px
      const lastPaymentRow = collectNodes(
        tree,
        (n) =>
          n.type === 'div' &&
          typeof n.props?.className === 'string' &&
          n.props.className.includes('flex-wrap') &&
          textContent(n).includes('₹8,999')
      );
      assert.equal(lastPaymentRow.length, 1);

      // Click View opens CustomerPaymentDetailModal with sanitized details
      const viewBtn = collectNodes(
        tree,
        (n) =>
          n.type === 'button' &&
          n.props?.['aria-label'] === 'View transaction pay_ananya_1'
      )[0];
      viewBtn.props.onClick();
      tree = app.render();
      const modalText = textContent(tree);
      assert.match(modalText, /Transaction Details/i);
      assert.match(modalText, /rcpt_ananya_1/);
      assert.match(modalText, /order_ananya_1/);
      assert.match(modalText, /Activated Membership Coverage/i);

      // Partial error tolerance: if payments fails, membership overview still renders
      failPaymentsOnly = true;
      const partialApp = mountWithHooks(() => React.createElement(UserOverviewPage));
      partialApp.render();
      await partialApp.flushEffects();
      const partialTree = partialApp.render();
      const partialText = textContent(partialTree);
      assert.match(partialText, /Yearly Plan/);
      assert.match(partialText, /Recent payment history could not be loaded/i);
    } finally {
      api.defaults.adapter = originalAdapter;
      AuthContext._currentValue = null;
    }
  });

  it('displays paginated payment history and opens failure/pending details in UserPaymentsPage', async () => {
    const { api, configureApiAuth, UserPaymentsPage } =
      await loadDashboardTestBundle();
    const originalAdapter = api.defaults.adapter;

    configureApiAuth({ getToken: () => 'jwt-93' });

    const failedPayment = {
      id: 'pay-fail-1',
      receipt: 'rcpt_fail_1',
      razorpayOrderId: 'order_fail_1',
      razorpayPaymentId: null,
      amount: 999,
      currency: 'INR',
      paymentMethod: '',
      status: 'failed',
      verifiedVia: null,
      failureReason: 'Bank declined the test transaction.',
      createdAt: '2026-12-18T12:00:00.000Z',
      planSnapshot: { name: 'Monthly Plan', durationDays: 30 },
      membership: null,
    };

    api.defaults.adapter = async (config) => {
      if (config.url === '/payments/my-history') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            payments: [failedPayment],
            pagination: { page: 1, limit: 10, total: 12, totalPages: 2 },
          },
        };
      }
      throw new Error(`Unexpected URL: ${config.url}`);
    };

    try {
      const app = mountWithHooks(() => React.createElement(UserPaymentsPage));
      app.render();
      await app.flushEffects();
      let tree = app.render();

      const text = textContent(tree);
      assert.match(text, /Total Transactions: 12/);
      assert.match(text, /order_fail_1/);
      assert.match(text, /Page 1 of 2/);

      const viewBtn = collectNodes(
        tree,
        (n) =>
          n.type === 'button' &&
          n.props?.['aria-label'] === 'View transaction order_fail_1'
      )[0];
      viewBtn.props.onClick();
      tree = app.render();
      const modalText = textContent(tree);
      assert.match(modalText, /Gateway Failure Note/i);
      assert.match(modalText, /Bank declined the test transaction/i);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('displays membership source badges and opens record details modal in UserMembershipPage', async () => {
    const { api, configureApiAuth, UserMembershipPage } =
      await loadDashboardTestBundle();
    const originalAdapter = api.defaults.adapter;

    configureApiAuth({ getToken: () => 'jwt-93' });

    const grantedMembership = {
      id: 'm-grant-1',
      plan: {
        id: 'p2',
        name: 'Half-Yearly Plan',
        price: 4999,
        durationMonths: 6,
        durationDays: 180,
      },
      source: 'admin_grant',
      isManualGrant: true,
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2027-05-30T00:00:00.000Z',
      effectiveStatus: 'active',
      remainingDays: 162,
      startsInDays: 0,
      notes: 'Complimentary loyalty extension.',
      createdAt: '2026-12-01T08:00:00.000Z',
    };

    api.defaults.adapter = async (config) => {
      if (config.url === '/plans') {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, plans: [] },
        };
      }
      if (config.url === '/memberships/my-current') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            status: 'active',
            membership: grantedMembership,
            coverage: {
              startDate: grantedMembership.startDate,
              endDate: grantedMembership.endDate,
              remainingDays: 162,
              startsInDays: 0,
              isExpiringSoon: false,
              queuedRenewalsCount: 0,
            },
            queuedRenewals: [],
          },
        };
      }
      if (config.url === '/memberships/my-history') {
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            memberships: [grantedMembership],
            pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
          },
        };
      }
      throw new Error(`Unexpected URL: ${config.url}`);
    };

    try {
      const app = mountWithHooks(() => React.createElement(UserMembershipPage));
      app.render();
      await app.flushEffects();
      let tree = app.render();

      const text = textContent(tree);
      assert.match(text, /Membership History/i);
      assert.match(text, /Admin Grant/i);
      assert.match(text, /180 Days/);

      const viewBtn = collectNodes(
        tree,
        (n) =>
          n.type === 'button' &&
          n.props?.['aria-label'] === 'View membership Half-Yearly Plan'
      )[0];
      viewBtn.props.onClick();
      tree = app.render();
      const modalText = textContent(tree);
      assert.match(modalText, /Membership Record Details/i);
      assert.match(modalText, /Complimentary loyalty extension/i);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});
