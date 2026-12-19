import { test, expect } from '@playwright/test';
import {
  loginAndOpen, openStorePage, callStore, currentUser, sessionState, makeMainInputDirty
} from './helpers.js';

async function recordAuthEvents(page) {
  await page.evaluate(async () => {
    const { store } = await import('/src/core/index.js');
    window.__browserAuthEvents = [];
    window.__browserChangeEvents = [];
    store.on('auth', event => {
      window.__browserAuthEvents.push({ userId: event.user?.id || null, source: event.source, reason: event.reason });
    });
    store.on('change', event => {
      window.__browserChangeEvents.push({ source: event.source, reason: event.reason });
    });
  });
}

async function authEvents(page) {
  return page.evaluate(() => window.__browserAuthEvents?.slice() || []);
}

async function openSessionStorePage(page) {
  await page.goto('/assets/logo.svg');
  await page.evaluate(async () => {
    const { store } = await import('/src/core/index.js');
    await store.ready();
  });
}

test('真实跨页面临时会话握手、切号与登出同步', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101');
  await makeMainInputDirty(page, '第一页草稿');
  const second = await context.newPage();
  await openStorePage(second, '/publish.html');
  await makeMainInputDirty(second, '第二页草稿');
  expect((await currentUser(second))?.id).toBe('u01');
  expect((await sessionState(second)).temporary).toBeTruthy();
  expect((await sessionState(second)).local).toBeNull();
  await recordAuthEvents(second);

  const switched = await callStore(page, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  });
  expect(switched.ok).toBe(true);
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u02');
  expect((await sessionState(second)).local).toBeTruthy();
  expect((await sessionState(second)).temporary).toBeNull();
  await expect.poll(async () => (await authEvents(second)).some(event => event.userId === 'u02')).toBe(true);

  expect((await callStore(page, 'logout')).ok).toBe(true);
  await expect.poll(() => currentUser(second)).toBeNull();
  await expect.poll(() => second.evaluate(() => window.__browserChangeEvents.some(event => event.reason === 'logout'))).toBe(true);
  expect((await sessionState(second)).local).toBeNull();
  expect((await sessionState(second)).temporary).toBeNull();
  const events = await authEvents(second);
  expect(events.some(event => event.userId === 'u02')).toBe(true);
  const remoteLogout = event => event.userId === null && event.source === 'remote' && event.reason === 'logout';
  expect(events.some(remoteLogout)).toBe(true);

  const changeCount = await second.evaluate(() => window.__browserChangeEvents.length);
  expect((await callStore(page, 'logout')).ok).toBe(true);
  await expect.poll(() => second.evaluate(() => window.__browserChangeEvents.length)).toBeGreaterThan(changeCount);
  expect(await currentUser(second)).toBeNull();
  expect((await sessionState(second)).local).toBeNull();
  expect((await sessionState(second)).temporary).toBeNull();
  expect((await authEvents(second)).some(remoteLogout)).toBe(true);
  await second.close();
});

test('临时会话跨页登出同步语义完整的远端游客事件', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101');
  await makeMainInputDirty(page, '第一页草稿');
  const second = await context.newPage();
  await openStorePage(second, '/publish.html');
  await makeMainInputDirty(second, '第二页草稿');
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u01');
  expect((await sessionState(second)).temporary).toBeTruthy();
  await recordAuthEvents(second);

  expect((await callStore(page, 'logout')).ok).toBe(true);
  await expect.poll(() => second.evaluate(() => window.__browserChangeEvents.some(event => event.reason === 'logout'))).toBe(true);
  expect(await currentUser(second)).toBeNull();
  expect((await sessionState(second)).temporary).toBeNull();
  const events = await authEvents(second);
  expect(events.some(event => event.userId === null && event.source === 'remote' && event.reason === 'logout')).toBe(true);
  await second.close();
});

test('原生 BroadcastChannel 跨页改密平滑轮换且旧会话失效', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101');
  await makeMainInputDirty(page, '第一页草稿');
  const oldSession = JSON.parse((await sessionState(page)).temporary);
  const second = await context.newPage();
  await openStorePage(second, '/publish.html');
  await makeMainInputDirty(second, '第二页草稿');
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u01');

  const changed = await callStore(page, 'changePassword', 'Campus@2027', 'final456');
  expect(changed.ok).toBe(true);
  const rotated = JSON.parse((await sessionState(page)).temporary);
  expect(rotated.loginAt).toBeGreaterThan(oldSession.loginAt);
  expect((await currentUser(page))?.id).toBe('u01');
  await expect.poll(async () => {
    const raw = (await sessionState(second)).temporary;
    return raw ? JSON.parse(raw).loginAt : 0;
  }).toBe(rotated.loginAt);
  expect((await currentUser(second))?.id).toBe('u01');

  await page.evaluate(session => {
    localStorage.removeItem('sy_session');
    sessionStorage.setItem('sy_session', JSON.stringify(session));
  }, oldSession);
  expect(await currentUser(page)).toBeNull();
  expect((await currentUser(second))?.id).toBe('u01');
  await second.close();
});

test('整体延迟 BroadcastChannel 让 storage 先同步时改密不误登出', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101');
  await makeMainInputDirty(page, '第一页草稿');
  const oldSession = JSON.parse((await sessionState(page)).temporary);
  const second = await context.newPage();
  await second.addInitScript(() => {
    const NativeBroadcastChannel = window.BroadcastChannel;
    window.__broadcastGate = { enabled: false, held: [], promise: null, release: null };
    window.BroadcastChannel = class extends NativeBroadcastChannel {
      set onmessage(handler) {
        super.onmessage = event => {
          const gate = window.__broadcastGate;
          if (!gate.enabled) {
            handler(event);
            return;
          }
          gate.held.push(event.data);
          gate.promise.then(() => handler(event));
        };
      }
      get onmessage() { return super.onmessage; }
    };
  });
  await openStorePage(second, '/index.html');
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u01');
  await recordAuthEvents(page);
  await recordAuthEvents(second);
  await second.evaluate(() => {
    window.__cleanShellMarker = 'clean-shell';
    const gate = window.__broadcastGate;
    gate.enabled = true;
    gate.promise = new Promise(resolve => { gate.release = resolve; });
  });

  const changed = await callStore(page, 'changePassword', 'Campus@2027', 'final456');
  expect(changed.ok).toBe(true);
  const rotated = JSON.parse((await sessionState(page)).temporary);
  expect(rotated.loginAt).toBeGreaterThan(oldSession.loginAt);
  await expect.poll(() => second.evaluate(() => window.__broadcastGate.held.some(message =>
    message.type === 'auth-sync' && message.action === 'password-change'
  ))).toBe(true);
  expect((await currentUser(second))?.id).toBe('u01');
  expect((await sessionState(second)).temporary).toBe(JSON.stringify(oldSession));
  expect(await second.evaluate(() => window.__cleanShellMarker)).toBe('clean-shell');
  await second.evaluate(() => {
    window.__broadcastGate.release();
    window.__broadcastGate.enabled = false;
  });

  await expect.poll(async () => {
    const raw = (await sessionState(second)).temporary;
    return raw ? JSON.parse(raw).loginAt : 0;
  }).toBe(rotated.loginAt);
  expect((await currentUser(page))?.id).toBe('u01');
  expect((await currentUser(second))?.id).toBe('u01');
  expect((await authEvents(page)).some(event => event.userId === null)).toBe(false);
  expect((await authEvents(second)).some(event => event.userId === null)).toBe(false);
  await expect(second).toHaveURL(/\/index\.html$/);
  await expect(second.locator('#cl-sidebar')).toContainText('林小满');
  expect(await second.evaluate(() => window.__cleanShellMarker)).toBe('clean-shell');

  await page.evaluate(session => {
    localStorage.removeItem('sy_session');
    sessionStorage.setItem('sy_session', JSON.stringify(session));
  }, oldSession);
  expect(await currentUser(page)).toBeNull();
  expect((await currentUser(second))?.id).toBe('u01');
  await second.close();
});

test('记住我会话跨页改密只轮换 localStorage 并保持公开壳层稳定', async ({ page, context }) => {
  await loginAndOpen(page, '/index.html', '2024150101', { remember: true });
  const oldSession = JSON.parse((await sessionState(page)).local);
  const second = await context.newPage();
  await openStorePage(second, '/index.html');
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u01');
  await recordAuthEvents(second);
  await second.evaluate(() => { window.__rememberShellMarker = 'remember-shell'; });

  const changed = await callStore(page, 'changePassword', 'Campus@2027', 'final456');
  expect(changed.ok).toBe(true);
  const rotated = JSON.parse((await sessionState(page)).local);
  expect(rotated.loginAt).toBeGreaterThan(oldSession.loginAt);
  expect((await sessionState(page)).temporary).toBeNull();
  await expect.poll(async () => {
    const raw = (await sessionState(second)).local;
    return raw ? JSON.parse(raw).loginAt : 0;
  }).toBe(rotated.loginAt);
  expect((await sessionState(second)).temporary).toBeNull();
  expect((await currentUser(second))?.id).toBe('u01');
  expect((await authEvents(second)).some(event => event.userId === null)).toBe(false);
  await expect(second).toHaveURL(/\/index\.html$/);
  expect(await second.evaluate(() => window.__rememberShellMarker)).toBe('remember-shell');
  await second.close();

  await page.evaluate(session => {
    sessionStorage.removeItem('sy_session');
    localStorage.setItem('sy_session', JSON.stringify(session));
  }, oldSession);
  expect(await currentUser(page)).toBeNull();
});

test('remember=true 切号后立即 logout 最终同步为游客', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  await makeMainInputDirty(page, '第一页草稿');
  const second = await context.newPage();
  await openSessionStorePage(second);
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u01');
  await recordAuthEvents(second);

  expect((await callStore(page, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  })).ok).toBe(true);
  expect((await callStore(page, 'logout')).ok).toBe(true);
  await expect.poll(() => second.evaluate(() => window.__browserChangeEvents.some(event => event.reason === 'logout'))).toBe(true);
  expect(await currentUser(second)).toBeNull();
  expect((await sessionState(second)).local).toBeNull();
  expect((await sessionState(second)).temporary).toBeNull();
  expect((await authEvents(second)).some(event =>
    event.userId === null && event.source === 'remote' && event.reason === 'logout'
  )).toBe(true);
  await second.close();
});

test('remember=true 改密后立即 logout 最终同步为游客', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  await makeMainInputDirty(page, '第一页草稿');
  const second = await context.newPage();
  await openSessionStorePage(second);
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u01');
  await recordAuthEvents(second);

  expect((await callStore(page, 'changePassword', 'Campus@2027', 'final456')).ok).toBe(true);
  expect((await callStore(page, 'logout')).ok).toBe(true);
  await expect.poll(() => second.evaluate(() => window.__browserChangeEvents.some(event => event.reason === 'logout'))).toBe(true);
  expect(await currentUser(second)).toBeNull();
  expect((await sessionState(second)).local).toBeNull();
  expect((await sessionState(second)).temporary).toBeNull();
  expect((await authEvents(second)).some(event =>
    event.userId === null && event.source === 'remote' && event.reason === 'logout'
  )).toBe(true);
  await second.close();
});

test('重置指定学号密码只吊销对应账号，真实另一页面会话保持有效', async ({ page, context }) => {
  const firstSession = { userId: 'u01', loginAt: Date.now(), remember: false };
  const secondSession = { userId: 'u02', loginAt: Date.now(), remember: false };
  await page.addInitScript(session => {
    localStorage.removeItem('sy_session');
    sessionStorage.setItem('sy_session', JSON.stringify(session));
  }, firstSession);
  await openStorePage(page, '/publish.html');
  await makeMainInputDirty(page, '密码重置源页面草稿');
  const second = await context.newPage();
  await second.addInitScript(session => {
    localStorage.removeItem('sy_session');
    sessionStorage.setItem('sy_session', JSON.stringify(session));
  }, secondSession);
  await openStorePage(second, '/index.html');
  await expect(second.locator('#cl-sidebar')).toContainText('陈屿');
  expect((await currentUser(page))?.id).toBe('u01');
  expect((await currentUser(second))?.id).toBe('u02');
  await recordAuthEvents(second);
  await expect(second.locator('#feed-list [data-post-id]').first()).toBeVisible();
  await expect(second.locator('#feed-list .cl-skel-card')).toHaveCount(0);
  await second.evaluate(() => { window.__resetShellMarker = 'reset-shell'; });
  const originalSecondRaw = (await sessionState(second)).temporary;

  const reset = await callStore(page, 'resetPasswordByStudentId', '2024150101', 'final456');
  expect(reset.ok).toBe(true);
  expect(await currentUser(page)).toBeNull();
  await expect.poll(() => second.evaluate(() => window.__browserChangeEvents.some(event =>
    event.reason === 'password-reset' || event.reason === 'storage'
  ))).toBe(true);
  expect((await currentUser(second))?.id).toBe('u02');
  expect((await sessionState(second)).temporary).toBe(originalSecondRaw);
  expect((await authEvents(second)).some(event => event.userId === null)).toBe(false);
  await expect(second).toHaveURL(/\/index\.html$/);
  expect(await second.evaluate(() => window.__resetShellMarker)).toBe('reset-shell');
  await second.close();
});

test('连续 remember=true 切号时，延迟认证任务不把共享会话写回旧账号', async ({ page, context }) => {
  await openSessionStorePage(page);
  const second = await context.newPage();
  await second.addInitScript(() => {
    const NativeBroadcastChannel = window.BroadcastChannel;
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    window.__loginBroadcastGate = { enabled: true, held: [], promise, release };
    window.BroadcastChannel = class extends NativeBroadcastChannel {
      set onmessage(handler) {
        super.onmessage = event => {
          const gate = window.__loginBroadcastGate;
          if (!gate.enabled) {
            handler(event);
            return;
          }
          gate.held.push(event.data);
          gate.promise.then(() => handler(event));
        };
      }
      get onmessage() { return super.onmessage; }
    };
  });
  await openSessionStorePage(second);

  expect((await callStore(page, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  })).ok).toBe(true);
  expect((await callStore(page, 'login', {
    studentId: '2024150103', password: 'Campus@2027', remember: true
  })).ok).toBe(true);
  await expect.poll(async () => {
    const raw = (await sessionState(page)).local;
    return raw ? JSON.parse(raw).userId : null;
  }).toBe('u03');
  await expect.poll(() => second.evaluate(() => window.__loginBroadcastGate.held
    .filter(message => message.type === 'auth-sync' && message.action === 'login')
    .map(message => message.session.userId))).toEqual(['u02', 'u03']);

  const third = await context.newPage();
  await third.addInitScript(() => {
    window.__sharedSessionWrites = [];
    window.__sessionStorageFlushSeen = false;
    window.addEventListener('storage', event => {
      if (event.key === 'sy_session') window.__sharedSessionWrites.push(event.newValue);
      if (event.key === 'sy_browser_test_flush') window.__sessionStorageFlushSeen = true;
    });
  });
  await openSessionStorePage(third);
  expect((await currentUser(third))?.id).toBe('u03');
  await recordAuthEvents(second);

  await second.evaluate(() => {
    window.__loginBroadcastGate.enabled = false;
    window.__loginBroadcastGate.release();
  });
  await expect.poll(() => second.evaluate(() => window.__browserChangeEvents.some(event =>
    event.source === 'remote' && event.reason === 'login'
  ))).toBe(true);
  await expect.poll(async () => (await currentUser(second))?.id).toBe('u03');
  await expect.poll(async () => {
    const raw = (await sessionState(second)).local;
    return raw ? JSON.parse(raw).userId : null;
  }).toBe('u03');

  await second.evaluate(() => localStorage.setItem('sy_browser_test_flush', String(Date.now())));
  await expect.poll(() => third.evaluate(() => window.__sessionStorageFlushSeen)).toBe(true);
  const sharedWrites = await third.evaluate(() => window.__sharedSessionWrites.slice());
  const writtenUserIds = sharedWrites.map(raw => raw ? JSON.parse(raw).userId : null);
  expect(writtenUserIds).not.toContain('u02');

  for (const openPage of [page, second, third]) {
    expect((await currentUser(openPage))?.id).toBe('u03');
  }
  await second.close();
  await third.close();
});

test('延迟远端 logout 不清除随后登录的共享 remember 会话', async ({ page, context }) => {
  await openSessionStorePage(page);
  expect((await callStore(page, 'login', {
    studentId: '2024150101', password: 'Campus@2027', remember: true
  })).ok).toBe(true);

  const second = await context.newPage();
  await second.addInitScript(() => {
    const NativeBroadcastChannel = window.BroadcastChannel;
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    window.__logoutBroadcastGate = { enabled: true, held: [], promise, release };
    window.BroadcastChannel = class extends NativeBroadcastChannel {
      set onmessage(handler) {
        super.onmessage = event => {
          const gate = window.__logoutBroadcastGate;
          if (!gate.enabled) {
            handler(event);
            return;
          }
          gate.held.push(event.data);
          gate.promise.then(() => handler(event));
        };
      }
      get onmessage() { return super.onmessage; }
    };
  });
  await openSessionStorePage(second);
  expect((await currentUser(second))?.id).toBe('u01');
  await recordAuthEvents(second);

  expect((await callStore(page, 'logout')).ok).toBe(true);
  expect((await callStore(page, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  })).ok).toBe(true);
  await expect.poll(async () => {
    const raw = (await sessionState(page)).local;
    return raw ? JSON.parse(raw).userId : null;
  }).toBe('u02');
  await expect.poll(() => second.evaluate(() => window.__logoutBroadcastGate.held
    .filter(message => message.type === 'auth-sync')
    .map(message => message.action))).toEqual(['logout', 'login']);

  await second.evaluate(() => {
    window.__logoutBroadcastGate.enabled = false;
    window.__logoutBroadcastGate.release();
  });
  await expect.poll(() => second.evaluate(() => window.__browserAuthEvents.some(event =>
    event.source === 'remote' && event.reason === 'login'
  ))).toBe(true);

  const sharedRaw = (await sessionState(second)).local;
  expect(sharedRaw).toBeTruthy();
  expect(JSON.parse(sharedRaw).userId).toBe('u02');
  expect((await currentUser(page))?.id).toBe('u02');
  expect((await currentUser(second))?.id).toBe('u02');
  expect((await authEvents(second)).some(event =>
    event.source === 'remote' && event.reason === 'logout' && event.userId === 'u02'
  )).toBe(true);
  await second.close();
});
