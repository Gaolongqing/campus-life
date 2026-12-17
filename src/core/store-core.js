/* ============================================================
   荔园圈 · 数据层 · 公共核心（src/core/store-core.js）
   负责人：高龙青（A）｜ 公共层，仅 A 维护，其他成员只读调用
   职责：存储适配（IndexedDB / localStorage 回退）、事件总线、基础模型、
        密码哈希、校验、可见性与公共工具。
   ============================================================ */

import { createSeed } from './seed.js';
import {
  createStorageAdapter,
  localGet, localSet, localRemove, localKeys,
  sessionGet, sessionSet, sessionRemove
} from './storage.js';

const root = typeof window !== 'undefined' ? window : globalThis;

/* ---------------- 常量 ---------------- */
const KEYS = {
  DB: 'sy_db_v1',
  SESSION: 'sy_session',
  THEME: 'sy_theme_preference',
  DRAFT_PREFIX: 'sy_draft_',
  SEEN: 'sy_seen_at'
};
const VALID_VISIBILITY = ['public', 'friends', 'private'];
const MAX_CONTENT = 1000;
const MAX_IMAGES = 9;
const MAX_TOPICS = 5;
const MAX_TAGS = 5;
const MAX_COMMENT = 300;
const MAX_LOGIN_FAIL = 5;
const LOCK_MS = 5 * 60 * 1000;
const IMAGE_SRC_RE = /^(data:image\/(png|jpe?g|webp|gif);base64,|https?:\/\/|\/?assets\/)/i;
const DAY_MS = 24 * 3600 * 1000;
const SESSION_TTL = 7 * DAY_MS;

const listeners = {};
let _db = null;
let _storage = null;
let _initPromise = null;

/* ---------------- 小工具 ---------------- */
function now() { return Date.now(); }
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function genId(prefix) { return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function ok(data) { return Object.assign({ ok: true }, data || {}); }
function fail(error, extra) { return Object.assign({ ok: false, error: error }, extra || {}); }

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
  const l = bytes.length;
  const bitLen = l * 8;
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
  } catch (e) { /* ignore */ }
  return Promise.resolve(sha256HexSync(str));
}
function hashPassword(salt, password) {
  return sha256Hex(String(salt) + ':' + String(password));
}
function genSalt() {
  const bytes = new Uint8Array(16);
  if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}

/* ---------------- 数据库读写（IndexedDB 优先） ---------------- */
function normalizeDb(db) {
  db.users = db.users || [];
  db.posts = db.posts || [];
  db.follows = db.follows || [];
  db.checkins = db.checkins || {};
  db.users.forEach(function (u) {
    u.tags = u.tags || [];
    u.visitCount = u.visitCount || 0;
    u.loginFail = u.loginFail || { count: 0, lockedUntil: 0 };
    if (u.banned === undefined) u.banned = null;
    if (!u.createdAt) u.createdAt = now();
    if (!u.lastActiveAt) u.lastActiveAt = u.createdAt;
  });
  db.posts.forEach(function (p) {
    p.images = p.images || [];
    p.topics = p.topics || [];
    p.likes = p.likes || [];
    p.favorites = p.favorites || [];
    p.reposts = p.reposts || [];
    p.comments = p.comments || [];
    p.coverIndex = p.coverIndex || 0;
    p.updatedAt = p.updatedAt || p.createdAt;
    p.status = p.status || 'normal';
    p.visibility = p.visibility || 'public';
  });
  db.meta = db.meta || { version: 1, seededAt: now() };
  return db;
}

function buildSeedDb() {
  const seed = createSeed(now());
  return normalizeDb({ users: seed.users, posts: seed.posts, follows: seed.follows, checkins: {}, meta: seed.meta });
}

/**
 * 初始化数据层：优先 IndexedDB，打开失败时回退 localStorage，并把旧数据迁入内存。
 * 每个页面入口在 mountShell 前调用 `await store.ready()`。
 */
function initStore(opts) {
  if (_initPromise) return _initPromise;
  opts = opts || {};
  _initPromise = (async function () {
    const adapterOpts = {
      mode: opts.storageMode || 'auto',
      indexedDB: opts.indexedDB,
      dbName: opts.dbName,
      key: opts.key
    };
    _storage = createStorageAdapter(adapterOpts);
    let data = null;
    try {
      data = await _storage.load();
    } catch (e) {
      console.warn('[SY.store] IndexedDB 不可用，回退到 localStorage', e);
      _storage = createStorageAdapter({ mode: 'localStorage', key: opts.key });
      try { data = await _storage.load(); } catch (e2) { data = null; }
    }
    if (data && Array.isArray(data.users) && Array.isArray(data.posts)) {
      _db = normalizeDb(data);
    } else {
      /* 首次启用 IndexedDB 时，尝试迁移旧版 localStorage 数据库 */
      if (_storage.name === 'indexeddb') {
        const legacyRaw = localGet(KEYS.DB);
        if (legacyRaw) {
          try {
            const legacy = JSON.parse(legacyRaw);
            if (legacy && Array.isArray(legacy.users) && Array.isArray(legacy.posts)) {
              data = legacy;
            }
          } catch (e) { /* ignore broken legacy data */ }
        }
      }
      if (data) {
        _db = normalizeDb(data);
        try {
          await _storage.save(_db);
          if (_storage.name === 'indexeddb') localRemove(KEYS.DB);
        } catch (e) { console.warn('[SY.store] 迁移旧数据到 IndexedDB 失败', e); }
      } else {
        _db = buildSeedDb();
        try { await _storage.save(_db); } catch (e) { console.warn('[SY.store] 初始化写入失败', e); }
      }
    }
    return _db;
  })();
  return _initPromise;
}

function ready() { return initStore().then(function () { return _db; }); }
function storageMode() { return _storage ? _storage.name : 'uninitialized'; }

async function persist(silent) {
  if (!_storage) await initStore();
  if (!_db) return false;
  try {
    await _storage.save(_db);
  } catch (e) {
    console.warn('[SY.store] 写入本地数据库失败（IndexedDB/localStorage）', e);
    if (!silent) emit('storage-error', { error: e });
    return false;
  }
  if (!silent) emit('change');
  return true;
}

function loadDb() {
  if (_db) return _db;
  _db = buildSeedDb();
  return _db;
}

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
  delete c.passwordHash;
  delete c.salt;
  delete c.loginFail;
  return c;
}

/* ---------------- 会话（localStorage 记住我 / sessionStorage 临时） ---------------- */
function readSession() {
  try {
    const raw = localGet(KEYS.SESSION) || sessionGet(KEYS.SESSION);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !s.userId) return null;
    if (s.remember && (!s.loginAt || now() - s.loginAt > SESSION_TTL)) {
      clearSessionStorage();
      return null;
    }
    return s;
  } catch (e) { return null; }
}
function writeSession(session) {
  clearSessionStorage();
  if (!session) return;
  const raw = JSON.stringify(session);
  if (session.remember) localSet(KEYS.SESSION, raw);
  else sessionSet(KEYS.SESSION, raw);
}
function clearSessionStorage() {
  localRemove(KEYS.SESSION);
  sessionRemove(KEYS.SESSION);
}
function sessionUserId() {
  const s = readSession();
  return s ? s.userId : null;
}

function currentUserRaw() {
  const sid = sessionUserId();
  if (!sid) return null;
  const db = loadDb();
  const u = findUserIn(db, sid);
  if (!u) { clearSessionStorage(); return null; }
  if (u.banned && u.banned.active) {
    if (u.banned.until && u.banned.until <= now()) {
      u.banned = null;
      persist(true);
    } else {
      clearSessionStorage();
      return null;
    }
  }
  return u;
}
function currentUser() {
  return publicUser(currentUserRaw());
}

/* ---------------- 校验工具 ---------------- */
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
function normalizeTopics(input) {
  const arr = Array.isArray(input) ? input : String(input || '').split(/[\s,，#]+/);
  const out = [];
  arr.forEach(function (raw) {
    let t = String(raw || '').replace(/^#+/, '').trim();
    if (!t) return;
    if (t.length > 12) t = t.slice(0, 12);
    if (out.indexOf(t) === -1) out.push(t);
  });
  return out.slice(0, MAX_TOPICS);
}
function normalizeImages(input) {
  if (!Array.isArray(input)) return { images: [] };
  if (input.length > MAX_IMAGES) return { error: '最多上传 ' + MAX_IMAGES + ' 张图片' };
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const item = input[i];
    const src = typeof item === 'string' ? item : (item && item.src);
    if (typeof src !== 'string' || !src) continue;
    if (src.length > 4 * 1024 * 1024) return { error: '第 ' + (i + 1) + ' 张图片体积过大，请压缩后再试' };
    if (!IMAGE_SRC_RE.test(src)) return { error: '第 ' + (i + 1) + ' 张图片地址不合法（仅支持本地上传或 http/https 链接）' };
    const kind = (item && item.kind) || (/^data:image\//i.test(src) ? 'upload' : 'link');
    out.push({ src: src, kind: kind === 'upload' ? 'upload' : 'link' });
  }
  return { images: out };
}
function normalizeTags(input) {
  const arr = Array.isArray(input) ? input : String(input || '').split(/[\s,，]+/);
  const out = [];
  arr.forEach(function (raw) {
    let t = String(raw || '').trim().replace(/^#+/, '');
    if (!t) return;
    if (t.length > 12) t = t.slice(0, 12);
    if (out.indexOf(t) === -1) out.push(t);
  });
  return out.slice(0, MAX_TAGS);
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
  if (post.status === 'taken_down') {
    return isAdminUser(viewerId ? findUserIn(db, viewerId) : null);
  }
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
  const s = post.likes.length * 3 + post.comments.length * 4 + post.favorites.length * 2 + post.reposts.length * 2;
  return s / Math.sqrt(ageHours + 2);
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

function resolveViewerId(db, viewerId) {
  const uid = viewerId !== undefined ? viewerId : sessionUserId();
  if (!uid) return null;
  const u = findUserIn(db, uid);
  return u ? u.id : null;
}

function resetDb() {
  _db = buildSeedDb();
  return _db;
}

/* 供各领域模块导入的共享内核句柄 */
const core = {
  KEYS, VALID_VISIBILITY, MAX_CONTENT, MAX_IMAGES, MAX_TOPICS, MAX_TAGS, MAX_COMMENT,
  MAX_LOGIN_FAIL, LOCK_MS, IMAGE_SRC_RE, DAY_MS, SESSION_TTL,
  now, clone, genId, ok, fail, emit, on, off, onPublic, offPublic,
  hashPassword, genSalt,
  initStore, ready, storageMode, persist, loadDb, resetDb,
  findUserIn, findPostIn, publicUser,
  readSession, writeSession, clearSessionStorage, sessionUserId, currentUserRaw, currentUser,
  validateStudentId, validatePassword, validateNickname,
  normalizeTopics, normalizeImages, normalizeTags, protectedAccount,
  isFollowRow, isMutualIn, isAdminUser, canViewPostIn, hotScore,
  enrichPost, enrichComment, resolveViewerId,
  localGet, localSet, localRemove, localKeys
};

export { core };
export { KEYS, ready, initStore, storageMode };