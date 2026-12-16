/* ============================================================
   荔园圈 · 数据层（js/store.js）
   负责人：高龙青（A）｜ 全员只调用、不修改本文件
   形态：REST 风格的 async 接口，底层持久化到 localStorage（sy_db_v1）
   所有会修改数据的接口返回 { ok: true, ... } 或 { ok: false, error: '...' }
   ============================================================ */

window.SY = window.SY || {};

(function () {
  'use strict';

  /* ---------------- 常量 ---------------- */
  var KEYS = {
    DB: 'sy_db_v1',
    SESSION: 'sy_session',
    THEME: 'sy_theme_preference',
    DRAFT_PREFIX: 'sy_draft_',
    SEEN: 'sy_seen_at'
  };
  var VALID_VISIBILITY = ['public', 'friends', 'private'];
  var MAX_CONTENT = 1000;
  var MAX_IMAGES = 9;
  var MAX_TOPICS = 5;
  var MAX_COMMENT = 300;
  var MAX_LOGIN_FAIL = 5;
  var LOCK_MS = 5 * 60 * 1000;
  var IMAGE_SRC_RE = /^(data:image\/(png|jpe?g|webp|gif);base64,|https?:\/\/|\/?assets\/)/i;
  var DAY_MS = 24 * 3600 * 1000;

  var listeners = {};
  var _db = null;

  /* ---------------- 小工具 ---------------- */
  function now() { return Date.now(); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function genId(prefix) { return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function ok(data) { return Object.assign({ ok: true }, data || {}); }
  function fail(error, extra) { return Object.assign({ ok: false, error: error }, extra || {}); }

  function emit(evt, payload) {
    var arr = listeners[evt];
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
    var arr = listeners[evt];
    if (!arr) return;
    var i = arr.indexOf(fn);
    if (i > -1) arr.splice(i, 1);
  }

  /* ---------------- SHA-256（优先 WebCrypto，降级纯 JS） ---------------- */
  var SHA256_K = [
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
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }
  function sha256HexSync(msg) {
    var bytes = utf8Bytes(String(msg));
    var l = bytes.length;
    var bitLen = l * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000);
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    bytes.push((bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var i = 0; i < bytes.length; i += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = ((bytes[i + t * 4] << 24) | (bytes[i + t * 4 + 1] << 16) | (bytes[i + t * 4 + 2] << 8) | bytes[i + t * 4 + 3]) | 0;
      }
      for (t = 16; t < 64; t++) {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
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
      if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function' && typeof TextEncoder !== 'undefined') {
        return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str))).then(function (buf) {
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
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  /* ---------------- 数据库读写 ---------------- */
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
    var seed = window.SY.createSeed ? window.SY.createSeed(now()) : { users: [], posts: [], follows: [], meta: { version: 1, seededAt: now() } };
    return normalizeDb({ users: seed.users, posts: seed.posts, follows: seed.follows, checkins: {}, meta: seed.meta });
  }

  function persist(silent) {
    try {
      localStorage.setItem(KEYS.DB, JSON.stringify(_db));
    } catch (e) {
      console.warn('[SY.store] 写入 localStorage 失败（可能空间不足）', e);
      if (!silent) emit('storage-error', { error: e });
      return false;
    }
    if (!silent) emit('change');
    return true;
  }

  function loadDb() {
    if (_db) return _db;
    try {
      var raw = localStorage.getItem(KEYS.DB);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.posts)) {
          _db = normalizeDb(parsed);
          return _db;
        }
      }
    } catch (e) { console.warn('[SY.store] 读取本地数据失败，将重新生成种子数据', e); }
    _db = buildSeedDb();
    try { localStorage.setItem(KEYS.DB, JSON.stringify(_db)); } catch (e) { /* ignore */ }
    return _db;
  }

  function findUserIn(db, id) {
    if (!id) return null;
    for (var i = 0; i < db.users.length; i++) if (db.users[i].id === id) return db.users[i];
    return null;
  }
  function findPostIn(db, id) {
    if (!id) return null;
    for (var i = 0; i < db.posts.length; i++) if (db.posts[i].id === id) return db.posts[i];
    return null;
  }
  function publicUser(u) {
    if (!u) return null;
    var c = clone(u);
    delete c.passwordHash;
    delete c.salt;
    delete c.loginFail;
    return c;
  }

  /* ---------------- 会话 ---------------- */
  function readSession() {
    try {
      var raw = localStorage.getItem(KEYS.SESSION) || sessionStorage.getItem(KEYS.SESSION);
      if (!raw) return null;
      var s = JSON.parse(raw);
      return (s && s.userId) ? s : null;
    } catch (e) { return null; }
  }
  function writeSession(session) {
    clearSessionStorage();
    if (!session) return;
    var raw = JSON.stringify(session);
    try {
      if (session.remember) localStorage.setItem(KEYS.SESSION, raw);
      else sessionStorage.setItem(KEYS.SESSION, raw);
    } catch (e) { console.warn('[SY.store] 会话写入失败', e); }
  }
  function clearSessionStorage() {
    try { localStorage.removeItem(KEYS.SESSION); sessionStorage.removeItem(KEYS.SESSION); } catch (e) { /* ignore */ }
  }
  function sessionUserId() {
    var s = readSession();
    return s ? s.userId : null;
  }

  function currentUserRaw() {
    var sid = sessionUserId();
    if (!sid) return null;
    var db = loadDb();
    var u = findUserIn(db, sid);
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
    var lower = name.toLowerCase();
    for (var i = 0; i < db.users.length; i++) {
      if (db.users[i].id !== exceptId && db.users[i].nickname.toLowerCase() === lower) return '该昵称已被使用';
    }
    return '';
  }
  function normalizeTopics(input) {
    var arr = Array.isArray(input) ? input : String(input || '').split(/[\s,，#]+/);
    var out = [];
    arr.forEach(function (raw) {
      var t = String(raw || '').replace(/^#+/, '').trim();
      if (!t) return;
      if (t.length > 12) t = t.slice(0, 12);
      if (out.indexOf(t) === -1) out.push(t);
    });
    return out.slice(0, MAX_TOPICS);
  }
  function normalizeImages(input) {
    if (!Array.isArray(input)) return { images: [] };
    if (input.length > MAX_IMAGES) return { error: '最多上传 ' + MAX_IMAGES + ' 张图片' };
    var out = [];
    for (var i = 0; i < input.length; i++) {
      var item = input[i];
      var src = typeof item === 'string' ? item : (item && item.src);
      if (typeof src !== 'string' || !src) continue;
      if (src.length > 4 * 1024 * 1024) return { error: '第 ' + (i + 1) + ' 张图片体积过大，请压缩后再试' };
      if (!IMAGE_SRC_RE.test(src)) return { error: '第 ' + (i + 1) + ' 张图片地址不合法（仅支持本地上传或 http/https 链接）' };
      var kind = (item && item.kind) || (/^data:image\//i.test(src) ? 'upload' : 'link');
      out.push({ src: src, kind: kind === 'upload' ? 'upload' : 'link' });
    }
    return { images: out };
  }
  function normalizeTags(input) {
    var arr = Array.isArray(input) ? input : String(input || '').split(/[\s,，]+/);
    var out = [];
    arr.forEach(function (raw) {
      var t = String(raw || '').trim().replace(/^#+/, '');
      if (!t) return;
      if (t.length > 12) t = t.slice(0, 12);
      if (out.indexOf(t) === -1) out.push(t);
    });
    return out.slice(0, 8);
  }
  function protectedAccount(u) { return !u || u.role === 'admin' || u.id === 'u_admin'; }

  /* ---------------- 关系与可见性 ---------------- */
  function isFollowRow(db, followerId, followeeId) {
    for (var i = 0; i < db.follows.length; i++) {
      var f = db.follows[i];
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
    var ageHours = Math.max(0, (t - post.createdAt) / 3600000);
    var s = post.likes.length * 3 + post.comments.length * 4 + post.favorites.length * 2 + post.reposts.length * 2;
    return s / Math.sqrt(ageHours + 2);
  }

  function enrichPost(db, post) {
    var item = clone(post);
    item.author = publicUser(findUserIn(db, post.authorId));
    return item;
  }
  function enrichComment(db, c) {
    var item = clone(c);
    item.author = publicUser(findUserIn(db, c.authorId));
    return item;
  }

  function resolveViewerId(db, viewerId) {
    var uid = viewerId !== undefined ? viewerId : sessionUserId();
    if (!uid) return null;
    var u = findUserIn(db, uid);
    return u ? u.id : null;
  }

  /* ============================================================
     公开接口：事件
     ============================================================ */
  function onPublic(evt, fn) { return on(evt, fn); }
  function offPublic(evt, fn) { off(evt, fn); }

  /* ============================================================
     公开接口：账号与资料
     ============================================================ */

  async function register(data) {
    data = data || {};
    var db = loadDb();
    var sid = String(data.studentId || '').trim();
    var pwd = String(data.password || '');
    var nickname = String(data.nickname || '').trim();
    var err = validateStudentId(sid);
    if (err) return fail(err);
    err = validatePassword(pwd);
    if (err) return fail(err);
    err = validateNickname(nickname, db, null);
    if (err) return fail(err);
    for (var i = 0; i < db.users.length; i++) {
      if (db.users[i].studentId.toLowerCase() === sid.toLowerCase()) return fail('该学号已注册，请直接登录');
    }
    var salt = genSalt();
    var hash = await hashPassword(salt, pwd);
    var t = now();
    var user = {
      id: genId('u'),
      studentId: sid,
      passwordHash: hash,
      salt: salt,
      nickname: nickname,
      avatar: typeof data.avatar === 'string' ? data.avatar : '',
      bio: String(data.bio || '').trim().slice(0, 120),
      tags: normalizeTags(data.tags),
      role: 'student',
      createdAt: t,
      lastActiveAt: t,
      visitCount: 1,
      banned: null,
      loginFail: { count: 0, lockedUntil: 0 }
    };
    db.users.push(user);
    if (!persist(true)) {
      db.users.pop();
      return fail('本地存储空间不足，注册失败');
    }
    writeSession({ userId: user.id, loginAt: t, remember: false });
    emit('auth', { user: publicUser(user) });
    emit('change');
    return ok({ user: publicUser(user) });
  }

  async function login(data) {
    data = data || {};
    var sid = String(data.studentId || '').trim();
    var pwd = String(data.password || '');
    if (!sid) return fail('请输入学号');
    if (!pwd) return fail('请输入密码');
    var db = loadDb();
    var user = null;
    for (var i = 0; i < db.users.length; i++) {
      if (db.users[i].studentId.toLowerCase() === sid.toLowerCase()) { user = db.users[i]; break; }
    }
    if (!user) return fail('学号或密码不正确');
    var t = now();
    if (user.loginFail && user.loginFail.lockedUntil && user.loginFail.lockedUntil > t) {
      var mins = Math.ceil((user.loginFail.lockedUntil - t) / 60000);
      return fail('连续输错次数过多，账号已临时冻结，请 ' + mins + ' 分钟后再试', { lockedUntil: user.loginFail.lockedUntil });
    }
    if (user.banned && user.banned.active && (!user.banned.until || user.banned.until > t)) {
      return fail('账号已被封禁：' + (user.banned.reason || '违反社区规范'), { banned: true });
    }
    var hash = await hashPassword(user.salt, pwd);
    if (hash !== user.passwordHash) {
      user.loginFail = user.loginFail || { count: 0, lockedUntil: 0 };
      user.loginFail.count = (user.loginFail.count || 0) + 1;
      if (user.loginFail.count >= MAX_LOGIN_FAIL) {
        user.loginFail.count = 0;
        user.loginFail.lockedUntil = t + LOCK_MS;
        persist(true);
        emit('change');
        return fail('连续输错 5 次，账号已冻结 5 分钟', { lockedUntil: user.loginFail.lockedUntil });
      }
      persist(true);
      return fail('学号或密码不正确（还可尝试 ' + (MAX_LOGIN_FAIL - user.loginFail.count) + ' 次）');
    }
    /* 登录成功 */
    user.loginFail = { count: 0, lockedUntil: 0 };
    if (user.banned && user.banned.active && user.banned.until && user.banned.until <= t) user.banned = null;
    user.lastActiveAt = t;
    user.visitCount = (user.visitCount || 0) + 1;
    writeSession({ userId: user.id, loginAt: t, remember: !!data.remember });
    persist(true);
    emit('auth', { user: publicUser(user) });
    emit('change');
    return ok({ user: publicUser(user) });
  }

  function logout() {
    clearSessionStorage();
    emit('auth', { user: null });
    emit('change');
    return ok();
  }

  async function updateProfile(patch) {
    patch = patch || {};
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    if (patch.nickname !== undefined) {
      var nickname = String(patch.nickname || '').trim();
      var err = validateNickname(nickname, db, me.id);
      if (err) return fail(err);
      me.nickname = nickname;
    }
    if (patch.avatar !== undefined) {
      var avatar = String(patch.avatar || '');
      if (avatar && !IMAGE_SRC_RE.test(avatar)) return fail('头像地址不合法');
      if (avatar.length > 1.5 * 1024 * 1024) return fail('头像体积过大，请更换一张图片');
      me.avatar = avatar;
    }
    if (patch.bio !== undefined) {
      var bio = String(patch.bio || '').trim();
      if (bio.length > 120) return fail('个性签名最多 120 字');
      me.bio = bio;
    }
    if (patch.tags !== undefined) me.tags = normalizeTags(patch.tags);
    if (!persist()) return fail('保存失败，请稍后重试');
    emit('auth', { user: publicUser(me) });
    return ok({ user: publicUser(me) });
  }

  async function changePassword(oldPassword, newPassword) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    if (!oldPassword) return fail('请输入当前密码');
    var err = validatePassword(String(newPassword || ''));
    if (err) return fail(err);
    var oldHash = await hashPassword(me.salt, String(oldPassword));
    if (oldHash !== me.passwordHash) return fail('当前密码不正确');
    var salt = genSalt();
    me.salt = salt;
    me.passwordHash = await hashPassword(salt, String(newPassword));
    persist();
    return ok();
  }

  async function resetPasswordByStudentId(studentId, newPassword) {
    var sid = String(studentId || '').trim();
    if (!sid) return fail('请输入学号');
    var err = validatePassword(String(newPassword || ''));
    if (err) return fail(err);
    var db = loadDb();
    var user = null;
    for (var i = 0; i < db.users.length; i++) {
      if (db.users[i].studentId.toLowerCase() === sid.toLowerCase()) { user = db.users[i]; break; }
    }
    if (!user) return fail('未找到该学号对应的账号');
    if (user.role === 'admin') return fail('管理员账号不支持自助重置密码');
    var salt = genSalt();
    user.salt = salt;
    user.passwordHash = await hashPassword(salt, String(newPassword));
    user.loginFail = { count: 0, lockedUntil: 0 };
    persist();
    return ok({ user: publicUser(user) });
  }

  function getUser(id) {
    var db = loadDb();
    return publicUser(findUserIn(db, id));
  }

  function listUsers(opts) {
    opts = opts || {};
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return Promise.resolve(fail('无权限：仅管理员可查看用户列表'));
    var kw = String(opts.keyword || '').trim().toLowerCase();
    var items = db.users.map(publicUser).filter(function (u) {
      if (!kw) return true;
      return (u.nickname || '').toLowerCase().indexOf(kw) > -1 ||
        (u.studentId || '').toLowerCase().indexOf(kw) > -1 ||
        u.id.toLowerCase().indexOf(kw) > -1;
    });
    return Promise.resolve(ok({ items: items, total: items.length }));
  }

  async function banUser(userId, reason, days) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可执行此操作');
    var target = findUserIn(db, userId);
    if (!target) return fail('用户不存在');
    if (protectedAccount(target)) return fail('不能封禁管理员账号');
    var until = 0;
    if (days && Number(days) > 0) until = now() + Number(days) * DAY_MS;
    target.banned = { active: true, reason: String(reason || '违反社区规范').slice(0, 60), until: until };
    persist();
    return ok({ user: publicUser(target) });
  }

  async function unbanUser(userId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可执行此操作');
    var target = findUserIn(db, userId);
    if (!target) return fail('用户不存在');
    target.banned = null;
    persist();
    return ok({ user: publicUser(target) });
  }

  async function resetUserProfile(userId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可执行此操作');
    var target = findUserIn(db, userId);
    if (!target) return fail('用户不存在');
    if (protectedAccount(target)) return fail('不能重置管理员资料');
    target.avatar = '';
    target.bio = '';
    target.tags = [];
    persist();
    return ok({ user: publicUser(target) });
  }

  function touchActive() {
    var me = currentUserRaw();
    if (!me) return false;
    me.lastActiveAt = now();
    persist(true);
    return true;
  }

  function touchVisit() {
    var me = currentUserRaw();
    if (!me) return false;
    me.visitCount = (me.visitCount || 0) + 1;
    persist(true);
    return true;
  }

  /* ============================================================
     公开接口：动态（时间流 / 详情 / 发布 / 互动）
     ============================================================ */

  async function listPosts(opts) {
    opts = opts || {};
    var db = loadDb();
    var t = now();
    var scope = opts.scope || 'all';
    var sort = opts.sort === 'hot' ? 'hot' : 'latest';
    var page = Math.max(1, parseInt(opts.page, 10) || 1);
    var size = Math.max(1, Math.min(50, parseInt(opts.size, 10) || 6));
    var viewerId = resolveViewerId(db, opts.viewerId);
    var viewer = viewerId ? findUserIn(db, viewerId) : null;
    var admin = isAdminUser(viewer);
    var includeHidden = !!opts.includeHidden && admin;
    var keyword = String(opts.keyword || '').trim().toLowerCase();
    var topic = String(opts.topic || '').replace(/^#+/, '').trim();

    if (scope === 'following' || scope === 'favorites') {
      if (!viewerId) return { ok: true, items: [], total: 0, hasMore: false, page: page, size: size };
    }

    var followingSet = {};
    if (scope === 'following') {
      db.follows.forEach(function (f) { if (f.followerId === viewerId) followingSet[f.followeeId] = true; });
    }

    var list = db.posts.filter(function (p) {
      if (p.status === 'taken_down' && !includeHidden) return false;
      if (!includeHidden && !canViewPostIn(db, p, viewerId)) return false;
      if (includeHidden && p.status !== 'normal' && p.status !== 'taken_down') return false;
      if (scope === 'following' && !followingSet[p.authorId]) return false;
      if (scope === 'self' && p.authorId !== viewerId) return false;
      if (scope === 'user' && p.authorId !== opts.userId) return false;
      if (scope === 'favorites' && p.favorites.indexOf(viewerId) === -1) return false;
      if (topic && p.topics.indexOf(topic) === -1) return false;
      if (keyword) {
        var author = findUserIn(db, p.authorId);
        var hay = (p.content || '').toLowerCase() + ' ' + (p.topics || []).join(' ').toLowerCase() + ' ' + ((author && author.nickname) || '').toLowerCase();
        if (hay.indexOf(keyword) === -1) return false;
      }
      return true;
    });

    if (sort === 'hot') {
      list.sort(function (a, b) { return hotScore(b, t) - hotScore(a, t) || b.createdAt - a.createdAt; });
    } else {
      list.sort(function (a, b) { return b.createdAt - a.createdAt; });
    }

    var total = list.length;
    var start = (page - 1) * size;
    var slice = list.slice(start, start + size).map(function (p) {
      var item = enrichPost(db, p);
      item.hotScore = Math.round(hotScore(p, t) * 100) / 100;
      return item;
    });

    return { ok: true, items: slice, total: total, hasMore: start + slice.length < total, page: page, size: size };
  }

  async function getPost(id, viewerId) {
    var db = loadDb();
    var post = findPostIn(db, id);
    if (!post) return fail('动态不存在或已被删除');
    var uid = resolveViewerId(db, viewerId);
    var viewer = uid ? findUserIn(db, uid) : null;
    var admin = isAdminUser(viewer);
    if (post.status === 'taken_down' && !admin) return fail('该动态已被管理员下架', { forbidden: true });
    if (!canViewPostIn(db, post, uid)) return fail('无权查看该动态（仅作者或互关好友可见）', { forbidden: true });
    var author = findUserIn(db, post.authorId);
    var item = clone(post);
    item.author = publicUser(author);
    item.comments = post.comments.map(function (c) { return enrichComment(db, c); });
    item.hotScore = Math.round(hotScore(post, now()) * 100) / 100;
    return ok({
      post: item,
      author: publicUser(author),
      liked: !!(viewer && post.likes.indexOf(viewer.id) > -1),
      favorited: !!(viewer && post.favorites.indexOf(viewer.id) > -1),
      canDelete: !!(viewer && (viewer.id === post.authorId || admin)),
      canView: true
    });
  }

  async function createPost(data) {
    data = data || {};
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录后再发布动态');
    var content = String(data.content || '').trim();
    if (content.length > MAX_CONTENT) return fail('正文最多 ' + MAX_CONTENT + ' 字');
    var imgRes = normalizeImages(data.images);
    if (imgRes.error) return fail(imgRes.error);
    var images = imgRes.images;
    if (!content && images.length === 0) return fail('请写点内容或至少上传一张图片');
    var visibility = data.visibility || 'public';
    if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('可见范围不合法');
    var topics = normalizeTopics(data.topics);
    var coverIndex = parseInt(data.coverIndex, 10);
    if (!(coverIndex >= 0 && coverIndex < images.length)) coverIndex = 0;
    var t = now();
    var post = {
      id: genId('p'),
      authorId: me.id,
      content: content,
      images: images,
      coverIndex: coverIndex,
      topics: topics,
      visibility: visibility,
      createdAt: t,
      updatedAt: t,
      likes: [],
      favorites: [],
      reposts: [],
      comments: [],
      status: 'normal'
    };
    db.posts.unshift(post);
    me.lastActiveAt = t;
    if (!persist()) {
      db.posts.shift();
      return fail('本地存储空间不足，请减少图片数量或压缩后再试');
    }
    return ok({ post: enrichPost(db, post) });
  }

  async function updatePost(id, patch) {
    patch = patch || {};
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var post = findPostIn(db, id);
    if (!post) return fail('动态不存在或已被删除');
    if (post.authorId !== me.id) return fail('只能编辑自己发布的动态');
    if (post.status === 'taken_down') return fail('该动态已被管理员下架，暂不可编辑');

    var old = clone(post);
    var content = patch.content !== undefined ? String(patch.content || '').trim() : post.content;
    if (content.length > MAX_CONTENT) return fail('正文最多 ' + MAX_CONTENT + ' 字');
    var images = post.images;
    if (patch.images !== undefined) {
      var imgRes = normalizeImages(patch.images);
      if (imgRes.error) return fail(imgRes.error);
      images = imgRes.images;
    }
    if (!content && images.length === 0) return fail('请写点内容或至少保留一张图片');
    var visibility = patch.visibility !== undefined ? patch.visibility : post.visibility;
    if (VALID_VISIBILITY.indexOf(visibility) === -1) return fail('可见范围不合法');
    var topics = patch.topics !== undefined ? normalizeTopics(patch.topics) : post.topics;
    var coverIndex = patch.coverIndex !== undefined ? parseInt(patch.coverIndex, 10) : post.coverIndex;
    if (!(coverIndex >= 0 && coverIndex < images.length)) coverIndex = 0;

    post.content = content;
    post.images = images;
    post.visibility = visibility;
    post.topics = topics;
    post.coverIndex = coverIndex;
    post.updatedAt = now();
    if (!persist()) {
      Object.assign(post, old);
      return fail('保存失败：本地存储空间不足');
    }
    return ok({ post: enrichPost(db, post) });
  }

  async function deletePost(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var idx = -1;
    for (var i = 0; i < db.posts.length; i++) if (db.posts[i].id === id) { idx = i; break; }
    if (idx === -1) return fail('动态不存在或已被删除');
    var post = db.posts[idx];
    if (post.authorId !== me.id && !isAdminUser(me)) return fail('只能删除自己的动态');
    db.posts.splice(idx, 1);
    persist();
    return ok({ id: id });
  }

  async function toggleLike(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能点赞');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
    var i = post.likes.indexOf(me.id);
    var liked;
    if (i > -1) { post.likes.splice(i, 1); liked = false; }
    else { post.likes.push(me.id); liked = true; }
    persist();
    return ok({ liked: liked, likeCount: post.likes.length });
  }

  async function toggleFavorite(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能收藏');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
    var i = post.favorites.indexOf(me.id);
    var favorited;
    if (i > -1) { post.favorites.splice(i, 1); favorited = false; }
    else { post.favorites.push(me.id); favorited = true; }
    persist();
    return ok({ favorited: favorited, favoriteCount: post.favorites.length });
  }

  async function repost(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能转发');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权操作该动态');
    var idx = -1;
    for (var i = 0; i < post.reposts.length; i++) if (post.reposts[i].userId === me.id) { idx = i; break; }
    var reposted;
    if (idx > -1) { post.reposts.splice(idx, 1); reposted = false; }
    else { post.reposts.push({ userId: me.id, createdAt: now() }); reposted = true; }
    persist();
    return ok({ reposted: reposted, repostCount: post.reposts.length });
  }

  async function addComment(id, content, image) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能评论');
    var post = findPostIn(db, id);
    if (!post || post.status !== 'normal') return fail('动态不存在或已下架');
    if (!canViewPostIn(db, post, me.id)) return fail('无权评论该动态');
    var text = String(content || '').trim();
    var img = typeof image === 'string' ? image : '';
    if (text.length > MAX_COMMENT) return fail('评论最多 ' + MAX_COMMENT + ' 字');
    if (text.length > 150 && img) return fail('带图评论的文字请控制在 150 字以内');
    if (img) {
      if (!IMAGE_SRC_RE.test(img)) return fail('评论图片地址不合法');
      if (img.length > 1.5 * 1024 * 1024) return fail('评论图片体积过大，请更换一张');
    }
    if (!text && !img) return fail('评论内容不能为空');
    var comment = { id: genId('c'), authorId: me.id, content: text, image: img, createdAt: now() };
    post.comments.push(comment);
    if (!persist()) {
      post.comments.pop();
      return fail('评论失败：本地存储空间不足');
    }
    return ok({ comment: enrichComment(db, comment), commentCount: post.comments.length });
  }

  async function deleteComment(postId, commentId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var post = findPostIn(db, postId);
    if (!post) return fail('动态不存在或已被删除');
    var idx = -1;
    for (var i = 0; i < post.comments.length; i++) if (post.comments[i].id === commentId) { idx = i; break; }
    if (idx === -1) return fail('评论不存在或已被删除');
    var c = post.comments[idx];
    if (c.authorId !== me.id && post.authorId !== me.id && !isAdminUser(me)) return fail('无权删除这条评论');
    post.comments.splice(idx, 1);
    persist();
    return ok({ commentCount: post.comments.length });
  }

  /* ============================================================
     公开接口：社交关系
     ============================================================ */

  async function follow(targetId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('登录后才能关注');
    if (!targetId || targetId === me.id) return fail('不能关注自己');
    var target = findUserIn(db, targetId);
    if (!target) return fail('用户不存在');
    if (!isFollowRow(db, me.id, targetId)) {
      db.follows.push({ followerId: me.id, followeeId: targetId, createdAt: now() });
      persist();
    }
    return ok({ following: true });
  }

  async function unfollow(targetId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var before = db.follows.length;
    db.follows = db.follows.filter(function (f) { return !(f.followerId === me.id && f.followeeId === targetId); });
    if (db.follows.length !== before) persist();
    return ok({ following: false });
  }

  function isFollowing(targetId, viewerId) {
    var db = loadDb();
    var uid = resolveViewerId(db, viewerId);
    if (!uid) return false;
    return isFollowRow(db, uid, targetId);
  }

  async function getFollowStats(userId) {
    var db = loadDb();
    var following = 0, followers = 0;
    db.follows.forEach(function (f) {
      if (f.followerId === userId) following++;
      if (f.followeeId === userId) followers++;
    });
    var uid = resolveViewerId(db, undefined);
    return ok({
      following: following,
      followers: followers,
      isFollowing: !!(uid && isFollowRow(db, uid, userId)),
      isMutual: !!(uid && isMutualIn(db, uid, userId))
    });
  }

  function getFollowers(userId) {
    var db = loadDb();
    var items = [];
    db.follows.forEach(function (f) {
      if (f.followeeId === userId) {
        var u = findUserIn(db, f.followerId);
        if (u) items.push(publicUser(u));
      }
    });
    return Promise.resolve(ok({ items: items, total: items.length }));
  }

  function getFollowing(userId) {
    var db = loadDb();
    var items = [];
    db.follows.forEach(function (f) {
      if (f.followerId === userId) {
        var u = findUserIn(db, f.followeeId);
        if (u) items.push(publicUser(u));
      }
    });
    return Promise.resolve(ok({ items: items, total: items.length }));
  }

  async function getRecommendedUsers(limit) {
    limit = Math.max(1, parseInt(limit, 10) || 3);
    var db = loadDb();
    var uid = resolveViewerId(db, undefined);
    var followerCount = {};
    var followingCount = {};
    db.follows.forEach(function (f) {
      followerCount[f.followeeId] = (followerCount[f.followeeId] || 0) + 1;
      followingCount[f.followerId] = (followingCount[f.followerId] || 0) + 1;
    });
    var myFollowing = {};
    if (uid) db.follows.forEach(function (f) { if (f.followerId === uid) myFollowing[f.followeeId] = true; });
    var candidates = db.users.filter(function (u) {
      if (u.role === 'admin') return false;
      if (uid && u.id === uid) return false;
      if (uid && myFollowing[u.id]) return false;
      return true;
    }).map(function (u) {
      var mutual = 0;
      if (uid) {
        db.follows.forEach(function (f) {
          if (f.followerId === uid && f.followeeId !== u.id) {
            var pair = db.follows.filter(function (x) { return x.followerId === u.id && x.followeeId === f.followeeId; });
            if (pair.length) mutual++;
          }
        });
      }
      return {
        user: u,
        mutual: mutual,
        score: mutual * 10 + (followerCount[u.id] || 0) * 2 + (u.role === 'admin' ? 0 : 1)
      };
    }).sort(function (a, b) { return b.score - a.score; }).slice(0, limit);

    var items = candidates.map(function (c) {
      var u = publicUser(c.user);
      u.followerCount = followerCount[c.user.id] || 0;
      u.reason = c.mutual > 0 ? (c.mutual + ' 位共同关注') : (u.followerCount > 0 ? (u.followerCount + ' 人关注') : '新加入荔园圈');
      return u;
    });
    return ok({ items: items });
  }

  /* ============================================================
     公开接口：搜索 / 话题 / 签到 / 统计
     ============================================================ */

  async function search(keyword, opts) {
    opts = opts || {};
    var kw = String(keyword || '').trim();
    var db = loadDb();
    var viewerId = resolveViewerId(db, opts.viewerId);
    var postsRes = await listPosts({ scope: 'all', keyword: kw, sort: opts.sort || 'latest', page: opts.page || 1, size: opts.size || 10, viewerId: viewerId });
    var lower = kw.toLowerCase();
    var users = db.users.filter(function (u) {
      if (u.role === 'admin') return false;
      if (!lower) return false;
      return u.nickname.toLowerCase().indexOf(lower) > -1 || (u.bio || '').toLowerCase().indexOf(lower) > -1 || (u.tags || []).join(' ').toLowerCase().indexOf(lower) > -1;
    }).slice(0, 10).map(publicUser);
    var topicMap = {};
    db.posts.forEach(function (p) {
      if (p.status !== 'normal' || p.visibility !== 'public') return;
      (p.topics || []).forEach(function (t) {
        if (lower && t.toLowerCase().indexOf(lower) === -1) return;
        topicMap[t] = (topicMap[t] || 0) + 1;
      });
    });
    var topics = Object.keys(topicMap).map(function (t) { return { topic: t, count: topicMap[t] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 8);
    return ok({ posts: postsRes, users: users, topics: topics });
  }

  async function getHotTopics(limit) {
    limit = Math.max(1, parseInt(limit, 10) || 6);
    var db = loadDb();
    var map = {};
    db.posts.forEach(function (p) {
      if (p.status !== 'normal' || p.visibility !== 'public') return;
      (p.topics || []).forEach(function (t) { map[t] = (map[t] || 0) + 1; });
    });
    var items = Object.keys(map).map(function (t) { return { topic: t, count: map[t] }; })
      .sort(function (a, b) { return b.count - a.count || a.topic.localeCompare(b.topic, 'zh'); })
      .slice(0, limit);
    return ok({ items: items });
  }

  /* ---------- 签到 ---------- */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function dateFromKey(key) {
    var parts = String(key).split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }
  function shiftDayKey(key, delta) {
    var d = dateFromKey(key);
    d.setDate(d.getDate() + delta);
    return dayKey(d);
  }
  function calcCheckinStats(dates, todayKey) {
    var set = {};
    (dates || []).forEach(function (k) { set[k] = true; });
    var checkedToday = !!set[todayKey];
    var streak = 0;
    var cursor = checkedToday ? todayKey : shiftDayKey(todayKey, -1);
    while (set[cursor]) { streak++; cursor = shiftDayKey(cursor, -1); }
    var total = (dates || []).length;
    var longest = 0, run = 0, prev = null;
    (dates || []).slice().sort().forEach(function (k) {
      if (prev && shiftDayKey(prev, 1) === k) run++;
      else run = 1;
      if (run > longest) longest = run;
      prev = k;
    });
    return { checkedToday: checkedToday, streak: streak, total: total, longest: longest };
  }

  async function checkin(userId) {
    var db = loadDb();
    var uid; var me = null;
    if (userId) {
      uid = userId;
      if (!findUserIn(db, uid)) return fail('用户不存在');
    } else {
      me = currentUserRaw();
      if (!me) return fail('登录后才能签到');
      uid = me.id;
    }
    var today = dayKey(new Date());
    db.checkins[uid] = db.checkins[uid] || [];
    var already = db.checkins[uid].indexOf(today) > -1;
    if (!already) {
      db.checkins[uid].push(today);
      db.checkins[uid].sort();
      if (me) me.lastActiveAt = now();
      persist();
    }
    var stats = calcCheckinStats(db.checkins[uid], today);
    return ok(Object.assign({ already: already, today: today }, stats));
  }

  async function getCheckin(userId) {
    var db = loadDb();
    var uid;
    if (userId) uid = userId;
    else {
      var sid = sessionUserId();
      uid = sid || null;
    }
    var today = dayKey(new Date());
    var dates = (uid && db.checkins[uid]) ? db.checkins[uid].slice() : [];
    var stats = calcCheckinStats(dates, today);
    var set = {};
    dates.forEach(function (k) { set[k] = true; });
    var calendar = [];
    for (var i = 27; i >= 0; i--) {
      var key = shiftDayKey(today, -i);
      var d = dateFromKey(key);
      calendar.push({ date: key, day: d.getDate(), checked: !!set[key], isToday: key === today });
    }
    return ok(Object.assign({ calendar: calendar, today: today }, stats));
  }

  /* ---------- 管理员：统计 / 下架 ---------- */
  async function adminStats() {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可查看');
    var t = now();
    var weekAgo = t - 7 * DAY_MS;
    var startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    var stats = {
      users: 0, bannedUsers: 0, activeUsers: 0,
      posts: 0, hiddenPosts: 0, todayPosts: 0,
      comments: 0, likes: 0, favorites: 0, reposts: 0,
      checkins: 0, topics: 0
    };
    db.users.forEach(function (u) {
      if (u.role === 'admin') return;
      stats.users++;
      if (u.banned && u.banned.active && (!u.banned.until || u.banned.until > t)) stats.bannedUsers++;
      if ((u.lastActiveAt || 0) >= weekAgo) stats.activeUsers++;
    });
    var topicSet = {};
    db.posts.forEach(function (p) {
      if (p.status === 'taken_down') stats.hiddenPosts++;
      else stats.posts++;
      if (p.createdAt >= startOfToday.getTime()) stats.todayPosts++;
      stats.comments += p.comments.length;
      stats.likes += p.likes.length;
      stats.favorites += p.favorites.length;
      stats.reposts += p.reposts.length;
      p.topics.forEach(function (tp) { topicSet[tp] = true; });
    });
    stats.topics = Object.keys(topicSet).length;
    Object.keys(db.checkins).forEach(function (uid) {
      stats.checkins += (db.checkins[uid] || []).length;
    });
    var latestUsers = db.users.slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).slice(0, 5).map(publicUser);
    var latestPosts = db.posts.slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).slice(0, 5).map(function (p) { return enrichPost(db, p); });
    return ok({ stats: stats, latestUsers: latestUsers, latestPosts: latestPosts });
  }

  async function takeDownPost(id, reason) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可下架动态');
    var post = findPostIn(db, id);
    if (!post) return fail('动态不存在');
    post.status = 'taken_down';
    post.takedownReason = String(reason || '违反社区规范').slice(0, 60);
    persist();
    return ok({ post: enrichPost(db, post) });
  }

  async function restorePost(id) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可恢复动态');
    var post = findPostIn(db, id);
    if (!post) return fail('动态不存在');
    post.status = 'normal';
    delete post.takedownReason;
    persist();
    return ok({ post: enrichPost(db, post) });
  }

  /* ---------- 草稿（publish.html 使用） ---------- */
  function saveDraft(uid, draft) {
    if (!uid) return false;
    try { localStorage.setItem(KEYS.DRAFT_PREFIX + uid, JSON.stringify(draft || {})); return true; }
    catch (e) { return false; }
  }
  function getDraft(uid) {
    if (!uid) return null;
    try {
      var raw = localStorage.getItem(KEYS.DRAFT_PREFIX + uid);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function clearDraft(uid) {
    if (!uid) return;
    try { localStorage.removeItem(KEYS.DRAFT_PREFIX + uid); } catch (e) { /* ignore */ }
  }

  /* ---------- 重置演示数据 ---------- */
  function resetDemo() {
    _db = buildSeedDb();
    try {
      localStorage.setItem(KEYS.DB, JSON.stringify(_db));
      localStorage.removeItem(KEYS.SEEN);
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf(KEYS.DRAFT_PREFIX) === 0) localStorage.removeItem(k);
      }
    } catch (e) { console.warn('[SY.store] resetDemo 写入失败', e); }
    var sid = sessionUserId();
    if (sid && !findUserIn(_db, sid)) clearSessionStorage();
    emit('auth', { user: currentUser() });
    emit('change');
    return ok();
  }

  /* ============================================================
     导出
     ============================================================ */
  window.SY.store = {
    /* 存储键（只读参考） */
    KEYS: KEYS,

    /* 事件 */
    on: onPublic,
    off: offPublic,

    /* 账号 */
    register: register,
    login: login,
    logout: logout,
    currentUser: currentUser,
    updateProfile: updateProfile,
    changePassword: changePassword,
    resetPasswordByStudentId: resetPasswordByStudentId,
    getUser: getUser,
    listUsers: listUsers,
    banUser: banUser,
    unbanUser: unbanUser,
    resetUserProfile: resetUserProfile,
    touchActive: touchActive,
    touchVisit: touchVisit,

    /* 动态 */
    listPosts: listPosts,
    getPost: getPost,
    createPost: createPost,
    updatePost: updatePost,
    deletePost: deletePost,
    toggleLike: toggleLike,
    toggleFavorite: toggleFavorite,
    repost: repost,
    addComment: addComment,
    deleteComment: deleteComment,

    /* 社交 */
    follow: follow,
    unfollow: unfollow,
    isFollowing: isFollowing,
    getFollowStats: getFollowStats,
    getFollowers: getFollowers,
    getFollowing: getFollowing,
    getRecommendedUsers: getRecommendedUsers,

    /* 搜索 / 话题 / 签到 / 统计 */
    search: search,
    getHotTopics: getHotTopics,
    checkin: checkin,
    getCheckin: getCheckin,
    adminStats: adminStats,
    takeDownPost: takeDownPost,
    restorePost: restorePost,

    /* 草稿与重置 */
    saveDraft: saveDraft,
    getDraft: getDraft,
    clearDraft: clearDraft,
    resetDemo: resetDemo
  };
})();