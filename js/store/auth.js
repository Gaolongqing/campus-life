/* ============================================================
   荔园圈 · 数据层 · 账号与资料（js/store/auth.js）
   负责人：高龙青（A）｜ 公共层，仅 A 维护，其他成员只读调用
   说明：只向 SY.store 挂载本领域接口，对外 API 名称与行为保持不变；
        内部共享函数由 js/store/core.js 提供。
   ============================================================ */

(function () {
  'use strict';

  var core = window.SY._storeCore;
  var store = window.SY.store;
  var KEYS = core.KEYS, VALID_VISIBILITY = core.VALID_VISIBILITY, MAX_CONTENT = core.MAX_CONTENT,
      MAX_IMAGES = core.MAX_IMAGES, MAX_TOPICS = core.MAX_TOPICS, MAX_COMMENT = core.MAX_COMMENT,
      MAX_LOGIN_FAIL = core.MAX_LOGIN_FAIL, LOCK_MS = core.LOCK_MS, IMAGE_SRC_RE = core.IMAGE_SRC_RE,
      DAY_MS = core.DAY_MS, now = core.now, clone = core.clone, genId = core.genId, ok = core.ok,
      fail = core.fail, emit = core.emit, hashPassword = core.hashPassword, genSalt = core.genSalt,
      loadDb = core.loadDb, persist = core.persist, resetDb = core.resetDb, findUserIn = core.findUserIn,
      findPostIn = core.findPostIn, publicUser = core.publicUser, readSession = core.readSession,
      writeSession = core.writeSession, clearSessionStorage = core.clearSessionStorage,
      sessionUserId = core.sessionUserId, currentUserRaw = core.currentUserRaw, currentUser = core.currentUser,
      validateStudentId = core.validateStudentId, validatePassword = core.validatePassword,
      validateNickname = core.validateNickname, normalizeTopics = core.normalizeTopics,
      normalizeImages = core.normalizeImages, normalizeTags = core.normalizeTags,
      protectedAccount = core.protectedAccount, isFollowRow = core.isFollowRow, isMutualIn = core.isMutualIn,
      isAdminUser = core.isAdminUser, canViewPostIn = core.canViewPostIn, hotScore = core.hotScore,
      enrichPost = core.enrichPost, enrichComment = core.enrichComment, resolveViewerId = core.resolveViewerId;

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

  /* 挂载到 SY.store */
  store.register = register;
  store.login = login;
  store.logout = logout;
  store.currentUser = currentUser;
  store.updateProfile = updateProfile;
  store.changePassword = changePassword;
  store.resetPasswordByStudentId = resetPasswordByStudentId;
  store.getUser = getUser;
  store.listUsers = listUsers;
  store.banUser = banUser;
  store.unbanUser = unbanUser;
  store.resetUserProfile = resetUserProfile;
  store.touchActive = touchActive;
  store.touchVisit = touchVisit;
})();
