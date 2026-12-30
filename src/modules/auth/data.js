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
    if (db.users[i].id !== exceptId && db.users[i].nickname.toLowerCase() === lower) return 'This nickname is already taken';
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
  if (bio.length > 120) return fail('Bio must be at most 120 characters');
  if (data.avatar !== undefined && data.avatar !== null && data.avatar !== '' && typeof data.avatar !== 'string') return fail('Invalid avatar URL');
  let avatar = '';
  if (typeof data.avatar === 'string' && data.avatar) {
    if (data.avatar.length > 1.5 * 1024 * 1024) return fail('Avatar is too large; please choose another image');
    try { avatar = normalizeImageSrc(data.avatar); } catch { return fail('Invalid avatar URL'); }
  }
  const salt = genSalt();
  const hash = await hashPassword(salt, pwd);
  let result;
  try {
    result = await mutate(function (db) {
      const nicknameError = validateNickname(nickname, db, null);
      if (nicknameError) return fail(nicknameError);
      for (let i = 0; i < db.users.length; i++) {
        if (db.users[i].studentId.toLowerCase() === sid.toLowerCase()) return fail('This student ID is already registered — please log in');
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
    return fail('Not enough local storage; registration failed');
  }
  if (!result.ok) return result;
  const session = result.session;
  delete result.session;
  if (sessionEpoch() === startEpoch) {
    if (!writeSession(session)) return fail('Account created, but the session could not be saved — please log in');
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
  if (!sid) return fail('Please enter your student ID');
  if (!pwd) return fail('Please enter your password');
  const currentDb = await prepareRead();
  const existing = currentDb.users.find(function (u) { return u.studentId.toLowerCase() === sid.toLowerCase(); });
  if (!existing) return fail('Incorrect student ID or password');
  let t = now();
  if (existing.loginFail && existing.loginFail.lockedUntil > t) {
    const mins = Math.ceil((existing.loginFail.lockedUntil - t) / 60000);
    return fail('Too many failed attempts. The account is temporarily locked; please try again in ' + mins + ' minutes', { lockedUntil: existing.loginFail.lockedUntil });
  }
  if (isUserBanned(existing, t)) return fail('Account banned: ' + (existing.banned.reason || 'violation of community guidelines'), { banned: true });
  const hash = await hashPassword(existing.salt, pwd);
  let result;
  try {
    result = await mutate(function (db, ctx) {
      const user = db.users.find(function (u) { return u.studentId.toLowerCase() === sid.toLowerCase(); });
      if (!user) return fail('Incorrect student ID or password');
      t = now();
      if (user.loginFail && user.loginFail.lockedUntil > t) {
        const mins = Math.ceil((user.loginFail.lockedUntil - t) / 60000);
        return fail('Too many failed attempts. The account is temporarily locked; please try again in ' + mins + ' minutes', { lockedUntil: user.loginFail.lockedUntil });
      }
      if (isUserBanned(user, t)) return fail('Account banned: ' + (user.banned.reason || 'violation of community guidelines'), { banned: true });
      if (user.salt !== existing.salt || hash !== user.passwordHash) {
        ctx.forceCommit();
        user.loginFail = user.loginFail || { count: 0, lockedUntil: 0 };
        user.loginFail.count = (user.loginFail.count || 0) + 1;
        if (user.loginFail.count >= MAX_LOGIN_FAIL) {
          user.loginFail.count = 0;
          user.loginFail.lockedUntil = t + LOCK_MS;
          return fail('Five failed attempts in a row. The account is locked for 5 minutes', { lockedUntil: user.loginFail.lockedUntil });
        }
        return fail('Incorrect student ID or password (' + (MAX_LOGIN_FAIL - user.loginFail.count) + ' attempts left)');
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
    return fail('Failed to save the session, please try again later');
  }
  if (!result.ok) {
    if (result.lockedUntil) emit('change', { source: 'local', reason: 'login-lock' });
    return result;
  }
  const session = result.session;
  delete result.session;
  if (sessionEpoch() === startEpoch) {
    if (!writeSession(session)) return fail('Failed to save the session. Please free up browser storage and try again');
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
      if (!me) return fail('Please log in first');
      const next = {};
      if (patch.nickname !== undefined) {
        const nickname = String(patch.nickname || '').trim();
        const err = validateNickname(nickname, db, me.id);
        if (err) return fail(err);
        next.nickname = nickname;
      }
      if (patch.avatar !== undefined) {
        if (patch.avatar !== null && typeof patch.avatar !== 'string') return fail('Invalid avatar URL');
        const raw = String(patch.avatar || '');
        if (raw.length > 1.5 * 1024 * 1024) return fail('Avatar is too large; please choose another image');
        try { next.avatar = raw ? normalizeImageSrc(raw) : ''; } catch { return fail('Invalid avatar URL'); }
      }
      if (patch.bio !== undefined) {
        const bio = String(patch.bio || '').trim();
        if (bio.length > 120) return fail('Bio must be at most 120 characters');
        next.bio = bio;
      }
      if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
      Object.assign(me, next);
      return ok({ user: publicUser(me) });
    }, { reason: 'profile' });
  } catch {
    return fail('Save failed, please try again later');
  }
  if (result.ok) emit('auth', { user: result.user, source: 'local', reason: 'profile' });
  return result;
}

async function changePassword(oldPassword, newPassword) {
  const startEpoch = sessionEpoch();
  const prevSession = core.readSession();
  const db = await prepareRead();
  const me = currentUserRaw(db);
  if (!me) return fail('Please log in first');
  if (!oldPassword) return fail('Please enter your current password');
  const err = validatePassword(String(newPassword || ''));
  if (err) return fail(err);
  const oldHash = await hashPassword(me.salt, String(oldPassword));
  if (oldHash !== me.passwordHash) return fail('Current password is incorrect');
  const salt = genSalt();
  const nextHash = await hashPassword(salt, String(newPassword));
  let nextSession = null;
  try {
    return await mutate(function (draft) {
      if (sessionEpoch() !== startEpoch) return fail('Your session changed, please try again');
      const user = currentUserRaw(draft);
      if (!user) return fail('Please log in first');
      if (user.id !== me.id || user.salt !== me.salt || oldHash !== user.passwordHash) return fail('Current password is incorrect');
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
    return fail('Save failed, please try again later');
  }
}

async function resetPasswordByStudentId(studentId, newPassword) {
  const sid = String(studentId || '').trim();
  if (!sid) return fail('Please enter your student ID');
  const err = validatePassword(String(newPassword || ''));
  if (err) return fail(err);
  const salt = genSalt();
  const nextHash = await hashPassword(salt, String(newPassword));
  try {
    return await mutate(function (db) {
      const user = db.users.find(function (u) { return u.studentId.toLowerCase() === sid.toLowerCase(); });
      if (!user) return fail('No account found for this student ID');
      if (user.role === 'admin') return fail('Administrator accounts cannot reset their password this way');
      const t = now();
      if (isUserBanned(user, t)) return fail('This account is banned and cannot reset its password');
      user.salt = salt;
      user.passwordHash = nextHash;
      user.loginFail = { count: 0, lockedUntil: 0 };
      user.sessionRevokedAt = Math.max(t + 1, (user.sessionRevokedAt || 0) + 1);
      return ok({ user: publicUser(user) });
    }, { reason: 'password-reset' });
  } catch {
    return fail('Save failed, please try again later');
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
    if (!user) return fail('User not found');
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
