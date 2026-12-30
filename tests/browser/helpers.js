import { expect } from '@playwright/test';

export async function openStorePage(page, path = '/index.html') {
  await page.goto(path);
  // 壳层挂载完才加这个类：它出现说明页面已经 await 过 store.ready()，并且不会再自己跳走
  await page.waitForFunction(() => document.documentElement.classList.contains('cl-shell-ready'));
}

export async function openSessionStorePage(page) {
  await page.goto('/assets/logo.svg');
  await page.evaluate(async () => {
    const { store } = await import('/src/core/index.js');
    await store.ready();
  });
}

export async function callStore(page, method, ...args) {
  return page.evaluate(async ({ method, args }) => {
    const { store } = await import('/src/core/index.js');
    await store.ready();
    return store[method](...args);
  }, { method, args });
}

export async function login(page, studentId = '2024150101', options = {}) {
  // 在没有壳层的页面里登录：壳层会在登录后自己 reload 或 replace，打断测试随后的跳转
  await openSessionStorePage(page);
  const result = await callStore(page, 'login', {
    studentId,
    password: options.password || 'Campus@2027',
    remember: options.remember === true
  });
  if (!result?.ok) throw new Error(`Login failed: ${result?.error || studentId}`);
  return result.user;
}

export async function loginAndOpen(page, path = '/index.html', studentId = '2024150101', options = {}) {
  await login(page, studentId, options);
  await openStorePage(page, path);
}

export async function openFeed(page, studentId) {
  if (studentId) await loginAndOpen(page, '/index.html', studentId);
  else await openStorePage(page, '/index.html');
  await expect(page.locator('#feed-list [data-post-id]').first()).toBeVisible();
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
}

export async function currentUser(page) {
  return page.evaluate(async () => {
    const { store } = await import('/src/core/index.js');
    await store.ready();
    return store.currentUser();
  });
}

export async function sessionState(page) {
  return page.evaluate(() => ({
    local: localStorage.getItem('sy_session'),
    temporary: sessionStorage.getItem('sy_session')
  }));
}

function listPostsProbeBootstrap(initialHolds = []) {
  const probe = {
    calls: [],
    holds: [],
    nextCallId: 0,
    nextHoldId: 0,
    original: null,
    store: null
  };
  window.__feedListProbe = probe;
  for (const item of initialHolds) {
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    probe.holds.push({
      id: ++probe.nextHoldId,
      match: item.match,
      failure: item.failure || '',
      promise,
      release,
      used: false,
      callId: null
    });
  }

  function matches(opts, match) {
    return Object.entries(match || {}).every(([key, value]) => opts?.[key] === value);
  }

  function wrap(store) {
    if (probe.store === store) return;
    probe.store = store;
    probe.original = store.listPosts;
    store.listPosts = function (opts) {
      const call = { id: ++probe.nextCallId, opts: { ...(opts || {}) }, state: 'calling' };
      probe.calls.push(call);
      const hold = probe.holds.find(item => !item.used && matches(call.opts, item.match));
      if (hold) {
        hold.used = true;
        hold.callId = call.id;
      }
      let result;
      try {
        result = probe.original.call(this, opts);
      } catch (error) {
        call.state = 'error';
        throw error;
      }
      return Promise.resolve(result).then(async value => {
        call.result = value;
        if (!hold) {
          call.state = 'done';
          return value;
        }
        call.state = 'held';
        await hold.promise;
        call.state = 'released';
        if (hold.failure) return { ok: false, error: hold.failure };
        return value;
      }, error => {
        call.state = 'error';
        throw error;
      });
    };
  }

  const namespace = window.SY = window.SY || {};
  let currentStore = namespace.store;
  Object.defineProperty(namespace, 'store', {
    configurable: true,
    get() { return currentStore; },
    set(store) {
      currentStore = store;
      wrap(store);
    }
  });
  if (currentStore) wrap(currentStore);
}

export async function installListPostsProbe(page) {
  await page.evaluate(listPostsProbeBootstrap);
  await page.waitForFunction(() => !!window.__feedListProbe?.store);
}

export async function addListPostsProbe(page, initialHolds = []) {
  await page.addInitScript(listPostsProbeBootstrap, initialHolds);
}

export async function holdListPosts(page, match, failure = '') {
  return page.evaluate(({ match, failure }) => {
    const probe = window.__feedListProbe;
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    const hold = {
      id: ++probe.nextHoldId,
      match,
      failure,
      promise,
      release,
      used: false,
      callId: null
    };
    probe.holds.push(hold);
    return hold.id;
  }, { match, failure });
}

export async function releaseListPosts(page, holdId) {
  await page.evaluate(id => {
    const hold = window.__feedListProbe.holds.find(item => item.id === id);
    if (!hold) throw new Error(`找不到列表请求闸门 ${id}`);
    hold.release();
  }, holdId);
}

async function listPostCalls(page) {
  return page.evaluate(() => window.__feedListProbe.calls.map(call => ({
    id: call.id,
    opts: call.opts,
    state: call.state
  })));
}

export async function waitForListPostCall(page, match, state = 'held', count = 1) {
  await expect.poll(async () => {
    const calls = await listPostCalls(page);
    return calls.filter(call =>
      call.state === state && Object.entries(match).every(([key, value]) => call.opts[key] === value)
    ).length;
  }).toBe(count);
}

export async function makeMainInputDirty(page, value = '尚未提交的草稿') {
  await page.evaluate(value => {
    const textarea = document.createElement('textarea');
    textarea.id = 'browser-test-draft';
    textarea.value = value;
    document.getElementById('cl-main').appendChild(textarea);
    textarea.focus();
  }, value);
  await expect(page.locator('#browser-test-draft')).toBeFocused();
}
