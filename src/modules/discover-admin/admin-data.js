/* ============================================================
   荔园圈 · discover-admin 模块 · 后台数据层
   ============================================================ */

import { core } from '../../core/store-core.js';

const {
  KEYS, DAY_MS, now, ok, fail, prepareRead, mutate,
  findPostIn, publicUser, currentUserRaw, isAdminUser, enrichPost
} = core;

async function adminStats() {
  const db = await prepareRead();
  if (!isAdminUser(currentUserRaw(db))) return fail('无权限：仅管理员可查看');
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
    if (core.isUserBanned(u, t)) stats.bannedUsers++;
    if ((u.lastActiveAt || 0) >= weekAgo) stats.activeUsers++;
  });
  const topicSet = {};
  db.posts.forEach(function (p) {
    if (p.status === 'taken_down') stats.hiddenPosts++;
    else stats.posts++;
    if (p.createdAt >= startOfToday.getTime()) stats.todayPosts++;
    stats.comments += p.comments.length;
    stats.likes += p.likes.length;
    stats.favorites += p.favorites.length;
    stats.reposts += p.reposts.length;
    p.topics.forEach(function (topic) { topicSet[String(topic).toLowerCase()] = true; });
  });
  stats.topics = Object.keys(topicSet).length;
  Object.keys(db.checkins).forEach(function (uid) { stats.checkins += (db.checkins[uid] || []).length; });
  const latestUsers = db.users.slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).slice(0, 5).map(publicUser);
  const latestPosts = db.posts.slice().sort(function (a, b) { return b.createdAt - a.createdAt; }).slice(0, 5).map(function (p) { return enrichPost(db, p); });
  return ok({ stats: stats, latestUsers: latestUsers, latestPosts: latestPosts });
}

async function takeDownPost(id, reason) {
  try {
    return await mutate(function (db) {
      if (!isAdminUser(currentUserRaw(db))) return fail('无权限：仅管理员可下架动态');
      const post = findPostIn(db, id);
      if (!post) return fail('动态不存在');
      post.status = 'taken_down';
      post.takedownReason = String(reason || '违反社区规范').slice(0, 60);
      return ok({ post: enrichPost(db, post) });
    }, { reason: 'take-down' });
  } catch (e) {
    return fail('保存失败：本地存储空间不足');
  }
}

async function restorePost(id) {
  try {
    return await mutate(function (db) {
      if (!isAdminUser(currentUserRaw(db))) return fail('无权限：仅管理员可恢复动态');
      const post = findPostIn(db, id);
      if (!post) return fail('动态不存在');
      post.status = 'normal';
      delete post.takedownReason;
      return ok({ post: enrichPost(db, post) });
    }, { reason: 'restore-post' });
  } catch (e) {
    return fail('保存失败：本地存储空间不足');
  }
}

function saveDraft(uid, draft) {
  if (!uid) return false;
  return core.localSet(KEYS.DRAFT_PREFIX + uid, JSON.stringify(draft || {}));
}
function getDraft(uid) {
  if (!uid) return null;
  try {
    const raw = core.localGet(KEYS.DRAFT_PREFIX + uid);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function clearDraft(uid) {
  if (uid) core.localRemove(KEYS.DRAFT_PREFIX + uid);
}
async function resetDemo() { return core.resetDemo(); }

export { adminStats, takeDownPost, restorePost, saveDraft, getDraft, clearDraft, resetDemo };
