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

async function loadContactBundle() {
  if (bundlePromise) return bundlePromise;

  bundlePromise = (async () => {
    const cacheRoot = path.resolve('node_modules/.cache');
    await fs.mkdir(cacheRoot, { recursive: true });
    tempDir = await fs.mkdtemp(path.join(cacheRoot, 'fitzone-contact10-test-'));
    const outfile = path.join(tempDir, 'ContactPage.bundle.mjs');

    const mockDepsPlugin = {
      name: 'mock-contact-deps',
      setup(build) {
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
          export { default as api } from './src/services/api.js';
          export { contactService } from './src/services/contactService.js';
          export { default as ContactPage } from './src/pages/public/ContactPage.jsx';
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
          stateList[idx] = `contact-id-${activeKey}-${idx}`;
        }
        return stateList[idx];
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

  return { render };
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

describe('Phase 10 Contact Service & ContactPage API Integration', () => {
  it('calls POST /contact and normalizes server errors', async () => {
    const { api, contactService } = await loadContactBundle();
    const originalAdapter = api.defaults.adapter;
    const seen = [];

    api.defaults.adapter = async (config) => {
      seen.push({
        method: config.method,
        url: config.url,
        data: JSON.parse(config.data),
      });
      if (seen.length === 1) {
        return {
          status: 201,
          headers: {},
          config,
          data: {
            success: true,
            message: 'Inquiry received!',
            inquiry: { id: 'inq1', status: 'new' },
          },
        };
      }
      const err = new Error('Too Many Requests');
      err.response = {
        status: 429,
        data: { message: 'Too many contact inquiries sent. Please try again later.' },
      };
      throw err;
    };

    try {
      const okRes = await contactService.submitInquiry({
        name: 'Riya Sharma',
        email: 'riya@fitzone.in',
        phone: '+91 88108 64858',
        message: 'Interested in personal training schedule.',
      });
      assert.equal(okRes.success, true);
      assert.equal(seen[0].method, 'post');
      assert.equal(seen[0].url, '/contact');

      await assert.rejects(
        () =>
          contactService.submitInquiry({
            name: 'Riya Sharma',
            email: 'riya@fitzone.in',
            phone: '+91 88108 64858',
            message: 'Second attempt hits rate limit.',
          }),
        (err) => {
          assert.equal(err.status, 429);
          assert.match(err.normalizedMessage, /too many contact inquiries/i);
          return true;
        }
      );
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('validates fields, maps server errors, prevents duplicate submissions, and resets form on 201 success', async () => {
    const { api, ContactPage, toastCalls } = await loadContactBundle();
    const originalAdapter = api.defaults.adapter;
    toastCalls.success.length = 0;
    toastCalls.error.length = 0;

    let postCount = 0;
    let shouldRejectApi = true;
    let resolveDeferred;

    api.defaults.adapter = async (config) => {
      postCount += 1;
      const body = JSON.parse(config.data);
      assert.deepEqual(Object.keys(body).sort(), ['email', 'message', 'name', 'phone']);

      if (shouldRejectApi) {
        shouldRejectApi = false;
        const err = new Error('Validation failed');
        err.response = {
          status: 400,
          data: {
            message: 'Validation failed.',
            errors: [
              { field: 'name', message: 'Full name rejected by server.' },
            ],
          },
        };
        throw err;
      }

      return new Promise((resolve) => {
        resolveDeferred = () =>
          resolve({
            status: 201,
            headers: {},
            config,
            data: {
              success: true,
              message: 'Inquiry received! Our FitZone team will contact you shortly.',
            },
          });
      });
    };

    try {
      const app = mountWithHooks(() => React.createElement(ContactPage));
      let tree = app.render();

      const getInputs = (root) => {
        const inputs = collectNodes(root, (n) => n.type === 'input');
        const textarea = collectNodes(root, (n) => n.type === 'textarea')[0];
        return {
          nameInput: inputs[0],
          phoneInput: inputs[1],
          emailInput: inputs[2],
          messageArea: textarea,
        };
      };

      // Invalid phone blocked client-side before API call
      let fields = getInputs(tree);
      fields.nameInput.props.onChange({ target: { value: 'Rohan Sharma' } });
      fields.phoneInput.props.onChange({ target: { value: 'invalid!' } });
      fields.emailInput.props.onChange({ target: { value: 'rohan@fitzone.in' } });
      fields.messageArea.props.onChange({
        target: { value: 'Interested in visiting the Hamirpur club.' },
      });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();
      assert.equal(postCount, 0);
      assert.match(textContent(tree), /Please enter a valid phone number/i);

      // Fix phone -> triggers API 400 error -> maps `name` error to fullName and keeps values
      fields = getInputs(tree);
      fields.phoneInput.props.onChange({ target: { value: '+91 88108 64858' } });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();
      assert.equal(postCount, 1);
      assert.match(textContent(tree), /Full name rejected by server/i);
      assert.equal(getInputs(tree).nameInput.props.value, 'Rohan Sharma');
      assert.match(getInputs(tree).messageArea.props.value, /Hamirpur club/);

      // Second submit succeeds after deferred resolution, and duplicate submit during flight is blocked
      const firstSubmit = collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      tree = app.render();
      await collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(postCount, 2);

      resolveDeferred();
      await firstSubmit;
      tree = app.render();
      fields = getInputs(tree);
      assert.equal(fields.nameInput.props.value, '');
      assert.equal(fields.phoneInput.props.value, '');
      assert.equal(fields.emailInput.props.value, '');
      assert.equal(fields.messageArea.props.value, '');
      assert.match(toastCalls.success.at(-1), /Inquiry received/i);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('blocks same-frame rapid double submissions via synchronous ref lock and unlocks cleanly on failure and success', async () => {
    const { api, ContactPage } = await loadContactBundle();
    const originalAdapter = api.defaults.adapter;

    let postCount = 0;
    let shouldFail = true;
    let resolveNext = null;

    api.defaults.adapter = async (config) => {
      postCount += 1;
      return new Promise((resolve, reject) => {
        resolveNext = () => {
          if (shouldFail) {
            shouldFail = false;
            const err = new Error('Server error');
            err.response = {
              status: 500,
              data: { message: 'Temporary server outage.' },
            };
            reject(err);
            return;
          }
          resolve({
            status: 201,
            headers: {},
            config,
            data: {
              success: true,
              message: 'Inquiry received!',
            },
          });
        };
      });
    };

    try {
      const app = mountWithHooks(() => React.createElement(ContactPage));
      let tree = app.render();

      const fillValid = (root) => {
        const inputs = collectNodes(root, (n) => n.type === 'input');
        const textarea = collectNodes(root, (n) => n.type === 'textarea')[0];
        inputs[0].props.onChange({ target: { value: 'Kiran Joshi' } });
        inputs[1].props.onChange({ target: { value: '+91 98111 55566' } });
        inputs[2].props.onChange({ target: { value: 'kiran@fitzone.in' } });
        textarea.props.onChange({
          target: { value: 'Checking same-frame rapid double-submit protection.' },
        });
      };

      fillValid(tree);
      tree = app.render();

      // Fire TWO submit events synchronously against the SAME rendered form (before React re-renders)
      const sameForm = collectNodes(tree, (n) => n.type === 'form')[0];
      const p1 = sameForm.props.onSubmit({ preventDefault() {} });
      const p2 = sameForm.props.onSubmit({ preventDefault() {} });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(postCount, 1);

      // Fail first attempt -> lock must release so user can retry immediately
      resolveNext();
      await Promise.all([p1, p2]);
      tree = app.render();

      // Retry succeeds and duplicate click during flight is still blocked
      const retryForm = collectNodes(tree, (n) => n.type === 'form')[0];
      const r1 = retryForm.props.onSubmit({ preventDefault() {} });
      const r2 = retryForm.props.onSubmit({ preventDefault() {} });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(postCount, 2);

      resolveNext();
      await Promise.all([r1, r2]);
      tree = app.render();

      // Lock releases after success too, allowing a subsequent new inquiry
      fillValid(tree);
      tree = app.render();
      const s1 = collectNodes(tree, (n) => n.type === 'form')[0].props.onSubmit({
        preventDefault() {},
      });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(postCount, 3);
      resolveNext();
      await s1;
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});
