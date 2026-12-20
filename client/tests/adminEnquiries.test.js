import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { validateEnquiryUpdateForm } from '../src/utils/adminValidators.js';

let tempDir = '';
let bundlePromise = null;
const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
const prevWindow = globalThis.window;

if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    addEventListener() {},
    removeEventListener() {},
  };
}

after(async () => {
  if (!hadWindow) {
    delete globalThis.window;
  } else {
    globalThis.window = prevWindow;
  }
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

async function loadAdminEnquiriesBundle() {
  if (bundlePromise) return bundlePromise;

  bundlePromise = (async () => {
    const cacheRoot = path.resolve('node_modules/.cache');
    await fs.mkdir(cacheRoot, { recursive: true });
    tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-enq10c-test-'));
    const outfile = path.join(tempDir, 'AdminEnquiries.bundle.mjs');

    const mockDepsPlugin = {
      name: 'mock-admin-enquiries-deps',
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
            export function useNavigate() {
              return () => {};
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
          export { adminService } from './src/services/adminService.js';
          export { AuthContext } from './src/context/AuthContext.jsx';
          export { default as AdminLayout } from './src/layouts/AdminLayout.jsx';
          export { default as AdminEnquiriesPage } from './src/pages/admin/AdminEnquiriesPage.jsx';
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
    const prev = currentDispatcher.current;
    currentDispatcher.current = makeHooksProxy();
    try {
      return expand(rootFactory(), '0');
    } finally {
      currentDispatcher.current = prev;
    }
  }

  async function flushEffects() {
    while (pendingEffects.length > 0) {
      const fn = pendingEffects.shift();
      await fn();
    }
    await new Promise((r) => setTimeout(r, 25));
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

describe('Phase 10C Enquiry Validators, Admin Sidebar & Service', () => {
  it('validates enquiry status and adminNote bounds cleanly', () => {
    assert.deepEqual(
      validateEnquiryUpdateForm({ status: 'resolved', adminNote: 'Called member.' }),
      {}
    );
    assert.ok(
      validateEnquiryUpdateForm({ status: 'unknown', adminNote: 'ok' }).status
    );
    assert.ok(
      validateEnquiryUpdateForm({
        status: 'new',
        adminNote: 'x'.repeat(501),
      }).adminNote
    );
  });

  it('includes Enquiries link in AdminLayout sidebar', async () => {
    const { AuthContext, AdminLayout } = await loadAdminEnquiriesBundle();
    const html = renderToStaticMarkup(
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            isAuthenticated: true,
            loading: false,
            user: { id: 'a1', role: 'admin' },
            logout: () => {},
          },
        },
        React.createElement(AdminLayout)
      )
    );
    assert.match(html, /href="\/admin\/enquiries"/);
    assert.match(html, /Enquiries/);
  });

  it('calls admin enquiry APIs with cleaned query parameters and PATCH payloads', async () => {
    const { api, configureApiAuth, adminService } =
      await loadAdminEnquiriesBundle();
    const originalAdapter = api.defaults.adapter;
    const requests = [];

    configureApiAuth({ getToken: () => 'admin-jwt-10c' });
    api.defaults.adapter = async (config) => {
      requests.push({
        method: config.method,
        url: config.url,
        params: config.params,
        data: config.data ? JSON.parse(config.data) : null,
      });
      return {
        status: 200,
        headers: {},
        config,
        data: { success: true, enquiries: [], enquiry: { id: 'e1' } },
      };
    };

    try {
      await adminService.listEnquiries({
        status: 'new',
        notificationStatus: 'failed',
        search: '  hamirpur ',
        page: 2,
        limit: 10,
      });
      assert.equal(requests[0].url, '/admin/enquiries');
      assert.deepEqual(requests[0].params, {
        status: 'new',
        notificationStatus: 'failed',
        search: 'hamirpur',
        page: 2,
        limit: 10,
      });

      await adminService.getEnquiryById('e1');
      assert.equal(requests[1].url, '/admin/enquiries/e1');

      await adminService.updateEnquiry('e1', {
        status: 'resolved',
        adminNote: 'Followed up',
      });
      assert.equal(requests[2].method, 'patch');
      assert.deepEqual(requests[2].data, {
        status: 'resolved',
        adminNote: 'Followed up',
      });
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});

describe('Phase 10C AdminEnquiriesPage & EnquiryDetailModal Interactions', () => {
  it('renders KPI cards, failed alerts, filters, error retry, empty clear-filters, and updates enquiry status/note via modal', async () => {
    const { api, configureApiAuth, AdminEnquiriesPage, toastCalls } =
      await loadAdminEnquiriesBundle();
    const originalAdapter = api.defaults.adapter;
    toastCalls.success.length = 0;
    toastCalls.error.length = 0;

    let failInitialLoad = true;
    let patchCount = 0;

    const inquiryRecord = {
      id: 'inq-10c-1',
      name: 'Riya Chauhan',
      email: 'riya@fitzone.in',
      phone: '+91 98111 44556',
      message: 'Need morning personal training availability at Hamirpur branch.',
      status: 'new',
      adminNote: '',
      notificationStatus: 'failed',
      notificationError: 'SMTP ECONNREFUSED 587',
      notifiedAt: null,
      resolvedBy: null,
      resolvedByEmail: '',
      resolvedAt: null,
      createdAt: '2026-12-19T08:00:00.000Z',
    };

    configureApiAuth({ getToken: () => 'admin-jwt-10c' });
    api.defaults.adapter = async (config) => {
      if (config.url === '/admin/enquiries' && config.method === 'get') {
        if (failInitialLoad) {
          failInitialLoad = false;
          const err = new Error('Temporary DB error');
          err.response = {
            status: 500,
            data: { message: 'Unable to query enquiries.' },
          };
          throw err;
        }
        const statusParam = config.params?.status || 'all';
        const notifParam = config.params?.notificationStatus || 'all';
        const list =
          (statusParam === 'all' || statusParam === inquiryRecord.status) &&
          (notifParam === 'all' ||
            notifParam === inquiryRecord.notificationStatus)
            ? [{ ...inquiryRecord }]
            : [];
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            enquiries: list,
            summary: {
              total: 1,
              new: inquiryRecord.status === 'new' ? 1 : 0,
              in_progress: 0,
              resolved: inquiryRecord.status === 'resolved' ? 1 : 0,
              archived: 0,
              failedNotifications: 1,
            },
            pagination: {
              page: 1,
              limit: 10,
              total: list.length,
              totalPages: 1,
            },
          },
        };
      }

      if (config.url === `/admin/enquiries/${inquiryRecord.id}` && config.method === 'get') {
        return {
          status: 200,
          headers: {},
          config,
          data: { success: true, enquiry: { ...inquiryRecord } },
        };
      }

      if (config.url === `/admin/enquiries/${inquiryRecord.id}` && config.method === 'patch') {
        patchCount += 1;
        const body = JSON.parse(config.data);
        if (body.status) inquiryRecord.status = body.status;
        if (body.adminNote !== undefined) inquiryRecord.adminNote = body.adminNote;
        if (body.status === 'resolved') {
          inquiryRecord.resolvedBy = 'admin-1';
          inquiryRecord.resolvedByEmail = 'adminfitzone234@gmail.com';
          inquiryRecord.resolvedAt = '2026-12-19T16:00:00.000Z';
        }
        return {
          status: 200,
          headers: {},
          config,
          data: {
            success: true,
            message: 'Contact inquiry updated successfully.',
            enquiry: { ...inquiryRecord },
          },
        };
      }

      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    try {
      const app = mountWithHooks(() => React.createElement(AdminEnquiriesPage));

      // 1. Initial load error -> Retry recovers cleanly
      app.render();
      await app.flushEffects();
      let tree = app.render();
      assert.match(textContent(tree), /Unable to query enquiries/i);

      const retryBtn = collectNodes(
        tree,
        (n) => n.type === 'button' && textContent(n).includes('Retry')
      )[0];
      retryBtn.props.onClick();
      tree = app.render();
      await app.flushEffects();
      tree = app.render();

      const pageText = textContent(tree);
      assert.match(pageText, /CUSTOMER ENQUIRIES/i);
      assert.match(pageText, /Riya Chauhan/);
      assert.match(pageText, /SMTP ECONNREFUSED 587/);
      assert.match(pageText, /Failed Alerts/);

      // 2. Filtering to Archived yields Empty State with Clear Filters button
      const archivedTab = collectNodes(
        tree,
        (n) => n.type === 'button' && textContent(n) === 'Archived'
      )[0];
      archivedTab.props.onClick();
      tree = app.render();
      await app.flushEffects();
      tree = app.render();
      assert.match(textContent(tree), /No Enquiries Found/i);

      const clearBtn = collectNodes(
        tree,
        (n) => n.type === 'button' && textContent(n).includes('Clear Filters')
      )[0];
      clearBtn.props.onClick();
      tree = app.render();
      await app.flushEffects();
      tree = app.render();
      assert.match(textContent(tree), /Riya Chauhan/);

      // 3. Open Manage modal -> displays failed notification alert + updates status & note
      const manageBtn = collectNodes(
        tree,
        (n) =>
          n.type === 'button' &&
          n.props?.['aria-label'] === 'Manage enquiry from Riya Chauhan'
      )[0];
      manageBtn.props.onClick();
      tree = app.render();
      await app.flushEffects();
      tree = app.render();

      const modalText = textContent(tree);
      assert.match(modalText, /Admin Email Notification Failed/i);
      assert.match(modalText, /SMTP ECONNREFUSED 587/);
      assert.match(modalText, /Need morning personal training availability/i);

      const statusSelect = collectNodes(
        tree,
        (n) => n.type === 'select' && n.props?.name === 'status'
      )[0];
      const noteArea = collectNodes(
        tree,
        (n) => n.type === 'textarea' && n.props?.name === 'adminNote'
      )[0];
      statusSelect.props.onChange({ target: { value: 'resolved' } });
      noteArea.props.onChange({
        target: { value: 'Called Riya and scheduled 7 AM trial.' },
      });
      tree = app.render();

      const modalForm = collectNodes(
        tree,
        (n) => n.type === 'form' && n.props?.id === 'enquiry-update-form'
      )[0];
      const p1 = modalForm.props.onSubmit({ preventDefault() {} });
      const p2 = modalForm.props.onSubmit({ preventDefault() {} });
      await Promise.all([p1, p2]);
      tree = app.render();
      await app.flushEffects();
      tree = app.render();

      assert.equal(patchCount, 1);
      assert.equal(toastCalls.success.at(-1), 'Contact inquiry updated successfully.');
      assert.match(textContent(tree), /Called Riya and scheduled 7 AM trial/);
      assert.match(textContent(tree), /Resolved by adminfitzone234@gmail.com/i);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});
