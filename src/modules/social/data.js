/* ============================================================
   荔园圈 · social 模块 · 数据层（src/modules/social/data.js）
   ============================================================ */

import { core } from '../../core/store-core.js';

const {
  now, ok, fail, prepareRead, mutate, loadDb,
  findUserIn, publicUser, currentUserRaw,
  isFollowRow, isMutualIn, resolveViewerId
} = core;

async function follow(targetId) {
  try {
    return await mutate(function (db, ctx) {
      const me = currentUserRaw(db);
      if (!me) return fail('登录后才能关注');
      if (!targetId || targetId === me.id) return fail('不能关注自己');
      if (!findUserIn(db, targetId)) return fail('用户不存在');
      if (!isFollowRow(db, me.id, targetId)) {
        db.follows.push({ followerId: me.id, followeeId: targetId, createdAt: now() });
        return ok({ following: true });
      }
      ctx.skipCommit();
      return ok({ following: true });
    }, { reason: 'follow' });
  } catch (e) {
    return fail('保存失败：本地存储空间不足');
  }
}

async function unfollow(targetId) {
  try {
    return await mutate(function (db, ctx) {
      const me = currentUserRaw(db);
      if (!me) return fail('请先登录');
      const next = db.follows.filter(function (f) { return !(f.followerId === me.id && f.followeeId === targetId); });
      if (next.length === db.follows.length) {
        ctx.skipCommit();
        return ok({ following: false });
      }
      db.follows = next;
      return ok({ following: false });
    }, { reason: 'unfollow' });
  } catch (e) {
    return fail('保存失败：本地存储空间不足');
  }
}

function isFollowing(targetId, viewerId) {
  const db = loadDb();
  const uid = resolveViewerId(db, viewerId);
  return !!(uid && isFollowRow(db, uid, targetId));
}

async function getFollowStats(userId) {
  const db = await prepareRead();
  let following = 0, followers = 0;
  db.follows.forEach(function (f) {
    if (f.followerId === userId) following++;
    if (f.followeeId === userId) followers++;
  });
  const uid = resolveViewerId(db, undefined);
  return ok({
    following: following, followers: followers,
    isFollowing: !!(uid && isFollowRow(db, uid, userId)),
    isMutual: !!(uid && isMutualIn(db, uid, userId))
  });
}

async function getFollowers(userId) {
  const db = await prepareRead();
  const items = [];
  db.follows.forEach(function (f) {
    if (f.followeeId === userId) {
      const user = findUserIn(db, f.followerId);
      if (user) items.push(publicUser(user));
    }
  });
  return ok({ items: items, total: items.length });
}

async function getFollowing(userId) {
  const db = await prepareRead();
  const items = [];
  db.follows.forEach(function (f) {
    if (f.followerId === userId) {
      const user = findUserIn(db, f.followeeId);
      if (user) items.push(publicUser(user));
    }
  });
  return ok({ items: items, total: items.length });
}

async function getRecommendedUsers(limit) {
  limit = Math.max(1, parseInt(limit, 10) || 3);
  const db = await prepareRead();
  const uid = resolveViewerId(db, undefined);
  const followerCount = {};
  const followingCount = {};
  db.follows.forEach(function (f) {
    followerCount[f.followeeId] = (followerCount[f.followeeId] || 0) + 1;
    followingCount[f.followerId] = (followingCount[f.followerId] || 0) + 1;
  });
  const myFollowing = {};
  if (uid) db.follows.forEach(function (f) { if (f.followerId === uid) myFollowing[f.followeeId] = true; });
  const candidates = db.users.filter(function (u) {
    if (u.role === 'admin') return false;
    if (uid && u.id === uid) return false;
    if (uid && myFollowing[u.id]) return false;
    return true;
  }).map(function (u) {
    let mutual = 0;
    if (uid) {
      db.follows.forEach(function (f) {
        if (f.followerId === uid && f.followeeId !== u.id && isFollowRow(db, u.id, f.followeeId)) mutual++;
      });
    }
    return { user: u, mutual: mutual, score: mutual * 10 + (followerCount[u.id] || 0) * 2 + 1 };
  }).sort(function (a, b) { return b.score - a.score; }).slice(0, limit);
  const items = candidates.map(function (candidate) {
    const user = publicUser(candidate.user);
    user.followerCount = followerCount[candidate.user.id] || 0;
    user.reason = candidate.mutual > 0 ? candidate.mutual + ' 位共同关注' : user.followerCount > 0 ? user.followerCount + ' 人关注' : '新加入荔园圈';
    return user;
  });
  return ok({ items: items });
}

export { follow, unfollow, isFollowing, getFollowStats, getFollowers, getFollowing, getRecommendedUsers };
