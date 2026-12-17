/* ============================================================
   荔园圈 · 数据层 · 管理与草稿（js/store/admin.js）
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
    var db = resetDb();
    try {
      localStorage.setItem(KEYS.DB, JSON.stringify(db));
      localStorage.removeItem(KEYS.SEEN);
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf(KEYS.DRAFT_PREFIX) === 0) localStorage.removeItem(k);
      }
    } catch (e) { console.warn('[SY.store] resetDemo 写入失败', e); }
    var sid = sessionUserId();
    if (sid && !findUserIn(db, sid)) clearSessionStorage();
    emit('auth', { user: currentUser() });
    emit('change');
    return ok();
  }

  /* 挂载到 SY.store */
  store.adminStats = adminStats;
  store.takeDownPost = takeDownPost;
  store.restorePost = restorePost;
  store.saveDraft = saveDraft;
  store.getDraft = getDraft;
  store.clearDraft = clearDraft;
  store.resetDemo = resetDemo;
})();
