/* ============================================================
   荔园圈 · auth 模块 · 数据层（src/modules/auth/data.js）
   所有写操作通过 core.mutate 在最新草稿上提交，不手工回滚内存对象。
   ============================================================ */

import { core } from '../../core/store-core.js';
import { hashPassword, genSalt } from './password.js';
import { validateStudentId, validatePassword, validateNicknameFormat } from './rules.js';

const {
  MAX_LOGIN_FAIL, LOCK_MS,
  now, genId, ok, fail, emit,
  prepareRead, mutate, findUserIn, publicUser,
  setPendingActive, clearPendingActive,
  writeSession, clearSessionStorage, broadcastAuth, sessionEpoch, advanceSessionEpoch,
  currentUserRaw, currentUser, isUserBanned,
  normalizeImageSrc, normalizeTags
} = core;

function validateNickname(name, db, exceptId) {
  const formatError = validateNicknameFormat(name);
  if (formatError) return formatError;
  const cleanName = String(name || '').trim();
  const lower = cleanName.toLowerCase();
  for (let i = 0; i < db.users.length; i++) {
    if (db.users[i].id !== exceptId && db.users[i].nickname.toLowerCase() === lower) return '该昵称已被使用';
  }
  return '';
}

async function register(data) {
  data = data || {};
  const startEpoch = sessionEpoch();
  const sid = String(data.studentId || '').trim();
  const pwd = String(data.password || '');
  const nickname = String(data.nickname || '').trim();
  const bio = String(data.bio || '').trim();
  let err = validateStudentId(sid, true);
  if (err) return fail(err);
  err = validatePassword(pwd);
  if (err) return fail(err);
  if (bio.length > 120) return fail('个性签名最多 120 字');
  if (data.avatar !== undefined && data.avatar !== null && data.avatar !== '' && typeof data.avatar !== 'string') return fail('头像地址不合法');
  let avatar = '';
  if (typeof data.avatar === 'string' && data.avatar) {
    if (data.avatar.length > 1.5 * 1024 * 1024) return fail('头像体积过大，请更换一张图片');
    try { avatar = normalizeImageSrc(data.avatar); } catch { return fail('头像地址不合法'); }
  }
  const salt = genSalt();
  const hash = await hashPassword(salt, pwd);
  let result;
  try {
    result = await mutate(function (db) {
      const nicknameError = validateNickname(nickname, db, null);
      if (nicknameError) return fail(nicknameError);
      for (let i = 0; i < db.users.length; i++) {
        if (db.users[i].studentId.toLowerCase() === sid.toLowerCase()) return fail('该学号已注册，请直接登录');
      }
      const t = now();
      const user = {
        id: genId('u'), studentId: sid, passwordHash: hash, salt: salt,
        nickname: nickname, avatar: avatar, bio: bio,
        tags: normalizeTags(data.tags), role: 'student', createdAt: t, lastActiveAt: t,
        visitCount: 1, banned: null, loginFail: { count: 0, lockedUntil: 0 }
      };
      db.users.push(user);
      return ok({ user: publicUser(user), session: { userId: user.id, loginAt: t, remember: false } });
    }, { reason: 'register' });
  } catch {
    return fail('本地存储空间不足，注册失败');
  }
  if (!result.ok) return result;
  const session = result.session;
  delete result.session;
  if (sessionEpoch() === startEpoch) {
    if (!writeSession(session)) return fail('账号已注册，但登录状态保存失败，请直接登录');
    advanceSessionEpoch();
    broadcastAuth('register', session);
    emit('auth', { user: result.user, source: 'local', reason: 'register' });
  }
  return result;
}

async function login(data) {
  data = data || {};
  const startEpoch = sessionEpoch();
  const sid = String(data.studentId || '').trim();
  const pwd = String(data.password || '');
  if (!sid) return fail('请输入学号');
  if (!pwd) return fail('请输入密码');
  const currentDb = await prepareRead();
  const existing = currentDb.users.find(function (u) { return u.studentId.toLowerCase() === sid.toLowerCase(); });
  if (!existing) return fail('学号或密码不正确');
  let t = now();
  if (existing.loginFail && existing.loginFail.lockedUntil > t) {
    const mins = Math.ceil((existing.loginFail.lockedUntil - t) / 60000);
    return fail('连续输错次数过多，账号已临时冻结，请 ' + mins + ' 分钟后再试', { lockedUntil: existing.loginFail.lockedUntil });
  }
  if (isUserBanned(existing, t)) return fail('账号已被封禁：' + (existing.banned.reason || '违反社区规范'), { banned: true });
  const hash = await hashPassword(existing.salt, pwd);
  let result;
  try {
    result = await mutate(function (db, ctx) {
      const user = db.users.find(function (u) { return u.studentId.toLowerCase() === sid.toLowerCase(); });
      if (!user) return fail('学号或密码不正确');
      t = now();
      if (user.loginFail && user.loginFail.lockedUntil > t) {
        const mins = Math.ceil((user.loginFail.lockedUntil - t) / 60000);
        return fail('连续输错次数过多，账号已临时冻结，请 ' + mins + ' 分钟后再试', { lockedUntil: user.loginFail.lockedUntil });
      }
      if (isUserBanned(user, t)) return fail('账号已被封禁：' + (user.banned.reason || '违反社区规范'), { banned: true });
      if (user.salt !== existing.salt || hash !== user.passwordHash) {
        ctx.forceCommit();
        user.loginFail = user.loginFail || { count: 0, lockedUntil: 0 };
        user.loginFail.count = (user.loginFail.count || 0) + 1;
        if (user.loginFail.count >= MAX_LOGIN_FAIL) {
          user.loginFail.count = 0;
          user.loginFail.lockedUntil = t + LOCK_MS;
          return fail('连续输错 5 次，账号已冻结 5 分钟', { lockedUntil: user.loginFail.lockedUntil });
        }
        return fail('学号或密码不正确（还可尝试 ' + (MAX_LOGIN_FAIL - user.loginFail.count) + ' 次）');
      }
      user.loginFail = { count: 0, lockedUntil: 0 };
      if (user.banned && user.banned.active && !isUserBanned(user, t)) user.banned = null;
      user.lastActiveAt = t;
      user.visitCount = (user.visitCount || 0) + 1;
      const loginAt = Math.max(t, user.sessionRevokedAt || 0);
      return ok({
        user: publicUser(user),
        session: { userId: user.id, loginAt: loginAt, remember: !!data.remember }
      });
    }, { silent: true, reason: 'login' });
  } catch {
    return fail('登录状态保存失败，请稍后重试');
  }
  if (!result.ok) {
    if (result.lockedUntil) emit('change', { source: 'local', reason: 'login-lock' });
    return result;
  }
  const session = result.session;
  delete result.session;
  if (sessionEpoch() === startEpoch) {
    if (!writeSession(session)) return fail('登录状态保存失败，请清理浏览器存储空间后重试');
    advanceSessionEpoch();
    broadcastAuth('login', session);
    emit('auth', { user: result.user, source: 'local', reason: 'login' });
  }
  emit('change', { source: 'local', reason: 'login' });
  return result;
}

function logout() {
  advanceSessionEpoch();
  clearSessionStorage();
  broadcastAuth('logout');
  emit('auth', { user: null, source: 'local', reason: 'logout' });
  emit('change', { source: 'local', reason: 'logout' });
  return ok();
}

async function updateProfile(patch) {
  patch = patch || {};
  let result;
  try {
    result = await mutate(function (db) {
      const me = currentUserRaw(db);
      if (!me) return fail('请先登录');
      const next = {};
      if (patch.nickname !== undefined) {
        const nickname = String(patch.nickname || '').trim();
        const err = validateNickname(nickname, db, me.id);
        if (err) return fail(err);
        next.nickname = nickname;
      }
      if (patch.avatar !== undefined) {
        if (patch.avatar !== null && typeof patch.avatar !== 'string') return fail('头像地址不合法');
        const raw = String(patch.avatar || '');
        if (raw.length > 1.5 * 1024 * 1024) return fail('头像体积过大，请更换一张图片');
        try { next.avatar = raw ? normalizeImageSrc(raw) : ''; } catch { return fail('头像地址不合法'); }
      }
      if (patch.bio !== undefined) {
        const bio = String(patch.bio || '').trim();
        if (bio.length > 120) return fail('个性签名最多 120 字');
        next.bio = bio;
      }
      if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
      Object.assign(me, next);
      return ok({ user: publicUser(me) });
    }, { reason: 'profile' });
  } catch {
    return fail('保存失败，请稍后重试');
  }
  if (result.ok) emit('auth', { user: result.user, source: 'local', reason: 'profile' });
  return result;
}

async function changePassword(oldPassword, newPassword) {
  const startEpoch = sessionEpoch();
  const prevSession = core.readSession();
  const db = await prepareRead();
  const me = currentUserRaw(db);
  if (!me) return fail('请先登录');
  if (!oldPassword) return fail('请输入当前密码');
  const err = validatePassword(String(newPassword || ''));
  if (err) return fail(err);
  const oldHash = await hashPassword(me.salt, String(oldPassword));
  if (oldHash !== me.passwordHash) return fail('当前密码不正确');
  const salt = genSalt();
  const nextHash = await hashPassword(salt, String(newPassword));
  let nextSession = null;
  try {
    return await mutate(function (draft) {
      if (sessionEpoch() !== startEpoch) return fail('登录状态已变化，请重试');
      const user = currentUserRaw(draft);
      if (!user) return fail('请先登录');
      if (user.id !== me.id || user.salt !== me.salt || oldHash !== user.passwordHash) return fail('当前密码不正确');
      const cur = core.readSession() || prevSession;
      const nextLoginAt = Math.max(
        now(),
        cur && Number.isFinite(cur.loginAt) ? cur.loginAt + 1 : 0,
        (user.sessionRevokedAt || 0) + 1
      );
      user.salt = salt;
      user.passwordHash = nextHash;
      user.sessionRevokedAt = nextLoginAt;
      nextSession = { userId: user.id, loginAt: nextLoginAt, remember: !!(cur && cur.remember) };
      return ok();
    }, {
      reason: 'password',
      onCommit: function () {
        if (sessionEpoch() !== startEpoch || !nextSession) return;
        writeSession(nextSession);
        advanceSessionEpoch();
        broadcastAuth('password-change', nextSession);
      }
    });
  } catch {
    return fail('保存失败，请稍后重试');
  }
}

async function resetPasswordByStudentId(studentId, newPassword) {
  const sid = String(studentId || '').trim();
  if (!sid) return fail('请输入学号');
  const err = validatePassword(String(newPassword || ''));
  if (err) return fail(err);
  const salt = genSalt();
  const nextHash = await hashPassword(salt, String(newPassword));
  try {
    return await mutate(function (db) {
      const user = db.users.find(function (u) { return u.studentId.toLowerCase() === sid.toLowerCase(); });
      if (!user) return fail('未找到该学号对应的账号');
      if (user.role === 'admin') return fail('管理员账号不支持自助重置密码');
      const t = now();
      if (isUserBanned(user, t)) return fail('该账号处于封禁期，暂不支持自助重置密码');
      user.salt = salt;
      user.passwordHash = nextHash;
      user.loginFail = { count: 0, lockedUntil: 0 };
      user.sessionRevokedAt = Math.max(t + 1, (user.sessionRevokedAt || 0) + 1);
      return ok({ user: publicUser(user) });
    }, { reason: 'password-reset' });
  } catch {
    return fail('保存失败，请稍后重试');
  }
}

function touchActive() {
  const me = currentUserRaw();
  if (!me) return false;
  const userId = me.id;
  const t = now();
  setPendingActive(userId, t);
  let committed = false;
  mutate(function (db) {
    const user = findUserIn(db, userId);
    if (!user) return fail('用户不存在');
    user.lastActiveAt = Math.max(user.lastActiveAt || 0, t);
    return ok();
  }, {
    silent: true,
    reason: 'active',
    onCommit: function () { committed = true; clearPendingActive(userId, t); }
  }).catch(function () {}).finally(function () {
    if (!committed) clearPendingActive(userId, t);
  });
  return true;
}

export {
  register, login, logout, currentUser, updateProfile, changePassword,
  resetPasswordByStudentId, touchActive
};
