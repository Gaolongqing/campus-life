/* ============================================================
   荔园圈 · 数据层 · 公共核心（src/core/store-core.js）
   负责人：高龙青（A）｜ 公共层，仅 A 维护，其他成员只读调用
   职责：统一写事务、存储适配、跨标签页同步、会话、基础模型与公共工具。
   ============================================================ */

import { createSeed } from './seed.js';
import {
  createStorageAdapter,
  localGet, localSet, localRemove, localKeys,
  sessionGet, sessionSet, sessionRemove
} from './storage.js';

const root = typeof window !== 'undefined' ? window : globalThis;

/* ---------------- 常量与状态 ---------------- */
const KEYS = {
  DB: 'sy_db_v1',
  SESSION: 'sy_session',
  THEME: 'sy_theme_preference',
  DRAFT_PREFIX: 'sy_draft_',
  SEEN: 'sy_seen_at',
  REVISION: 'sy_db_rev'
};
const VALID_VISIBILITY = ['public', 'friends', 'private'];
const MAX_CONTENT = 1000;
const MAX_IMAGES = 9;
const MAX_TOPICS = 5;
const MAX_TAGS = 5;
const MAX_COMMENT = 300;
const MAX_LOGIN_FAIL = 5;
const LOCK_MS = 5 * 60 * 1000;
const IMAGE_SRC_RE = /^(data:image\/(png|jpe?g|webp|gif);base64,|https?:\/\/|\/?assets\/)/;
const DAY_MS = 24 * 3600 * 1000;
const SESSION_TTL = 7 * DAY_MS;
const CHANNEL_NAME = 'sy_campus_life_sync';
const LOCK_NAME = 'campus-life:sy_db_v1';

const listeners = {};
let _db = null;
let _storage = null;
let _initPromise = null;
let _initError = null;
let _isReady = false;
let _committedRevision = 0;
let _remoteDirty = false;
let _writeQueue = Promise.resolve();
let _sessionEpoch = 0;
let _channel = null;
let _syncInstalled = false;
let _helloResolve = null;
let _helloTimer = null;
let _helloActive = false;
let _helloSent = false;
let _helloEpoch = 0;
let _pendingVisits = Object.create(null);
let _pendingActive = Object.create(null);
const _remoteRevisions = Object.create(null);

/* ---------------- 小工具 ---------------- */
function now() { return Date.now(); }
function clone(v) {
  if (typeof structuredClone === 'function') return structuredClone(v);
  return JSON.parse(JSON.stringify(v));
}
function genId(prefix) { return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
const TAB_ID = genId('tab');
function ok(data) { return Object.assign({ ok: true }, data || {}); }
function fail(error, extra) { return Object.assign({ ok: false, error: error }, extra || {}); }
function isPlainObject(value) {
  if (!value || Object.prototype.toString.call(value) !== '[object Object]') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function corruptError(cause) {
  const error = new Error('本地数据库已损坏，请重置演示数据或联系管理员');
  error.code = 'DB_CORRUPT';
  if (cause) error.cause = cause;
  return error;
}

function emit(evt, payload) {
  const arr = listeners[evt];
  if (!arr) return;
  arr.slice().forEach(function (fn) {
    try { fn(payload); } catch (e) { console.error('[SY.store] listener error:', e); }
  });
}
function on(evt, fn) {
  if (typeof fn !== 'function') return function () {};
  (listeners[evt] = listeners[evt] || []).push(fn);
  return function () { off(evt, fn); };
}
function off(evt, fn) {
  const arr = listeners[evt];
  if (!arr) return;
  const i = arr.indexOf(fn);
  if (i > -1) arr.splice(i, 1);
}
function onPublic(evt, fn) { return on(evt, fn); }
function offPublic(evt, fn) { off(evt, fn); }

/* ---------------- SHA-256（优先 WebCrypto，降级纯 JS） ---------------- */
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];
function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
function utf8Bytes(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(++i);
      const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return out;
}
function sha256HexSync(msg) {
  const bytes = utf8Bytes(String(msg));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  bytes.push((bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array(64);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] = ((bytes[i + t * 4] << 24) | (bytes[i + t * 4 + 1] << 16) | (bytes[i + t * 4 + 2] << 8) | bytes[i + t * 4 + 3]) | 0;
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
}
function sha256Hex(str) {
  try {
    if (root.crypto && root.crypto.subtle && typeof root.crypto.subtle.digest === 'function' && typeof TextEncoder !== 'undefined') {
      return root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str))).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('00' + b.toString(16)).slice(-2); }).join('');
      }).catch(function () { return sha256HexSync(str); });
    }
  } catch { /* ignore */ }
  return Promise.resolve(sha256HexSync(str));
}
function hashPassword(salt, password) { return sha256Hex(String(salt) + ':' + String(password)); }
function genSalt() {
  const bytes = new Uint8Array(16);
  if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}

/* ---------------- 数据模型与图片归一化 ---------------- */
function normalizeImageSrc(src) {
  if (typeof src !== 'string' || !src) throw new Error('图片地址不合法');
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(src) || /^https?:\/\//i.test(src)) return src;
  if (/[\\\s]/.test(src) || src.split('/').indexOf('..') > -1) throw new Error('图片地址不合法');
  let path = src;
  if (path.indexOf('./assets/') === 0) path = path.slice(2);
  else if (path.indexOf('/assets/') === 0) path = path.slice(1);
  if (path.indexOf('assets/') !== 0 || path.length <= 'assets/'.length) throw new Error('图片地址不合法');
  const parts = path.split('/');
  if (parts.some(function (part) { return !part || part === '.' || part === '..'; })) throw new Error('图片地址不合法');
  return path;
}
function normalizeLegacyImage(src) {
  if (typeof src !== 'string') return src;
  try { return normalizeImageSrc(src); } catch { return src; }
}
function normalizeDb(db) {
  db.users = db.users || [];
  db.posts = db.posts || [];
  db.follows = db.follows || [];
  db.checkins = db.checkins || {};
  db.users.forEach(function (u) {
    u.tags = Array.isArray(u.tags) ? u.tags : [];
    u.avatar = u.avatar ? normalizeLegacyImage(u.avatar) : '';
    u.visitCount = u.visitCount || 0;
    u.loginFail = u.loginFail || { count: 0, lockedUntil: 0 };
    if (u.banned === undefined) u.banned = null;
    if (!u.createdAt) u.createdAt = now();
    if (!u.lastActiveAt) u.lastActiveAt = u.createdAt;
  });
  db.posts.forEach(function (p) {
    p.images = (Array.isArray(p.images) ? p.images : []).map(function (image) {
      if (typeof image === 'string') return { src: normalizeLegacyImage(image), kind: 'link' };
      if (image && image.src) image.src = normalizeLegacyImage(image.src);
      return image;
    });
    p.topics = Array.isArray(p.topics) ? p.topics : [];
    p.likes = Array.isArray(p.likes) ? p.likes : [];
    p.favorites = Array.isArray(p.favorites) ? p.favorites : [];
    p.reposts = Array.isArray(p.reposts) ? p.reposts : [];
    p.comments = (Array.isArray(p.comments) ? p.comments : []).map(function (comment) {
      if (comment && comment.image) comment.image = normalizeLegacyImage(comment.image);
      return comment;
    });
    p.coverIndex = p.coverIndex || 0;
    p.updatedAt = p.updatedAt || p.createdAt;
    p.status = p.status || 'normal';
    p.visibility = p.visibility || 'public';
  });
  db.meta = db.meta || { version: 1, seededAt: now() };
  if (!Number.isFinite(db.meta.revision) || db.meta.revision < 0) db.meta.revision = 0;
  return db;
}
function validateDbShape(data) {
  if (data === null || data === undefined) return;
  if (!isPlainObject(data) || !Array.isArray(data.users) || data.users.length === 0 || !Array.isArray(data.posts)) {
    throw corruptError();
  }
  const collectionsValid = data.users.concat(data.posts).every(function (item) {
    return isPlainObject(item) && typeof item.id === 'string' && item.id.length > 0;
  });
  if (!collectionsValid) throw corruptError();
  if (data.follows !== undefined && !Array.isArray(data.follows)) throw corruptError();
  if (data.checkins !== undefined && !isPlainObject(data.checkins)) throw corruptError();
  if (data.meta !== undefined && !isPlainObject(data.meta)) throw corruptError();
}
function buildSeedDb() {
  const seed = createSeed(now());
  return normalizeDb({ users: seed.users, posts: seed.posts, follows: seed.follows, checkins: {}, meta: seed.meta });
}

/* ---------------- 串行队列、跨页锁与通知 ---------------- */
function enqueue(fn) {
  const result = _writeQueue.then(fn, fn);
  _writeQueue = result.catch(function () {});
  return result;
}
function withLock(fn) {
  const locks = root.navigator && root.navigator.locks;
  if (locks && typeof locks.request === 'function') return locks.request(LOCK_NAME, fn);
  return fn();
}
function postSync(message) {
  if (!_channel) return;
  try { _channel.postMessage(message); } catch { /* 通道关闭不影响本地数据 */ }
}
function stampRevision(revision) {
  const existing = Number(localGet(KEYS.REVISION));
  if (!Number.isFinite(existing) || revision > existing) localSet(KEYS.REVISION, String(revision));
}
function remoteIdentity() {
  if (!_isReady || !_db) return null;
  const session = readSession();
  const user = session ? findUserIn(_db, session.userId) : null;
  return user && !isUserBanned(user, now()) && !(user.sessionRevokedAt && session.loginAt < user.sessionRevokedAt) ? user.id : null;
}
async function refreshFromStorage(reason, emitEvents) {
  if (!_storage) return;
  const before = remoteIdentity();
  const data = await _storage.load();
  if (data === null) throw corruptError();
  validateDbShape(data);
  const next = normalizeDb(data);
  const revision = next.meta.revision || 0;
  if (revision >= _committedRevision) {
    _db = next;
    _committedRevision = revision;
    _isReady = true;
  }
  _remoteDirty = false;
  if (emitEvents) {
    const afterUser = currentUserRaw();
    const after = afterUser ? afterUser.id : null;
    if (before !== after) emit('auth', { user: publicUser(afterUser), source: 'remote', reason: reason || 'sync' });
    emit('change', { source: 'remote', revision: _committedRevision, reason: reason || 'sync' });
  }
}
function scheduleRemoteRefresh(message) {
  const revision = Number(message.revision);
  if (!message.tabId || message.tabId === TAB_ID || !Number.isFinite(revision)) return;
  if ((_remoteRevisions[message.tabId] || 0) >= revision) return;
  _remoteRevisions[message.tabId] = revision;
  _remoteDirty = true;
  enqueue(async function () {
    await ready();
    if (_remoteDirty || revision > _committedRevision) await refreshFromStorage(message.reason || 'remote', true);
  }).catch(function (error) {
    if (error && error.code === 'DB_CORRUPT') emit('storage-error', { error: error, operation: 'sync', source: 'remote' });
  });
}
function validSyncSession(session) {
  return session && typeof session.userId === 'string' && session.userId &&
    typeof session.loginAt === 'number' && Number.isFinite(session.loginAt) && session.loginAt > 0 &&
    (session.remember === true || session.remember === false);
}
function scheduleRemoteAuth(message) {
  if (message.tabId === TAB_ID) return;
  const action = message.action;
  if (action === 'logout') {
    const hadSession = !!readSession();
    clearSessionStorage();
    _sessionEpoch++;
    if (hadSession) emit('auth', { user: null, source: 'remote', reason: 'logout' });
    emit('change', { source: 'remote', revision: _committedRevision, reason: 'logout' });
    return;
  }
  if (!validSyncSession(message.session)) return;
  const targetEpoch = _sessionEpoch;
  _remoteDirty = true;
  enqueue(async function () {
    await ready();
    const before = remoteIdentity();
    checkRevisionStamp();
    if (_remoteDirty) await refreshFromStorage('auth-sync', false);
    if (_sessionEpoch !== targetEpoch) return;
    writeSession(message.session);
    const user = currentUserRaw();
    const after = user ? user.id : null;
    if (before !== after) emit('auth', { user: publicUser(user), source: 'remote', reason: action || 'login' });
    emit('change', { source: 'remote', revision: _committedRevision, reason: action || 'login' });
  }).catch(function () { /* 本地会话仍保留，下一次 focus/read 会重试同步 */ });
}
function handleSyncMessage(message) {
  if (!message || typeof message !== 'object') return;
  if (message.type === 'db-sync') { scheduleRemoteRefresh(message); return; }
  if (message.type === 'auth-sync') { scheduleRemoteAuth(message); return; }
  if (message.type === 'session-hello' && message.tabId && message.tabId !== TAB_ID) {
    Promise.resolve(ready()).then(function () {
      const session = readSession();
      if (!session || session.remember !== false || !currentUserRaw()) return;
      postSync({ type: 'session-sync', targetTabId: message.tabId, tabId: TAB_ID, session: session });
    }).catch(function () {});
    return;
  }
  if (message.type === 'session-sync' && message.targetTabId === TAB_ID) {
    if (!_helloSent || _sessionEpoch !== _helloEpoch || readSession()) return;
    if (validSyncSession(message.session) && message.session.remember === false) {
      if (_helloActive) {
        writeSession(message.session);
        if (_helloResolve) _helloResolve(message.session);
      } else {
        scheduleRemoteAuth({ tabId: message.tabId, action: 'session-sync', session: message.session });
      }
    }
  }
}
function checkRevisionStamp() {
  const revision = Number(localGet(KEYS.REVISION));
  if (Number.isFinite(revision) && revision > _committedRevision) _remoteDirty = true;
}
function ensureSync() {
  if (_syncInstalled) return;
  _syncInstalled = true;
  const Channel = root.BroadcastChannel || (typeof BroadcastChannel !== 'undefined' ? BroadcastChannel : null);
  if (Channel) {
    try {
      _channel = new Channel(CHANNEL_NAME);
      if (typeof _channel.unref === 'function') _channel.unref();
      _channel.onmessage = function (event) {
        try { handleSyncMessage(event.data); } catch (e) { console.error('[SY.store] sync error:', e); }
      };
    } catch { _channel = null; }
  }
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('storage', function (event) {
      if (event.key === KEYS.REVISION) {
        checkRevisionStamp();
        if (_remoteDirty) scheduleRemoteRefresh({ tabId: genId('storage'), revision: Number(event.newValue) || _committedRevision + 1, reason: 'storage' });
      }
    });
    root.addEventListener('focus', function () {
      checkRevisionStamp();
      if (_remoteDirty) scheduleRemoteRefresh({ tabId: genId('focus'), revision: Number(localGet(KEYS.REVISION)) || _committedRevision + 1, reason: 'focus' });
    });
  }
  if (root.document && typeof root.document.addEventListener === 'function') {
    root.document.addEventListener('visibilitychange', function () {
      if (root.document.visibilityState !== 'visible') return;
      checkRevisionStamp();
      if (_remoteDirty) scheduleRemoteRefresh({ tabId: genId('visibility'), revision: Number(localGet(KEYS.REVISION)) || _committedRevision + 1, reason: 'visibility' });
    });
  }
}
function broadcastAuth(action, session) {
  postSync({ type: 'auth-sync', tabId: TAB_ID, action: action, session: session || null });
}
function sessionEpoch() { return _sessionEpoch; }
function advanceSessionEpoch() { _sessionEpoch++; return _sessionEpoch; }

/* ---------------- 初始化与统一写事务 ---------------- */
async function saveInitialDb(adapter, data) {
  data.meta = data.meta || { version: 1, seededAt: now() };
  data.meta.revision = Math.max(1, Number(data.meta.revision) || 0);
  try {
    await adapter.save(data, { expectedRevision: 0 });
    return data;
  } catch (error) {
    if (!error || error.code !== 'REV_CONFLICT') throw error;
    const latest = await adapter.load();
    validateDbShape(latest);
    if (latest === null) throw error;
    return latest;
  }
}
function initStore(opts) {
  if (_initPromise) return _initPromise;
  opts = opts || {};
  ensureSync();
  _initPromise = (async function () {
    await withLock(async function () {
      const adapterOpts = { mode: opts.storageMode || 'auto', indexedDB: opts.indexedDB, dbName: opts.dbName, key: opts.key };
      let adapter = createStorageAdapter(adapterOpts);
      let data;
      try {
        data = await adapter.load();
      } catch (error) {
        if (error && error.code === 'DB_CORRUPT') { _storage = adapter; throw error; }
        if (adapter.name !== 'indexeddb') { _storage = adapter; throw error; }
        console.warn('[SY.store] IndexedDB 不可用，回退到 localStorage', error);
        adapter = createStorageAdapter({ mode: 'localStorage', key: opts.key });
        _storage = adapter;
        data = await adapter.load();
      }
      _storage = adapter;

      if (data === null && adapter.name === 'indexeddb' && localGet(KEYS.DB) !== null) {
        const legacy = await createStorageAdapter({ mode: 'localStorage', key: opts.key }).load();
        validateDbShape(legacy);
        if (legacy !== null) {
          data = normalizeDb(legacy);
          data = await saveInitialDb(adapter, data);
          localRemove(KEYS.DB);
        }
      } else if (data !== null) {
        validateDbShape(data);
      }

      if (data === null) data = await saveInitialDb(adapter, buildSeedDb());
      _db = normalizeDb(data);
      _committedRevision = _db.meta.revision || 0;
      _initError = null;
      stampRevision(_committedRevision);
    });

    if (!readSession() && _channel) {
      _helloSent = true;
      _helloActive = true;
      _helloEpoch = _sessionEpoch;
      await new Promise(function (resolve) {
        let settled = false;
        function finish() {
          if (settled) return;
          settled = true;
          _helloActive = false;
          if (_helloTimer) clearTimeout(_helloTimer);
          _helloTimer = null;
          _helloResolve = null;
          resolve();
        }
        _helloResolve = finish;
        postSync({ type: 'session-hello', tabId: TAB_ID });
        _helloTimer = setTimeout(finish, 80);
      });
    }
    _isReady = true;
    return _db;
  })().catch(function (error) {
    _initError = error;
    _isReady = false;
    emit('storage-error', { error: error, operation: 'init', source: 'local' });
    throw error;
  });
  return _initPromise;
}
function ready() { return _isReady && _db ? Promise.resolve(_db) : initStore(); }
function storageMode() { return _storage ? _storage.name : 'uninitialized'; }
function loadDb() {
  if (_isReady && _db) return _db;
  if (_initError) throw _initError;
  throw new Error('[SY.store] 数据层尚未就绪，请先 await store.ready()');
}
async function prepareRead() {
  await ready();
  await enqueue(async function () {
    checkRevisionStamp();
    if (_remoteDirty) await withLock(function () { return refreshFromStorage('remote', true); });
  });
  return loadDb();
}
async function mutate(txFn, opts) {
  opts = opts || {};
  await ready();
  return enqueue(function () {
    return withLock(async function () {
      function makeCtx(source, retry) {
        const ctx = {
          sourceDb: source,
          retry: !!retry,
          commitMode: 'auto',
          skipCommit: function () { ctx.commitMode = 'skip'; },
          forceCommit: function () { ctx.commitMode = 'force'; }
        };
        return ctx;
      }
      function shouldCommit(result, ctx) {
        if (ctx.commitMode === 'skip') return false;
        if (ctx.commitMode === 'force') return true;
        return !(result && result.ok === false);
      }
      checkRevisionStamp();
      if (opts.forceReload || _remoteDirty) await refreshFromStorage('remote', true);
      let source = loadDb();
      let draft = clone(source);
      let ctx = makeCtx(source, false);
      let result = await txFn(draft, ctx);
      if (!shouldCommit(result, ctx)) return result;
      const expectedRevision = _committedRevision;
      draft.meta = draft.meta || {};
      draft.meta.revision = expectedRevision + 1;
      try {
        await _storage.save(draft, { expectedRevision: expectedRevision });
      } catch (error) {
        if (!error || error.code !== 'REV_CONFLICT') {
          if (!opts.silent) emit('storage-error', { error: error, operation: 'write', source: _storage.name });
          throw error;
        }
        await refreshFromStorage('conflict', true);
        source = loadDb();
        draft = clone(source);
        ctx = makeCtx(source, true);
        result = await txFn(draft, ctx);
        if (!shouldCommit(result, ctx)) return result;
        draft.meta = draft.meta || {};
        draft.meta.revision = _committedRevision + 1;
        try {
          await _storage.save(draft, { expectedRevision: _committedRevision });
        } catch (retryError) {
          if (!opts.silent) emit('storage-error', { error: retryError, operation: 'write', source: _storage.name });
          throw retryError;
        }
      }
      _db = draft;
      _committedRevision = _db.meta.revision;
      _isReady = true;
      _remoteDirty = false;
      if (typeof opts.onCommit === 'function') opts.onCommit();
      stampRevision(_committedRevision);
      postSync({ type: 'db-sync', tabId: TAB_ID, revision: _committedRevision, reason: opts.reason || 'write' });
      if (!opts.silent) emit('change', { source: 'local', revision: _committedRevision, reason: opts.reason || 'write' });
      return result;
    });
  });
}
async function resetDemo() {
  if (!_storage) {
    try { await ready(); } catch (error) {
      if (!error || error.code !== 'DB_CORRUPT') return fail('初始化失败，无法重置演示数据');
    }
  } else if (!_isReady) {
    try { await ready(); } catch (error) {
      if (!error || error.code !== 'DB_CORRUPT') return fail('初始化失败，无法重置演示数据');
    }
  }
  return enqueue(function () {
    return withLock(async function () {
      let latestRevision = Math.max(_committedRevision, Number(localGet(KEYS.REVISION)) || 0);
      try {
        const latest = await _storage.load();
        if (latest !== null) {
          const storedRevision = latest.meta && latest.meta.revision;
          if (Number.isFinite(storedRevision)) latestRevision = Math.max(latestRevision, storedRevision);
          validateDbShape(latest);
        }
      } catch (error) {
        if (!error || error.code !== 'DB_CORRUPT') {
          emit('storage-error', { error: error, operation: 'reset', source: _storage.name });
          return fail('重置失败，请稍后重试');
        }
      }
      const fresh = buildSeedDb();
      fresh.meta.revision = latestRevision + 1;
      try {
        await _storage.save(fresh);
      } catch (error) {
        emit('storage-error', { error: error, operation: 'reset', source: _storage.name });
        return fail('重置失败：本地存储空间不足');
      }
      _db = normalizeDb(fresh);
      _committedRevision = fresh.meta.revision;
      _pendingVisits = Object.create(null);
      _pendingActive = Object.create(null);
      _isReady = true;
      _initError = null;
      _initPromise = Promise.resolve(_db);
      _remoteDirty = false;
      localRemove(KEYS.SEEN);
      localKeys().forEach(function (key) {
        if (key && key.indexOf(KEYS.DRAFT_PREFIX) === 0) localRemove(key);
      });
      const user = currentUserRaw();
      stampRevision(_committedRevision);
      postSync({ type: 'db-sync', tabId: TAB_ID, revision: _committedRevision, reason: 'reset' });
      emit('auth', { user: publicUser(user), source: 'local', reason: 'reset' });
      emit('change', { source: 'local', revision: _committedRevision, reason: 'reset' });
      return ok();
    });
  });
}

/* ---------------- 查询与公共模型 ---------------- */
function findUserIn(db, id) {
  if (!id) return null;
  for (let i = 0; i < db.users.length; i++) if (db.users[i].id === id) return db.users[i];
  return null;
}
function findPostIn(db, id) {
  if (!id) return null;
  for (let i = 0; i < db.posts.length; i++) if (db.posts[i].id === id) return db.posts[i];
  return null;
}
function publicUser(u) {
  if (!u) return null;
  const c = clone(u);
  if (_pendingVisits[c.id]) c.visitCount = (c.visitCount || 0) + _pendingVisits[c.id];
  if (_pendingActive[c.id] && _pendingActive[c.id] > (c.lastActiveAt || 0)) c.lastActiveAt = _pendingActive[c.id];
  if (c.banned && !isUserBanned(c, now())) c.banned = null;
  delete c.passwordHash;
  delete c.salt;
  delete c.loginFail;
  delete c.sessionRevokedAt;
  return c;
}
function addPendingVisit(userId, delta) {
  const next = (_pendingVisits[userId] || 0) + delta;
  if (next > 0) _pendingVisits[userId] = next;
  else delete _pendingVisits[userId];
}
function setPendingActive(userId, ts) {
  if (ts > (_pendingActive[userId] || 0)) _pendingActive[userId] = ts;
}
function clearPendingActive(userId, ts) {
  if (_pendingActive[userId] === ts) delete _pendingActive[userId];
}
function isUserBanned(u, t) {
  if (!u || !u.banned || u.banned.active !== true) return false;
  if (u.banned.until === 0) return true;
  if (typeof u.banned.until !== 'number' || !Number.isFinite(u.banned.until) || u.banned.until < 0) return true;
  return u.banned.until > t;
}

/* ---------------- 会话（localStorage 记住我 / sessionStorage 临时） ---------------- */
function parseStoredSession(raw, remember, t) {
  if (raw === null || raw === '') return null;
  let session;
  try { session = JSON.parse(raw); } catch { return null; }
  if (!session || typeof session.userId !== 'string' || !session.userId || session.remember !== remember ||
      typeof session.loginAt !== 'number' || !Number.isFinite(session.loginAt) || session.loginAt <= 0 || session.loginAt > t + 5 * 60 * 1000) return null;
  if (remember && t - session.loginAt >= SESSION_TTL) return null;
  return session;
}
function readSession() {
  const t = now();
  const localRaw = localGet(KEYS.SESSION);
  const temporaryRaw = sessionGet(KEYS.SESSION);
  const local = parseStoredSession(localRaw, true, t);
  const temporary = parseStoredSession(temporaryRaw, false, t);
  if (localRaw !== null && !local) localRemove(KEYS.SESSION);
  if (temporaryRaw !== null && !temporary) sessionRemove(KEYS.SESSION);
  if (local && temporary) {
    if (local.loginAt > temporary.loginAt) {
      sessionRemove(KEYS.SESSION);
      return local;
    }
    localRemove(KEYS.SESSION);
    return temporary;
  }
  return local || temporary || null;
}
function writeSession(session) {
  clearSessionStorage();
  if (!session) return true;
  const raw = JSON.stringify(session);
  return session.remember ? localSet(KEYS.SESSION, raw) : sessionSet(KEYS.SESSION, raw);
}
function clearSessionStorage() {
  localRemove(KEYS.SESSION);
  sessionRemove(KEYS.SESSION);
}
function clearSessionFor(session) {
  if (!session) return;
  if (session.remember === true) localRemove(KEYS.SESSION);
  else sessionRemove(KEYS.SESSION);
}
function sessionUserId() {
  const session = readSession();
  return session ? session.userId : null;
}
function currentUserRaw(db) {
  const explicitDb = !!db;
  const targetDb = db || loadDb();
  const session = readSession();
  if (!session) return null;
  if (!explicitDb) checkRevisionStamp();
  const user = findUserIn(targetDb, session.userId);
  const revoked = !!(user && user.sessionRevokedAt && session.loginAt < user.sessionRevokedAt);
  if (!user || isUserBanned(user, now()) || revoked) {
    if (!explicitDb && _remoteDirty && !revoked) {
      scheduleRemoteRefresh({ tabId: genId('stale-auth'), revision: Number(localGet(KEYS.REVISION)) || _committedRevision + 1, reason: 'auth-check' });
      return null;
    }
    clearSessionFor(session);
    return null;
  }
  return user;
}
function currentUser() { return publicUser(currentUserRaw()); }
function resolveViewerId(db, viewerId) {
  if (viewerId === undefined) {
    const user = currentUserRaw(db);
    return user ? user.id : null;
  }
  if (viewerId === null) return null;
  if (typeof viewerId !== 'string' || !viewerId) return null;
  const me = currentUserRaw(db);
  return me && me.id === viewerId ? me.id : null;
}

/* ---------------- 校验与归一化工具 ---------------- */
function validateStudentId(sid) {
  if (!sid) return '请输入学号';
  if (!/^[A-Za-z0-9]{5,20}$/.test(sid)) return '学号需为 5–20 位字母或数字';
  if (sid.toLowerCase() === 'admin') return '该学号已被占用';
  return '';
}
function validatePassword(pwd) {
  if (!pwd) return '请输入密码';
  if (pwd.length < 6 || pwd.length > 32) return '密码长度需为 6–32 位';
  if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) return '密码需同时包含字母和数字';
  return '';
}
function validateNickname(name, db, exceptId) {
  if (!name) return '请输入昵称';
  if (name.length < 2 || name.length > 16) return '昵称长度需为 2–16 个字符';
  const lower = name.toLowerCase();
  for (let i = 0; i < db.users.length; i++) {
    if (db.users[i].id !== exceptId && db.users[i].nickname.toLowerCase() === lower) return '该昵称已被使用';
  }
  return '';
}
function splitWords(input) {
  const values = Array.isArray(input) ? input : [input];
  const words = [];
  values.forEach(function (raw) {
    if (typeof raw !== 'string' && typeof raw !== 'number') return;
    String(raw).split(/[\s,，、;；]+/).forEach(function (chunk) {
      if (!chunk) return;
      const wrappedTech = chunk.match(/^[#＃]+([A-Za-z][A-Za-z0-9+.-]*)[#＃]{2,}$/);
      if (wrappedTech) {
        words.push(wrappedTech[1] + '#');
        return;
      }
      if (!/^[#＃]/.test(chunk) && /^[A-Za-z][A-Za-z0-9+.-]*#$/.test(chunk)) {
        words.push(chunk);
        return;
      }
      chunk.split(/[#＃]+/).forEach(function (part) {
        const trimmed = part.trim();
        if (trimmed) words.push(trimmed);
      });
    });
  });
  return words;
}
function normalizeWordList(input, max) {
  const out = [];
  const seen = new Set();
  splitWords(input).forEach(function (word) {
    const truncated = Array.from(word).slice(0, 12).join('');
    if (!truncated) return;
    const key = truncated.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(truncated);
  });
  return out.slice(0, max);
}
function normalizeTopics(input) { return normalizeWordList(input, MAX_TOPICS); }
function normalizeTags(input) { return normalizeWordList(input, MAX_TAGS); }
function normalizeImages(input) {
  if (input !== undefined && input !== null && !Array.isArray(input)) return { error: '图片列表格式不合法' };
  if (!Array.isArray(input)) return { images: [] };
  if (input.length > MAX_IMAGES) return { error: '最多上传 ' + MAX_IMAGES + ' 张图片' };
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const item = input[i];
    const src = typeof item === 'string' ? item : (item && item.src);
    if (typeof src !== 'string' || !src) continue;
    if (src.length > 4 * 1024 * 1024) return { error: '第 ' + (i + 1) + ' 张图片体积过大，请压缩后再试' };
    let normalized;
    try { normalized = normalizeImageSrc(src); } catch {
      return { error: '第 ' + (i + 1) + ' 张图片地址不合法（仅支持本地上传或 http/https 链接）' };
    }
    const kind = (item && item.kind) || (/^data:image\//i.test(normalized) ? 'upload' : 'link');
    out.push({ src: normalized, kind: kind === 'upload' ? 'upload' : 'link' });
  }
  return { images: out };
}
function protectedAccount(u) { return !u || u.role === 'admin' || u.id === 'u_admin'; }

/* ---------------- 关系与可见性 ---------------- */
function isFollowRow(db, followerId, followeeId) {
  for (let i = 0; i < db.follows.length; i++) {
    const f = db.follows[i];
    if (f.followerId === followerId && f.followeeId === followeeId) return true;
  }
  return false;
}
function isMutualIn(db, a, b) {
  if (!a || !b || a === b) return false;
  return isFollowRow(db, a, b) && isFollowRow(db, b, a);
}
function isAdminUser(u) { return !!(u && u.role === 'admin'); }
function canViewPostIn(db, post, viewerId) {
  if (!post) return false;
  if (post.status === 'taken_down') return isAdminUser(viewerId ? findUserIn(db, viewerId) : null);
  if (post.visibility === 'private') return viewerId === post.authorId;
  if (post.visibility === 'friends') {
    if (!viewerId) return false;
    if (viewerId === post.authorId) return true;
    return isMutualIn(db, viewerId, post.authorId);
  }
  return true;
}
function hotScore(post, t) {
  const ageHours = Math.max(0, (t - post.createdAt) / 3600000);
  const score = post.likes.length * 3 + post.comments.length * 4 + post.favorites.length * 2 + post.reposts.length * 2;
  return score / Math.sqrt(ageHours + 2);
}
function enrichPost(db, post) {
  const item = clone(post);
  item.author = publicUser(findUserIn(db, post.authorId));
  return item;
}
function enrichComment(db, c) {
  const item = clone(c);
  item.author = publicUser(findUserIn(db, c.authorId));
  return item;
}

/* 供各领域模块导入的共享内核句柄 */
const core = {
  KEYS, VALID_VISIBILITY, MAX_CONTENT, MAX_IMAGES, MAX_TOPICS, MAX_TAGS, MAX_COMMENT,
  MAX_LOGIN_FAIL, LOCK_MS, IMAGE_SRC_RE, DAY_MS, SESSION_TTL,
  now, clone, genId, ok, fail, emit, on, off, onPublic, offPublic,
  hashPassword, genSalt,
  initStore, ready, storageMode, prepareRead, mutate, resetDemo, loadDb,
  findUserIn, findPostIn, publicUser, isUserBanned,
  isPlainObject,
  addPendingVisit, setPendingActive, clearPendingActive,
  readSession, writeSession, clearSessionStorage, sessionUserId, currentUserRaw, currentUser,
  broadcastAuth, sessionEpoch, advanceSessionEpoch,
  validateStudentId, validatePassword, validateNickname,
  normalizeTopics, normalizeImages, normalizeTags, normalizeImageSrc, protectedAccount,
  isFollowRow, isMutualIn, isAdminUser, canViewPostIn, hotScore,
  enrichPost, enrichComment, resolveViewerId,
  localGet, localSet, localRemove, localKeys
};

export { core };
export { KEYS, ready, initStore, storageMode };
