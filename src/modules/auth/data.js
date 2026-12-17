/* ============================================================
   荔园圈 · auth 模块 · 数据层（src/modules/auth/data.js）
   负责人：何宇迪（B）｜ 本领域接口由模块负责人维护；公共核心 src/core 只读调用
   说明：导出本领域接口，由 src/core/index.js 统一装配到 store；对外 API 名称与行为保持不变；
        内部共享能力由 src/core/store-core.js 提供；持久化统一走 core.persist（IndexedDB 优先）。
   ============================================================ */

import { core } from '../../core/store-core.js';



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
    if (!await persist(true)) {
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
        await persist(true);
        emit('change');
        return fail('连续输错 5 次，账号已冻结 5 分钟', { lockedUntil: user.loginFail.lockedUntil });
      }
      await persist(true);
      return fail('学号或密码不正确（还可尝试 ' + (MAX_LOGIN_FAIL - user.loginFail.count) + ' 次）');
    }
    /* 登录成功 */
    user.loginFail = { count: 0, lockedUntil: 0 };
    if (user.banned && user.banned.active && user.banned.until && user.banned.until <= t) user.banned = null;
    user.lastActiveAt = t;
    user.visitCount = (user.visitCount || 0) + 1;
    writeSession({ userId: user.id, loginAt: t, remember: !!data.remember });
    await persist(true);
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
    /* 先全部校验到局部变量，任一失败不修改内存状态 */
    var next = {};
    if (patch.nickname !== undefined) {
      var nickname = String(patch.nickname || '').trim();
      var err = validateNickname(nickname, db, me.id);
      if (err) return fail(err);
      next.nickname = nickname;
    }
    if (patch.avatar !== undefined) {
      var avatar = String(patch.avatar || '');
      if (avatar && !IMAGE_SRC_RE.test(avatar)) return fail('头像地址不合法');
      if (avatar.length > 1.5 * 1024 * 1024) return fail('头像体积过大，请更换一张图片');
      next.avatar = avatar;
    }
    if (patch.bio !== undefined) {
      var bio = String(patch.bio || '').trim();
      if (bio.length > 120) return fail('个性签名最多 120 字');
      next.bio = bio;
    }
    if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
    var old = { nickname: me.nickname, avatar: me.avatar, bio: me.bio, tags: (me.tags || []).slice() };
    Object.assign(me, next);
    if (!await persist()) {
      me.nickname = old.nickname;
      me.avatar = old.avatar;
      me.bio = old.bio;
      me.tags = old.tags;
      return fail('保存失败，请稍后重试');
    }
    emit('auth', { user: publicUser(me) });
    return ok({ user: publicUser(me) });
  }

  async function changePassword(oldPassword, newPassword) {
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    if (!oldPassword) return fail('请输入当前密码');
    var err = validatePassword(String(newPassword || ''));
    if (err) return fail(err);
    var oldHash = await hashPassword(me.salt, String(oldPassword));
    if (oldHash !== me.passwordHash) return fail('当前密码不正确');
    var prevSalt = me.salt, prevHash = me.passwordHash;
    var salt = genSalt();
    var nextHash = await hashPassword(salt, String(newPassword));
    me.salt = salt;
    me.passwordHash = nextHash;
    if (!await persist()) {
      me.salt = prevSalt;
      me.passwordHash = prevHash;
      return fail('保存失败，请稍后重试');
    }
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
    var prev = { salt: user.salt, hash: user.passwordHash, loginFail: user.loginFail };
    var salt = genSalt();
    var nextHash = await hashPassword(salt, String(newPassword));
    user.salt = salt;
    user.passwordHash = nextHash;
    user.loginFail = { count: 0, lockedUntil: 0 };
    if (!await persist()) {
      user.salt = prev.salt;
      user.passwordHash = prev.hash;
      user.loginFail = prev.loginFail;
      return fail('保存失败，请稍后重试');
    }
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
    var prev = target.banned;
    var until = 0;
    if (days && Number(days) > 0) until = now() + Number(days) * DAY_MS;
    target.banned = { active: true, reason: String(reason || '违反社区规范').slice(0, 60), until: until };
    if (!await persist()) {
      target.banned = prev;
      return fail('保存失败，请稍后重试');
    }
    return ok({ user: publicUser(target) });
  }

  async function unbanUser(userId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可执行此操作');
    var target = findUserIn(db, userId);
    if (!target) return fail('用户不存在');
    var prev = target.banned;
    target.banned = null;
    if (!await persist()) {
      target.banned = prev;
      return fail('保存失败，请稍后重试');
    }
    return ok({ user: publicUser(target) });
  }

  async function resetUserProfile(userId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!isAdminUser(me)) return fail('无权限：仅管理员可执行此操作');
    var target = findUserIn(db, userId);
    if (!target) return fail('用户不存在');
    if (protectedAccount(target)) return fail('不能重置管理员资料');
    var prev = { avatar: target.avatar, bio: target.bio, tags: (target.tags || []).slice() };
    target.avatar = '';
    target.bio = '';
    target.tags = [];
    if (!await persist()) {
      target.avatar = prev.avatar;
      target.bio = prev.bio;
      target.tags = prev.tags;
      return fail('保存失败，请稍后重试');
    }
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

  /* 为被访问的用户累计访问量（user.html 进入时调用；游客也可调用） */
  async function visitUser(targetId) {
    var db = loadDb();
    if (!targetId) return fail('缺少被访问用户 ID');
    var target = findUserIn(db, targetId);
    if (!target) return fail('用户不存在');
    var prev = target.visitCount || 0;
    target.visitCount = prev + 1;
    if (!await persist()) {
      target.visitCount = prev;
      return fail('保存失败，请稍后重试');
    }
    return ok({ visitCount: target.visitCount });
  }

export { register, login, logout, currentUser, updateProfile, changePassword, resetPasswordByStudentId, getUser, listUsers, banUser, unbanUser, resetUserProfile, touchActive, touchVisit, visitUser };
