import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../', import.meta.url));

const STORAGE_HELPERS = String.raw`
class MemoryStorage {
  constructor() { this.map = new Map(); this.failDbWrites = false; this.failMarker = ''; this.failedOnce = false; }
  get length() { return this.map.size; }
  key(i) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k) { return this.map.has(String(k)) ? this.map.get(String(k)) : null; }
  setItem(k, v) {
    const key = String(k); const value = String(v);
    if (key === 'sy_db_v1' && this.failDbWrites) throw new Error('quota');
    if (key === 'sy_db_v1' && this.failMarker && value.includes(this.failMarker) && !this.failedOnce) {
      this.failedOnce = true; throw new Error('quota once');
    }
    this.map.set(key, value);
  }
  removeItem(k) { this.map.delete(String(k)); }
  clear() { this.map.clear(); }
}
`;

const REVOKED_SESSION_RACE_SETUP = String.raw`
const { store } = await import('./src/core/index.js');
const { core } = await import('./src/core/store-core.js');
const { createIndexedDbAdapter, STORAGE_KEYS } = await import('./src/core/storage.js');
await store.ready();
assert.equal((await store.login({ studentId: '2024150101', password: 'Campus@2027' })).ok, true);
const previousSession = core.readSession();
const adapter = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
const rotatedDb = await adapter.load();
const rotatedUser = rotatedDb.users.find(user => user.id === 'u01');
const nextLoginAt = previousSession.loginAt + 1000;
rotatedUser.sessionRevokedAt = nextLoginAt;
rotatedDb.meta.revision++;
await adapter.save(rotatedDb);

const rawDb = await new Promise((resolve, reject) => {
  const request = globalThis.indexedDB.open(STORAGE_KEYS.DB_NAME);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const objectStore = rawDb.transaction(STORAGE_KEYS.DB_STORE, 'readonly').objectStore(STORAGE_KEYS.DB_STORE);
const objectStorePrototype = Object.getPrototypeOf(objectStore);
rawDb.close();
const originalGet = objectStorePrototype.get;
let delayNextRead = false;
let notifyReadStarted;
let releaseRead;
globalThis.readStarted = new Promise(resolve => { notifyReadStarted = resolve; });
globalThis.readRelease = new Promise(resolve => { releaseRead = resolve; });
objectStorePrototype.get = function (...args) {
  const request = originalGet.apply(this, args);
  if (delayNextRead) {
    delayNextRead = false;
    let successHandler = null;
    Object.defineProperty(request, 'onsuccess', {
      configurable: true,
      get() { return successHandler; },
      set(handler) {
        successHandler = function (event) {
          notifyReadStarted();
          globalThis.readRelease.then(() => handler.call(request, event));
        };
      }
    });
  }
  return request;
};
globalThis.localStorage.setItem('sy_db_rev', String(rotatedDb.meta.revision));
const authEvents = [];
store.on('auth', event => authEvents.push(event));
`;

async function runNode(body) {
  const source = `
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
${STORAGE_HELPERS}
globalThis.window = globalThis;
globalThis.localStorage = new MemoryStorage();
globalThis.sessionStorage = new MemoryStorage();
globalThis.indexedDB = new IDBFactory();
${body}
`;
  try {
    const { stdout } = await execFileAsync(process.execPath, ['--input-type=module', '--eval', source], {
      cwd: ROOT, timeout: 12000, maxBuffer: 1024 * 1024
    });
    const lines = stdout.trim().split('\n');
    return JSON.parse(lines[lines.length - 1]);
  } catch (error) {
    throw new Error('隔离子进程失败：' + (error.stderr || '') + '\n' + (error.stdout || '') + '\n' + error.message);
  }
}

test('延迟的吊销会话读取不会复活登出或覆盖挂起期间完成的切号', async () => {
  await runNode(REVOKED_SESSION_RACE_SETUP + `
delayNextRead = true;
const pendingRead = store.listPosts({ size: 1 });
await globalThis.readStarted;
assert.equal(store.logout().ok, true);
releaseRead();
await pendingRead;
assert.equal(store.currentUser(), null);
assert.equal(globalThis.localStorage.getItem('sy_session'), null);
assert.equal(globalThis.sessionStorage.getItem('sy_session'), null);
assert.ok(authEvents.some(event => event.user === null && event.source === 'local' && event.reason === 'logout'));
console.log(JSON.stringify({ logoutNotRevived: true }));
`);

  await runNode(REVOKED_SESSION_RACE_SETUP + `
delayNextRead = true;
const pendingRead = store.listPosts({ size: 1 });
await globalThis.readStarted;
const switchedUser = store.getUser('u02');
const switchedSession = { userId: 'u02', loginAt: Date.now(), remember: false };
assert.equal(core.writeSession(switchedSession), true);
core.advanceSessionEpoch();
core.emit('auth', { user: switchedUser, source: 'local', reason: 'login' });
releaseRead();
await pendingRead;
assert.equal(store.currentUser()?.id, 'u02');
assert.deepEqual(core.readSession(), switchedSession);
assert.ok(authEvents.some(event => event.user?.id === 'u02' && event.source === 'local' && event.reason === 'login'));
console.log(JSON.stringify({ switchNotOverwritten: true }));
`);
});

test('远端 logout 可重复核对身份，最终清理双存储且不会复活会话', async () => {
  await runNode(`
const { store } = await import('./src/core/index.js');
await store.ready();
assert.equal((await store.login({ studentId: '2024150101', password: 'Campus@2027', remember: true })).ok, true);
const authEvents = [];
store.on('auth', event => authEvents.push(event));
const peer = new BroadcastChannel('sy_campus_life_sync');
peer.unref?.();
let logoutNotifications = 0;
let resolveSecondLogout;
const secondLogout = new Promise(resolve => { resolveSecondLogout = resolve; });
store.on('change', event => {
  if (event.reason !== 'logout') return;
  logoutNotifications++;
  if (logoutNotifications === 2) resolveSecondLogout();
});
const message = { type: 'auth-sync', tabId: 'tab_remote_logout', action: 'logout', session: null };
globalThis.localStorage.removeItem('sy_session');
peer.postMessage(message);
peer.postMessage(message);
await secondLogout;
assert.equal(store.currentUser(), null);
assert.equal(globalThis.localStorage.getItem('sy_session'), null);
assert.equal(globalThis.sessionStorage.getItem('sy_session'), null);
assert.ok(authEvents.some(event => event.user === null && event.source === 'remote' && event.reason === 'logout'));
peer.postMessage(message);
await new Promise(resolve => setTimeout(resolve, 20));
assert.equal(store.currentUser(), null);
assert.equal(globalThis.localStorage.getItem('sy_session'), null);
assert.equal(globalThis.sessionStorage.getItem('sy_session'), null);
peer.close();
console.log(JSON.stringify({ repeatableLogout: true }));
`);
});

test('慢初始化窗口内并发写保留旧库，同步 touchActive 显式拒绝未就绪调用', async () => {
  const result = await runNode(`
const { createSeed } = await import('./src/core/seed.js');
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
const seed = createSeed(Date.now());
const { hashPassword } = await import('./src/modules/auth/password.js');
const seedUser = seed.users.find(u => u.id === 'u01');
seedUser.passwordHash = await hashPassword(seedUser.salt, 'abc123');
const original = { users: seed.users, posts: seed.posts, follows: seed.follows, checkins: {}, meta: seed.meta };
const setup = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
await setup.save(original);
const originalOpen = globalThis.indexedDB.open.bind(globalThis.indexedDB);
globalThis.indexedDB.open = function (...args) {
  const req = originalOpen(...args);
  let successHandler = null;
  Object.defineProperty(req, 'onsuccess', {
    configurable: true,
    get() { return successHandler; },
    set(fn) {
      successHandler = fn;
      req.addEventListener('success', () => setTimeout(() => fn.call(req), 60));
    }
  });
  return req;
};
globalThis.sessionStorage.setItem('sy_session', JSON.stringify({ userId: 'u01', loginAt: Date.now(), remember: false }));
const { store } = await import('./src/core/index.js');
const readyPromise = store.ready();
assert.throws(() => store.touchActive(), /not ready yet/);
const createdPromise = store.createPost({ content: '初始化窗口写入', topics: ['初始化'] });
const loginPromise = store.login({ studentId: '2024150101', password: 'abc123', remember: false });
const [created, loggedIn] = await Promise.all([createdPromise, loginPromise]);
assert.equal(created.ok, true, created.error);
assert.equal(loggedIn.ok, true, loggedIn.error);
assert.equal(await readyPromise, undefined);
const persisted = await setup.load();
assert.equal(persisted.users.length, original.users.length);
assert.equal(persisted.posts.length, original.posts.length + 1);
assert.ok(persisted.posts.some(p => p.content === '初始化窗口写入'));
assert.ok(persisted.posts.some(p => p.id === original.posts[0].id));
console.log(JSON.stringify({ users: persisted.users.length, posts: persisted.posts.length }));
`);
  assert.deepEqual(result, { users: 8, posts: 19 });
});

test('未就绪同步读不吞会话，异步写与 resetDemo 自动等待初始化', async () => {
  const result = await runNode(`
const { store } = await import('./src/core/index.js');
const session = JSON.stringify({ userId: 'u_new_before_ready', loginAt: Date.now(), remember: true });
globalThis.localStorage.setItem('sy_session', session);
assert.throws(() => store.currentUser(), /not ready yet/);
assert.throws(() => store.getUser('u01'), /not ready yet/);
assert.equal(globalThis.localStorage.getItem('sy_session'), session);
const registered = await store.register({ studentId: '202499901', password: 'abc123', nickname: '自动等待同学' });
assert.equal(registered.ok, true, registered.error);
assert.equal(store.currentUser().id, registered.user.id);
const reset = await store.resetDemo();
assert.equal(reset.ok, true, reset.error);
assert.equal(await store.ready(), undefined);
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
assert.equal((await createIndexedDbAdapter({ indexedDB: globalThis.indexedDB }).load()).users.length, 8);
assert.equal(store.resetDb, undefined);
console.log(JSON.stringify({ registered: true, reset: true }));
`);
  assert.deepEqual(result, { registered: true, reset: true });
});

test('损坏 JSON 与非法结构均 Loud Failure、保护现场，resetDemo 可恢复且失败时不清偏好', async () => {
  await runNode(`
const raw = '{broken-json';
globalThis.localStorage.setItem('sy_db_v1', raw);
globalThis.localStorage.setItem('sy_draft_u01', '{"content":"keep"}');
globalThis.localStorage.setItem('sy_seen_at', '123');
globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: 'u01', loginAt: Date.now(), remember: true }));
const { store } = await import('./src/core/index.js');
const { initStore } = await import('./src/core/store-core.js');
let storageErrors = 0;
store.on('storage-error', () => storageErrors++);
await assert.rejects(initStore({ storageMode: 'localStorage' }), error => error.code === 'DB_CORRUPT');
assert.equal(globalThis.localStorage.getItem('sy_db_v1'), raw);
assert.ok(storageErrors >= 1);
globalThis.localStorage.failDbWrites = true;
const failedReset = await store.resetDemo();
assert.equal(failedReset.ok, false);
assert.equal(globalThis.localStorage.getItem('sy_db_v1'), raw);
assert.ok(globalThis.localStorage.getItem('sy_draft_u01'));
assert.equal(globalThis.localStorage.getItem('sy_seen_at'), '123');
assert.ok(globalThis.localStorage.getItem('sy_session'));
globalThis.localStorage.failDbWrites = false;
const recovered = await store.resetDemo();
assert.equal(recovered.ok, true, recovered.error);
assert.equal(await store.ready(), undefined);
const { createLocalDbAdapter } = await import('./src/core/storage.js');
assert.equal((await createLocalDbAdapter().load()).users.length, 8);
assert.equal(globalThis.localStorage.getItem('sy_draft_u01'), null);
assert.equal(globalThis.localStorage.getItem('sy_seen_at'), null);
assert.ok(globalThis.localStorage.getItem('sy_session'));
console.log(JSON.stringify({ recovered: true }));
`);

  for (const value of [{}, { users: [] }, { users: [{ id: 'u1' }], posts: {} }, { users: [{ id: 'u1' }], posts: [], follows: {} }, { users: [{ id: 'u1' }], posts: [], checkins: [] }]) {
    await runNode(`
const damaged = ${JSON.stringify(value)};
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
const adapter = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
await adapter.save(damaged);
const { store } = await import('./src/core/index.js');
let emitted = false;
store.on('storage-error', event => { if (event.error.code === 'DB_CORRUPT') emitted = true; });
await assert.rejects(store.ready(), error => error.code === 'DB_CORRUPT');
assert.deepEqual(await adapter.load(), damaged);
assert.equal(emitted, true);
assert.equal((await store.resetDemo()).ok, true);
assert.equal(await store.ready(), undefined);
assert.equal((await adapter.load()).users.length, 8);
console.log(JSON.stringify({ protected: true }));
`);
  }

  await runNode(`
const legacyRaw = '{legacy-broken';
globalThis.localStorage.setItem('sy_db_v1', legacyRaw);
const { store } = await import('./src/core/index.js');
await assert.rejects(store.ready(), error => error.code === 'DB_CORRUPT');
assert.equal(globalThis.localStorage.getItem('sy_db_v1'), legacyRaw);
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
const adapter = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
assert.equal(await adapter.load(), null);
assert.equal((await store.resetDemo()).ok, true);
assert.equal(await store.ready(), undefined);
assert.equal((await adapter.load()).users.length, 8);
assert.equal(globalThis.localStorage.getItem('sy_db_v1'), legacyRaw);
console.log(JSON.stringify({ legacyProtected: true }));
`);
});

test('同页并发写入中一次配额失败只丢弃对应事务', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
assert.equal(await initStore({ storageMode: 'localStorage' }), undefined);
await store.resetPasswordByStudentId('2024150101', 'abc123');
const login = await store.login({ studentId: '2024150101', password: 'abc123' });
assert.equal(login.ok, true, login.error);
globalThis.localStorage.failMarker = 'quota-once';
const writes = [
  store.addComment('p01', 'before'),
  store.addComment('p01', 'quota-once'),
  store.addComment('p01', 'after'),
  store.createPost({ content: 'concurrent-post' })
];
const results = await Promise.all(writes);
assert.equal(results[0].ok, true);
assert.equal(results[1].ok, false);
assert.equal(results[2].ok, true);
assert.equal(results[3].ok, true);
const { createLocalDbAdapter } = await import('./src/core/storage.js');
const db = await createLocalDbAdapter().load();
const post = db.posts.find(p => p.id === 'p01');
assert.ok(post.comments.some(c => c.content === 'before'));
assert.ok(post.comments.some(c => c.content === 'after'));
assert.ok(!post.comments.some(c => c.content === 'quota-once'));
assert.ok(db.posts.some(p => p.content === 'concurrent-post'));
console.log(JSON.stringify({ comments: post.comments.length, revision: db.meta.revision }));
`);
  assert.ok(result.comments >= 2);
  assert.ok(result.revision >= 5);
});

test('无通知远端写入触发 CAS 重试，touch 增量不覆盖远端，落后 expectedRevision 原子拒绝', async () => {
  const result = await runNode(`
const { store } = await import('./src/core/index.js');
await store.ready();
await store.resetPasswordByStudentId('2024150101', 'abc123');
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
const remote = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
let external = await remote.load();
external.posts.unshift({ id: 'p_remote_cas', authorId: 'u02', content: 'remote-cas', images: [], coverIndex: 0, topics: [], visibility: 'public', createdAt: Date.now(), updatedAt: Date.now(), likes: [], favorites: [], reposts: [], comments: [], status: 'normal' });
external.meta.revision++;
await remote.save(external);
const local = await store.createPost({ content: 'local-cas' });
assert.equal(local.ok, true, local.error);
let persisted = await remote.load();
assert.ok(persisted.posts.some(p => p.id === 'p_remote_cas'));
assert.ok(persisted.posts.some(p => p.id === local.post.id));
const beforeTouchRevision = persisted.meta.revision;
external = persisted;
external.posts.unshift({ id: 'p_remote_touch', authorId: 'u02', content: 'remote-touch', images: [], coverIndex: 0, topics: [], visibility: 'public', createdAt: Date.now(), updatedAt: Date.now(), likes: [], favorites: [], reposts: [], comments: [], status: 'normal' });
external.meta.revision++;
await remote.save(external);
assert.equal(store.touchVisit(), true);
assert.equal(store.touchActive(), true);
let deadline = Date.now() + 2000;
while ((await remote.load()).meta.revision < external.meta.revision + 2 && Date.now() < deadline) {
  await new Promise(resolve => setTimeout(resolve, 10));
}
persisted = await remote.load();
assert.ok(persisted.meta.revision >= beforeTouchRevision + 3);
assert.ok(persisted.posts.some(p => p.id === 'p_remote_touch'));
assert.ok(persisted.posts.some(p => p.id === 'p_remote_cas'));
assert.ok(persisted.posts.some(p => p.id === local.post.id));
await assert.rejects(remote.save({ hello: 'stale' }, { expectedRevision: 0 }), error => error.code === 'REV_CONFLICT');
assert.equal((await remote.load()).posts.some(p => p.id === 'p_remote_touch'), true);
console.log(JSON.stringify({ revision: persisted.meta.revision, posts: persisted.posts.length }));
`);
  assert.ok(result.revision >= 5);
});

test('延迟密码摘要时 logout 击败在途 login', async () => {
  await runNode(`
const { store } = await import('./src/core/index.js');
await store.ready();
await store.resetPasswordByStudentId('2024150101', 'abc123');
const digest = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle);
globalThis.crypto.subtle.digest = async function (...args) {
  await new Promise(resolve => setTimeout(resolve, 50));
  return digest(...args);
};
const pendingLogin = store.login({ studentId: '2024150101', password: 'abc123', remember: true });
assert.equal(store.logout().ok, true);
await pendingLogin;
assert.equal(store.currentUser(), null);
assert.equal(globalThis.localStorage.getItem('sy_session'), null);
assert.equal(globalThis.sessionStorage.getItem('sy_session'), null);
console.log(JSON.stringify({ logoutWins: true }));
`);
});

test('记住我精确 7 天边界、双存储隔离与 remember 错位清理', async () => {
  await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
const day = 24 * 3600 * 1000;
const validTemp = JSON.stringify({ userId: 'u02', loginAt: Date.now(), remember: false });
globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: 'u01', loginAt: Date.now() - 7 * day + 1000, remember: true }));
assert.equal(store.currentUser().id, 'u01');
globalThis.sessionStorage.setItem('sy_session', validTemp);
globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: 'u01', loginAt: Date.now() - 7 * day, remember: true }));
assert.equal(store.currentUser().id, 'u02');
assert.equal(globalThis.localStorage.getItem('sy_session'), null);
assert.equal(globalThis.sessionStorage.getItem('sy_session'), validTemp);
globalThis.localStorage.setItem('sy_session', '{bad');
assert.equal(store.currentUser().id, 'u02');
assert.equal(globalThis.sessionStorage.getItem('sy_session'), validTemp);
globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: 'u01', loginAt: Date.now(), remember: false }));
assert.equal(store.currentUser().id, 'u02');
assert.equal(globalThis.localStorage.getItem('sy_session'), null);
globalThis.sessionStorage.setItem('sy_session', JSON.stringify({ userId: 'u02', loginAt: Date.now(), remember: true }));
globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: 'u01', loginAt: Date.now(), remember: true }));
assert.equal(store.currentUser().id, 'u01');
assert.equal(globalThis.sessionStorage.getItem('sy_session'), null);
console.log(JSON.stringify({ isolated: true }));
`);
});

test('封禁、sessionRevokedAt、显式 viewerId 与默认签到均按游客降级', async () => {
  await runNode(`
let fixedNow = Date.now();
Date.now = () => fixedNow;
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150102', 'abc123');
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
const oldSession = JSON.parse(globalThis.sessionStorage.getItem('sy_session'));
oldSession.loginAt -= 1000;
store.logout();
globalThis.sessionStorage.removeItem('sy_session');
globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: 'u_admin', loginAt: Date.now(), remember: true }));
const banned = await store.banUser('u02', '测试临时封禁', 1);
assert.equal(banned.ok, true, banned.error);
assert.equal('sessionRevokedAt' in banned.user, false);
assert.equal('sessionRevokedAt' in store.getUser('u02'), false);
globalThis.localStorage.removeItem('sy_session');
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(oldSession));
assert.equal(store.currentUser(), null);
assert.equal((await store.getCheckin()).total, 0);
const privatePost = await store.getPost('p17', 'u02');
assert.equal(privatePost.ok, false);
assert.equal(privatePost.forbidden, true);
const privateList = await store.listPosts({ scope: 'user', userId: 'u02', viewerId: 'u02', size: 50 });
assert.equal(privateList.items.some(p => p.id === 'p17'), false);
fixedNow += 24 * 3600 * 1000 + 1;
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(oldSession));
assert.equal(store.currentUser(), null, '过期封禁不能复活封禁前旧会话');
const freshLogin = await store.login({ studentId: '2024150102', password: 'abc123' });
assert.equal(freshLogin.ok, true, freshLogin.error);
assert.equal(store.currentUser().id, 'u02');
const newSession = JSON.parse(globalThis.sessionStorage.getItem('sy_session'));
store.logout();
globalThis.sessionStorage.removeItem('sy_session');
globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: 'u_admin', loginAt: Date.now(), remember: true }));
const permanent = await store.banUser('u02', '永久封禁');
assert.equal(permanent.ok, true);
globalThis.localStorage.removeItem('sy_session');
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(newSession));
assert.equal(store.currentUser(), null);
console.log(JSON.stringify({ revoked: true }));
`);
});

test('话题、标签、Emoji 与图片路径在所有公开写入口统一归一化', async () => {
  const result = await runNode(`
const { createSeed } = await import('./src/core/seed.js');
const seed = createSeed(Date.now());
seed.posts[0].images[0].src = '/assets/seed/s01.jpg';
globalThis.localStorage.setItem('sy_db_v1', JSON.stringify({ users: seed.users, posts: seed.posts, follows: seed.follows, checkins: {}, meta: seed.meta }));
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.getPost('p01')).post.images[0].src, 'assets/seed/s01.jpg');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const first = await store.createPost({ content: 'first', topics: ['#校园晚霞#', null, {}], images: [{ src: '/assets/seed/s01.jpg' }] });
assert.equal(first.ok, true, first.error);
assert.deepEqual(first.post.topics, ['校园晚霞']);
assert.equal(first.post.images[0].src, 'assets/seed/s01.jpg');
const second = await store.createPost({ content: 'second', topics: '＃深大＃ #Citywalk# #CITYWALK#', images: [{ src: './assets/seed/s02.jpg' }] });
assert.deepEqual(second.post.topics, ['深大', 'Citywalk']);
const third = await store.createPost({ content: 'third', topics: ['C#', '#C##', '校园晚霞#', true, 42] });
assert.deepEqual(third.post.topics, ['C#', '校园晚霞', '42']);

// 幂等无操作与事件载荷契约：重复 follow / unfollow / checkin 不增加 revision、不乱发 change
let changeEvents = [];
const offChange = store.on('change', payload => changeEvents.push(payload));
const createdCheck = await store.createPost({ content: 'meta-event' });
assert.equal(createdCheck.ok, true);
assert.equal(changeEvents.length, 1);
assert.equal(changeEvents[0].source, 'local');
assert.ok(changeEvents[0].revision >= 1);
const revBeforeNoop = changeEvents[0].revision;
await store.follow('u02'); // u01 已在种子数据中关注 u02，属幂等无操作
await store.checkin();
const revAfterFirstCheckin = Number(globalThis.localStorage.getItem('sy_db_rev'));
await store.checkin(); // 当日重复签到不落库
assert.equal(Number(globalThis.localStorage.getItem('sy_db_rev')), revAfterFirstCheckin);
await store.unfollow('u_not_followed');
assert.equal(Number(globalThis.localStorage.getItem('sy_db_rev')), revAfterFirstCheckin);
assert.ok(revAfterFirstCheckin >= revBeforeNoop);
offChange();
const emoji = await store.createPost({ content: 'emoji', topics: ['😀'.repeat(15)] });
assert.equal(Array.from(emoji.post.topics[0]).length, 12);
await store.createPost({ content: 'fourth', topics: ['citywalk'] });
const filtered = await store.listPosts({ topic: '#校园晚霞#', size: 50 });
assert.ok(filtered.items.some(p => p.id === first.post.id));
const searched = await store.search('CITYWALK');
const cityTopic = searched.topics.find(t => t.topic.toLowerCase() === 'citywalk');
const hot = await store.getHotTopics(50);
const hotCityTopic = hot.items.find(t => t.topic.toLowerCase() === 'citywalk');
assert.equal(cityTopic.topic, hotCityTopic.topic);
assert.ok(cityTopic.count >= 2);
assert.equal(hot.items.filter(t => t.topic.toLowerCase() === 'citywalk').length, 1);
const profile = await store.updateProfile({ avatar: '/assets/avatars/a01.jpg', tags: ['#Citywalk# #CITYWALK#', 'C#', null, {}] });
assert.equal(profile.ok, true, profile.error);
assert.equal(profile.user.avatar, 'assets/avatars/a01.jpg');
assert.deepEqual(profile.user.tags, ['Citywalk', 'C#']);
const comment = await store.addComment('p01', 'image', './assets/seed/s03.jpg');
assert.equal(comment.ok, true);
assert.equal(comment.comment.image, 'assets/seed/s03.jpg');
for (const bad of ['assets/../../evil.jpg', 'assets\\\\evil.jpg', 'ASSETS/evil.jpg', 'assets/']) {
  const rejected = await store.createPost({ content: 'bad image', images: [bad] });
  assert.equal(rejected.ok, false, bad);
}
assert.equal((await store.updateProfile({ avatar: '/assets/../../etc/passwd' })).ok, false);
assert.equal((await store.addComment('p01', 'bad', 'assets\\\\evil.jpg')).ok, false);
console.log(JSON.stringify({ normalized: true }));
`);
  assert.equal(result.normalized, true);
});

test('MemoryStorage 下 resetDemo 清理全部游标草稿，seen 抗污染且保留 0', async () => {
  await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
const seen = await import('./src/modules/feed/seen.js');
await initStore({ storageMode: 'localStorage' });
globalThis.localStorage.setItem('sy_seen_at', 'Infinity');
assert.equal(seen.getSeenAt(), 0);
seen.setSeenAt(0);
assert.equal(globalThis.localStorage.getItem('sy_seen_at'), '0');
assert.equal(seen.getSeenAt(), 0);
seen.setSeenAt(1234);
store.saveDraft('u01', { content: 'one' });
store.saveDraft('u02', { content: 'two' });
globalThis.localStorage.setItem('unrelated', 'keep');
globalThis.localStorage.setItem('sy_db_rev', '1000');
assert.equal((await store.resetDemo()).ok, true);
const { createLocalDbAdapter } = await import('./src/core/storage.js');
assert.ok((await createLocalDbAdapter().load()).meta.revision > 1000);
assert.equal(globalThis.localStorage.getItem('sy_seen_at'), null);
assert.equal(globalThis.localStorage.getItem('sy_draft_u01'), null);
assert.equal(globalThis.localStorage.getItem('sy_draft_u02'), null);
assert.equal(globalThis.localStorage.getItem('unrelated'), 'keep');
assert.equal(store.resetDb, undefined);
console.log(JSON.stringify({ clean: true }));
`);
});

test('终审回归：touchVisit 常规路径精确 +1、迟到 session-sync 不复活登出态、跨页新注册窗口内 currentUser 不吞会话、无锁并发冷启动 CAS 保护旧库迁移', async () => {
  await runNode(`
const { store } = await import('./src/core/index.js');
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
await store.ready();
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const before = store.currentUser().visitCount;
assert.equal(store.touchActive(), true);
assert.equal(store.touchVisit(), true);
assert.equal(store.currentUser().visitCount, before + 1);
await store.createPost({ content: 'flush-queue' });
assert.equal(store.currentUser().visitCount, before + 1);
const persisted = await createIndexedDbAdapter({ indexedDB: globalThis.indexedDB }).load();
assert.equal(persisted.users.find(u => u.id === 'u01').visitCount, before + 1);
console.log(JSON.stringify({ exactVisit: true }));
`);

  await runNode(`
const peer = new BroadcastChannel('sy_campus_life_sync');
peer.unref?.();
let targetTabId = null;
peer.onmessage = event => {
  const msg = event.data;
  if (msg && msg.type === 'session-hello') {
    targetTabId = msg.tabId;
    setTimeout(() => {
      peer.postMessage({
        type: 'session-sync',
        targetTabId,
        tabId: 'tab_peer_1',
        session: { userId: 'u01', loginAt: Date.now(), remember: false }
      });
    }, 5);
  }
};
const { store } = await import('./src/core/index.js');
const p1 = store.ready();
const p2 = store.ready();
assert.equal(await p2, undefined);
assert.equal(store.currentUser()?.id, 'u01', '并发 ready 必须等握手完成后才解析');
assert.equal(await p1, undefined);
store.logout();
assert.equal(store.currentUser(), null);
peer.postMessage({
  type: 'session-sync',
  targetTabId,
  tabId: 'tab_peer_2',
  session: { userId: 'u01', loginAt: Date.now(), remember: false }
});
await new Promise(resolve => setTimeout(resolve, 20));
assert.equal(store.currentUser(), null, '迟到的 session-sync 不得复活已登出会话');
peer.close();
console.log(JSON.stringify({ handshakeSafe: true }));
`);

  await runNode(`
const { store } = await import('./src/core/index.js');
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
await store.ready();
const peer = new BroadcastChannel('sy_campus_life_sync');
peer.unref?.();
const adapter = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
const remoteDb = await adapter.load();
const nowTs = Date.now();
remoteDb.users.push({
  id: 'u_remote_new', studentId: '202488888', passwordHash: 'x', salt: 'y',
  nickname: '跨页新同学', avatar: '', bio: '', tags: [], role: 'student',
  createdAt: nowTs, lastActiveAt: nowTs, visitCount: 1, banned: null, loginFail: { count: 0, lockedUntil: 0 }
});
remoteDb.meta.revision = (remoteDb.meta.revision || 1) + 1;
await adapter.save(remoteDb);
globalThis.localStorage.setItem('sy_db_rev', String(remoteDb.meta.revision));
const authEvents = [];
store.on('auth', ev => authEvents.push(ev));
peer.postMessage({
  type: 'auth-sync',
  tabId: 'tab_remote_reg',
  action: 'register',
  session: { userId: 'u_remote_new', loginAt: nowTs, remember: false }
});
const mid = store.currentUser();
assert.equal(mid, null);
let deadline = Date.now() + 1500;
while (!store.currentUser() && Date.now() < deadline) {
  await new Promise(resolve => setTimeout(resolve, 10));
}
assert.equal(store.currentUser()?.id, 'u_remote_new');
assert.ok(authEvents.some(event => event.user?.id === 'u_remote_new'));
peer.close();
console.log(JSON.stringify({ remoteRegisterSynced: true }));
`);

  await runNode(`
const { createSeed } = await import('./src/core/seed.js');
const { createIndexedDbAdapter } = await import('./src/core/storage.js');
const legacy = createSeed(Date.now());
legacy.users.push({
  id: 'u_legacy_keep', studentId: '202477777', passwordHash: 'x', salt: 'y',
  nickname: '迁移保留用户', avatar: '', bio: '', tags: [], role: 'student',
  createdAt: Date.now(), lastActiveAt: Date.now(), visitCount: 1, banned: null, loginFail: { count: 0, lockedUntil: 0 }
});
globalThis.localStorage.setItem('sy_db_v1', JSON.stringify(legacy));
const { store } = await import('./src/core/index.js');
await store.ready();
const adapter = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
const migrated = await adapter.load();
assert.ok(migrated.meta.revision >= 1);
assert.ok(migrated.users.some(u => u.id === 'u_legacy_keep'));
await assert.rejects(adapter.save(createSeed(Date.now()), { expectedRevision: 0 }), err => err.code === 'REV_CONFLICT');
const afterConflict = await adapter.load();
assert.ok(afterConflict.users.some(u => u.id === 'u_legacy_keep'));
console.log(JSON.stringify({ coldStartCasSafe: true }));
`);
});
