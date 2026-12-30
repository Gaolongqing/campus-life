/* ============================================================
   荔园圈 · discover-admin 模块 · 后台数据层
   ============================================================ */

import { core } from '../../core/store-core.js';
import { cleanCheckinDates, dayKey } from './checkin-data.js';

const {
  DAY_MS, now, ok, fail, prepareRead, mutate,
  findUserIn, findPostIn, publicUser, currentUserRaw, isAdminUser,
  isUserBanned, protectedAccount, enrichPost
} = core;

async function adminStats() {
  const db = await prepareRead();
  if (!isAdminUser(currentUserRaw(db))) return fail('No permission: administrators only');
  const t = now();
  const weekAgo = t - 7 * DAY_MS;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const stats = {
    users: 0, bannedUsers: 0, activeUsers: 0,
    posts: 0, hiddenPosts: 0, todayPosts: 0,
    comments: 0, likes: 0, favorites: 0, reposts: 0,
    checkins: 0, topics: 0
  };
  db.users.forEach(function (u) {
    if (u.role === 'admin') return;
    stats.users++;
    if (isUserBanned(u, t)) stats.bannedUsers++;
    if ((u.lastActiveAt || 0) >= weekAgo) stats.activeUsers++;
  });
  const topicSet = new Set();
  db.posts.forEach(function (p) {
    if (p.status === 'taken_down') {
      stats.hiddenPosts++;
      return;
    }
    stats.posts++;
    if (p.createdAt >= startOfToday.getTime()) stats.todayPosts++;
    stats.comments += p.comments.length;
    stats.likes += p.likes.length;
    stats.favorites += p.favorites.length;
    stats.reposts += p.reposts.length;
    if (p.status === 'normal' && p.visibility === 'public') {
      p.topics.forEach(function (topic) { topicSet.add(String(topic).toLowerCase()); });
    }
  });
  stats.topics = topicSet.size;
  const today = dayKey(new Date());
  db.users.forEach(function (u) {
    if (u.role !== 'admin') stats.checkins += cleanCheckinDates(db.checkins[u.id], today).length;
  });
  const latestUsers = db.users.filter(function (u) { return u.role !== 'admin'; }).slice().sort(function (a, b) {
    return b.createdAt - a.createdAt || a.id.localeCompare(b.id);
  }).slice(0, 5).map(publicUser);
  const latestPosts = db.posts.slice().sort(function (a, b) {
    return b.createdAt - a.createdAt || a.id.localeCompare(b.id);
  }).slice(0, 5).map(function (p) { return enrichPost(db, p); });
  return ok({ stats: stats, latestUsers: latestUsers, latestPosts: latestPosts });
}

async function listUsers(opts) {
  opts = opts || {};
  const db = await prepareRead();
  if (!isAdminUser(currentUserRaw(db))) return fail('No permission: only administrators can view the user list');
  const kw = String(opts.keyword || '').trim().toLowerCase();
  const items = db.users.map(publicUser).filter(function (u) {
    if (!kw) return true;
    return (u.nickname || '').toLowerCase().indexOf(kw) > -1 ||
      (u.studentId || '').toLowerCase().indexOf(kw) > -1 || u.id.toLowerCase().indexOf(kw) > -1;
  });
  const studentTotal = items.filter(function (u) { return u.role !== 'admin'; }).length;
  return ok({ items: items, total: items.length, studentTotal: studentTotal });
}

async function banUser(userId, reason, days) {
  try {
    return await mutate(function (db) {
      if (!isAdminUser(currentUserRaw(db))) return fail('No permission: only administrators can do this');
      const target = findUserIn(db, userId);
      if (!target) return fail('User not found');
      if (protectedAccount(target)) return fail('Administrator accounts cannot be banned');
      const t = now();
      let until = 0;
      if (days !== undefined && days !== null) {
        if (typeof days === 'boolean') return fail('Invalid ban duration');
        let numericDays;
        try { numericDays = Number(days); } catch { return fail('Invalid ban duration'); }
        if (!Number.isInteger(numericDays) || numericDays < 1 || numericDays > 3650) {
          return fail('Invalid ban duration');
        }
        until = t + numericDays * DAY_MS;
      }
      const cleanReason = String(reason || '').trim().slice(0, 60) || 'Violation of community guidelines';
      target.banned = { active: true, reason: cleanReason, until: until };
      target.sessionRevokedAt = Math.max(t + 1, (target.sessionRevokedAt || 0) + 1);
      return ok({ user: publicUser(target) });
    }, { reason: 'ban-user' });
  } catch {
    return fail('Save failed, please try again later');
  }
}

async function unbanUser(userId) {
  try {
    return await mutate(function (db, ctx) {
      if (!isAdminUser(currentUserRaw(db))) return fail('No permission: only administrators can do this');
      const target = findUserIn(db, userId);
      if (!target) return fail('User not found');
      if (!target.banned) {
        ctx.skipCommit();
        return ok({ user: publicUser(target) });
      }
      target.banned = null;
      return ok({ user: publicUser(target) });
    }, { reason: 'unban-user' });
  } catch {
    return fail('Save failed, please try again later');
  }
}

async function resetUserProfile(userId) {
  try {
    return await mutate(function (db) {
      if (!isAdminUser(currentUserRaw(db))) return fail('No permission: only administrators can do this');
      const target = findUserIn(db, userId);
      if (!target) return fail('User not found');
      if (protectedAccount(target)) return fail('Administrator profiles cannot be reset');
      target.avatar = '';
      target.bio = '';
      target.tags = [];
      return ok({ user: publicUser(target) });
    }, { reason: 'reset-profile' });
  } catch {
    return fail('Save failed, please try again later');
  }
}

async function takeDownPost(id, reason) {
  try {
    return await mutate(function (db, ctx) {
      if (!isAdminUser(currentUserRaw(db))) return fail('No permission: only administrators can take down posts');
      const post = findPostIn(db, id);
      if (!post) return fail('Post not found');
      const cleanReason = String(reason || '').trim().slice(0, 60) || 'Violation of community guidelines';
      if (post.status === 'taken_down' && post.takedownReason === cleanReason) {
        ctx.skipCommit();
        return ok({ post: enrichPost(db, post) });
      }
      post.status = 'taken_down';
      post.takedownReason = cleanReason;
      return ok({ post: enrichPost(db, post) });
    }, { reason: 'take-down' });
  } catch {
    return fail('Save failed: local storage is full');
  }
}

async function restorePost(id) {
  try {
    return await mutate(function (db, ctx) {
      if (!isAdminUser(currentUserRaw(db))) return fail('No permission: only administrators can restore posts');
      const post = findPostIn(db, id);
      if (!post) return fail('Post not found');
      if (post.status === 'normal' && !post.takedownReason) {
        ctx.skipCommit();
        return ok({ post: enrichPost(db, post) });
      }
      post.status = 'normal';
      delete post.takedownReason;
      return ok({ post: enrichPost(db, post) });
    }, { reason: 'restore-post' });
  } catch {
    return fail('Save failed: local storage is full');
  }
}

export {
  adminStats, takeDownPost, restorePost, listUsers, banUser, unbanUser,
  resetUserProfile
};
