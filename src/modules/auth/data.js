/* ============================================================
   荔园圈 · auth 模块 · 数据层（src/modules/auth/data.js）
   所有写操作通过 core.mutate 在最新草稿上提交，不手工回滚内存对象。
   ============================================================ */

import { core } from '../../core/store-core.js';

const {
  DAY_MS, MAX_LOGIN_FAIL, LOCK_MS,
  now, genId, ok, fail, emit, hashPassword, genSalt,
  prepareRead, mutate, loadDb, findUserIn, publicUser,
  addPendingVisit, setPendingActive, clearPendingActive,
  writeSession, clearSessionStorage, broadcastAuth, sessionEpoch, advanceSessionEpoch,
  currentUserRaw, currentUser, isUserBanned,
  validateStudentId, validatePassword, validateNickname,
  normalizeImageSrc, normalizeTags, protectedAccount, isAdminUser
} = core;

async function register(data) {
  data = data || {};
  const startEpoch = sessionEpoch();
  const sid = String(data.studentId || '').trim();
  const pwd = String(data.password || '');
  const nickname = String(data.nickname || '').trim();
  let err = validateStudentId(sid);
  if (err) return fail(err);
  err = validatePassword(pwd);
  if (err) return fail(err);
  let avatar = '';
  if (typeof data.avatar === 'string' && data.avatar) {
    if (data.avatar.length > 1.5 * 1024 * 1024) return fail('头像体积过大，请更换一张图片');
    try { avatar = normalizeImageSrc(data.avatar); } catch (e) { return fail('头像地址不合法'); }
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
        nickname: nickname, avatar: avatar, bio: String(data.bio || '').trim().slice(0, 120),
        tags: normalizeTags(data.tags), role: 'student', createdAt: t, lastActiveAt: t,
        visitCount: 1, banned: null, loginFail: { count: 0, lockedUntil: 0 }
      };
      db.users.push(user);
      return ok({ user: publicUser(user), session: { userId: user.id, loginAt: t, remember: false } });
    }, { reason: 'register' });
  } catch (e) {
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
      return ok({
        user: publicUser(user),
        session: { userId: user.id, loginAt: t, remember: !!data.remember }
      });
    }, { silent: true, reason: 'login' });
  } catch (e) {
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
  broadcastAuth('logout', null);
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
        const raw = String(patch.avatar || '');
        if (raw.length > 1.5 * 1024 * 1024) return fail('头像体积过大，请更换一张图片');
        try { next.avatar = raw ? normalizeImageSrc(raw) : ''; } catch (e) { return fail('头像地址不合法'); }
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
  } catch (e) {
    return fail('保存失败，请稍后重试');
  }
  if (result.ok) emit('auth', { user: result.user, source: 'local', reason: 'profile' });
  return result;
}

async function changePassword(oldPassword, newPassword) {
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
  try {
    return await mutate(function (draft) {
      const user = currentUserRaw(draft);
      if (!user) return fail('请先登录');
      if (user.salt !== me.salt || oldHash !== user.passwordHash) return fail('当前密码不正确');
      user.salt = salt;
      user.passwordHash = nextHash;
      return ok();
    }, { reason: 'password' });
  } catch (e) {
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
      user.salt = salt;
      user.passwordHash = nextHash;
      user.loginFail = { count: 0, lockedUntil: 0 };
      return ok({ user: publicUser(user) });
    }, { reason: 'password-reset' });
  } catch (e) {
    return fail('保存失败，请稍后重试');
  }
}

function getUser(id) { return publicUser(findUserIn(loadDb(), id)); }

async function listUsers(opts) {
  opts = opts || {};
  const db = await prepareRead();
  if (!isAdminUser(currentUserRaw(db))) return fail('无权限：仅管理员可查看用户列表');
  const kw = String(opts.keyword || '').trim().toLowerCase();
  const items = db.users.map(publicUser).filter(function (u) {
    if (!kw) return true;
    return (u.nickname || '').toLowerCase().indexOf(kw) > -1 ||
      (u.studentId || '').toLowerCase().indexOf(kw) > -1 || u.id.toLowerCase().indexOf(kw) > -1;
  });
  return ok({ items: items, total: items.length });
}

async function banUser(userId, reason, days) {
  try {
    return await mutate(function (db) {
      if (!isAdminUser(currentUserRaw(db))) return fail('无权限：仅管理员可执行此操作');
      const target = findUserIn(db, userId);
      if (!target) return fail('用户不存在');
      if (protectedAccount(target)) return fail('不能封禁管理员账号');
      const t = now();
      const until = days && Number(days) > 0 ? t + Number(days) * DAY_MS : 0;
      target.banned = { active: true, reason: String(reason || '违反社区规范').slice(0, 60), until: until };
      target.sessionRevokedAt = t;
      return ok({ user: publicUser(target) });
    }, { reason: 'ban-user' });
  } catch (e) {
    return fail('保存失败，请稍后重试');
  }
}

async function unbanUser(userId) {
  try {
    return await mutate(function (db) {
      if (!isAdminUser(currentUserRaw(db))) return fail('无权限：仅管理员可执行此操作');
      const target = findUserIn(db, userId);
      if (!target) return fail('用户不存在');
      target.banned = null;
      return ok({ user: publicUser(target) });
    }, { reason: 'unban-user' });
  } catch (e) {
    return fail('保存失败，请稍后重试');
  }
}

async function resetUserProfile(userId) {
  try {
    return await mutate(function (db) {
      if (!isAdminUser(currentUserRaw(db))) return fail('无权限：仅管理员可执行此操作');
      const target = findUserIn(db, userId);
      if (!target) return fail('用户不存在');
      if (protectedAccount(target)) return fail('不能重置管理员资料');
      target.avatar = '';
      target.bio = '';
      target.tags = [];
      return ok({ user: publicUser(target) });
    }, { reason: 'reset-profile' });
  } catch (e) {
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

function touchVisit() {
  const me = currentUserRaw();
  if (!me) return false;
  const userId = me.id;
  addPendingVisit(userId, 1);
  let committed = false;
  mutate(function (db) {
    const user = findUserIn(db, userId);
    if (!user) return fail('用户不存在');
    user.visitCount = (user.visitCount || 0) + 1;
    return ok();
  }, {
    silent: true,
    reason: 'visit',
    onCommit: function () { committed = true; addPendingVisit(userId, -1); }
  }).catch(function () {}).finally(function () {
    if (!committed) addPendingVisit(userId, -1);
  });
  return true;
}

async function visitUser(targetId) {
  try {
    return await mutate(function (db) {
      if (!targetId) return fail('缺少被访问用户 ID');
      const target = findUserIn(db, targetId);
      if (!target) return fail('用户不存在');
      target.visitCount = (target.visitCount || 0) + 1;
      return ok({ visitCount: target.visitCount });
    }, { reason: 'visit-user' });
  } catch (e) {
    return fail('保存失败，请稍后重试');
  }
}

export {
  register, login, logout, currentUser, updateProfile, changePassword,
  resetPasswordByStudentId, getUser, listUsers, banUser, unbanUser,
  resetUserProfile, touchActive, touchVisit, visitUser
};
