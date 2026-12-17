/* ============================================================
   荔园圈 · social 模块 · 数据层（src/modules/social/data.js）
   负责人：邓文锐（D）｜ 本领域接口由模块负责人维护；公共核心 src/core 只读调用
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
      if (!await persist()) {
        db.follows.pop();
        return fail('保存失败：本地存储空间不足');
      }
    }
    return ok({ following: true });
  }

  async function unfollow(targetId) {
    var db = loadDb();
    var me = currentUserRaw();
    if (!me) return fail('请先登录');
    var before = db.follows;
    var next = before.filter(function (f) { return !(f.followerId === me.id && f.followeeId === targetId); });
    if (next.length !== before.length) {
      db.follows = next;
      if (!await persist()) {
        db.follows = before;
        return fail('保存失败：本地存储空间不足');
      }
    }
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

export { follow, unfollow, isFollowing, getFollowStats, getFollowers, getFollowing, getRecommendedUsers };
