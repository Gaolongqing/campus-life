/* ============================================================
   荔园圈 · social 模块 · 数据层（src/modules/social/data.js）
   ============================================================ */

import { core } from '../../core/store-core.js';

const {
  now, ok, fail, prepareRead, mutate, loadDb,
  findUserIn, publicUser, currentUserRaw, isUserBanned,
  addPendingVisit, isFollowRow, isMutualIn, resolveViewerId
} = core;

function getUser(id) { return publicUser(findUserIn(loadDb(), id)); }

async function follow(targetId) {
  try {
    return await mutate(function (db, ctx) {
      if (typeof targetId !== 'string' || !targetId.trim()) return fail('Missing follow target');
      const cleanTargetId = targetId.trim();
      const me = currentUserRaw(db);
      if (!me) return fail('Log in to follow');
      if (cleanTargetId === me.id) return fail('You cannot follow yourself');
      if (!findUserIn(db, cleanTargetId)) return fail('User not found');
      if (!isFollowRow(db, me.id, cleanTargetId)) {
        db.follows.push({ followerId: me.id, followeeId: cleanTargetId, createdAt: now() });
        return ok({ following: true });
      }
      ctx.skipCommit();
      return ok({ following: true });
    }, { reason: 'follow' });
  } catch {
    return fail('Save failed: local storage is full');
  }
}

async function unfollow(targetId) {
  try {
    return await mutate(function (db, ctx) {
      if (typeof targetId !== 'string' || !targetId.trim()) return fail('Missing follow target');
      const cleanTargetId = targetId.trim();
      const me = currentUserRaw(db);
      if (!me) return fail('Please log in first');
      const next = db.follows.filter(function (f) { return !(f.followerId === me.id && f.followeeId === cleanTargetId); });
      if (next.length === db.follows.length) {
        ctx.skipCommit();
        return ok({ following: false });
      }
      db.follows = next;
      return ok({ following: false });
    }, { reason: 'unfollow' });
  } catch {
    return fail('Save failed: local storage is full');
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

function parsePositiveInt(value) {
  const parsed = typeof value === 'number'
    ? (Number.isInteger(value) ? value : Math.floor(value))
    : (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
}

async function getRecommendedUsers(limit) {
  const parsedLimit = parsePositiveInt(limit);
  limit = Number.isFinite(parsedLimit) ? Math.min(20, parsedLimit) : 3;
  const db = await prepareRead();
  const uid = resolveViewerId(db, undefined);
  const me = uid ? findUserIn(db, uid) : null;
  const t = now();
  const followerCount = Object.create(null);
  const followingByUser = new Map();
  db.follows.forEach(function (f) {
    followerCount[f.followeeId] = (followerCount[f.followeeId] || 0) + 1;
    if (!followingByUser.has(f.followerId)) followingByUser.set(f.followerId, new Set());
    followingByUser.get(f.followerId).add(f.followeeId);
  });
  const myFollowing = followingByUser.get(uid) || new Set();
  const myTags = new Set((me && Array.isArray(me.tags) ? me.tags : []).map(function (tag) {
    return String(tag).toLowerCase();
  }));
  const candidates = db.users.filter(function (u) {
    if (u.role === 'admin' || isUserBanned(u, t)) return false;
    if (uid && u.id === uid) return false;
    if (uid && myFollowing.has(u.id)) return false;
    return true;
  }).map(function (u) {
    let mutual = 0;
    const candidateFollowing = followingByUser.get(u.id);
    if (uid && candidateFollowing) {
      myFollowing.forEach(function (followeeId) {
        if (candidateFollowing.has(followeeId)) mutual++;
      });
    }
    const commonTags = [];
    const seenTags = new Set();
    (u.tags || []).forEach(function (tag) {
      const key = String(tag).toLowerCase();
      if (myTags.has(key) && !seenTags.has(key)) {
        seenTags.add(key);
        commonTags.push(tag);
      }
    });
    return {
      user: u,
      mutual: mutual,
      commonTags: commonTags,
      socialScore: mutual * 10 + (followerCount[u.id] || 0) * 2
    };
  }).sort(function (a, b) {
    return b.commonTags.length - a.commonTags.length ||
      b.socialScore - a.socialScore ||
      (b.user.lastActiveAt || 0) - (a.user.lastActiveAt || 0) ||
      a.user.id.localeCompare(b.user.id);
  }).slice(0, limit);
  const items = candidates.map(function (candidate) {
    const user = publicUser(candidate.user);
    user.followerCount = followerCount[candidate.user.id] || 0;
    user.commonTags = candidate.commonTags;
    user.reason = candidate.commonTags.length > 0
      ? ('Common interest: ' + candidate.commonTags.slice(0, 2).join(' · '))
      : candidate.mutual > 0
        ? (candidate.mutual + ' mutual follows')
        : user.followerCount > 0
          ? (user.followerCount + ' followers')
          : 'New to Liyuan Circle';
    return user;
  });
  return ok({ items: items });
}

function touchVisit() {
  const me = currentUserRaw();
  if (!me) return false;
  const userId = me.id;
  addPendingVisit(userId, 1);
  let committed = false;
  mutate(function (db) {
    const user = findUserIn(db, userId);
    if (!user) return fail('User not found');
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
    return await mutate(function (db, ctx) {
      if (typeof targetId !== 'string' || !targetId.trim()) return fail('Missing target user ID');
      const target = findUserIn(db, targetId.trim());
      if (!target) return fail('User not found');
      const me = currentUserRaw(db);
      if (me && me.id === target.id) {
        ctx.skipCommit();
        return ok({ visitCount: target.visitCount });
      }
      target.visitCount = (target.visitCount || 0) + 1;
      return ok({ visitCount: target.visitCount });
    }, { silent: true, reason: 'visit-user' });
  } catch {
    return fail('Save failed, please try again later');
  }
}

export {
  getUser, follow, unfollow, isFollowing, getFollowStats, getFollowers,
  getFollowing, getRecommendedUsers, touchVisit, visitUser
};
