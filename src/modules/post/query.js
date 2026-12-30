/* ============================================================
   荔园圈 · post 模块 · 动态纯查询（src/modules/post/query.js）
   负责在已准备好的同一 db 快照上执行 listPostsIn；不调用 prepareRead。
   ============================================================ */

import { core } from '../../core/store-core.js';

const {
  now, fail, findUserIn, normalizeTopics,
  isAdminUser, canViewPostIn, hotScore,
  enrichPost, resolveViewerId
} = core;

function parsePositiveInt(value) {
  const parsed = typeof value === 'number'
    ? (Number.isInteger(value) ? value : Math.floor(value))
    : (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
}

function normalizeListPostsOpts(opts) {
  opts = opts || {};
  const scope = opts.scope === undefined || opts.scope === '' ? 'all' : opts.scope;
  if (['all', 'following', 'self', 'user', 'favorites'].indexOf(scope) === -1) return { result: fail('Invalid post query scope') };
  const parsedPage = parsePositiveInt(opts.page);
  const parsedSize = parsePositiveInt(opts.size);
  const page = Number.isFinite(parsedPage) ? parsedPage : 1;
  const size = Number.isFinite(parsedSize) ? Math.min(50, parsedSize) : 6;
  let targetUserId = '';
  if (scope === 'user') {
    if (typeof opts.userId !== 'string' || !opts.userId.trim()) return { result: fail('Missing target user ID') };
    targetUserId = opts.userId.trim();
  }
  const missingTopic = opts.topic === undefined || opts.topic === null ||
    (typeof opts.topic === 'string' && !opts.topic.trim()) ||
    (Array.isArray(opts.topic) && opts.topic.length === 0);
  const normalizedTopic = missingTopic ? [] : normalizeTopics(opts.topic);
  if (!missingTopic && normalizedTopic.length === 0) {
    return { result: { ok: true, items: [], total: 0, hasMore: false, page: page, size: size } };
  }
  return {
    scope: scope,
    page: page,
    size: size,
    targetUserId: targetUserId,
    topic: normalizedTopic.length ? normalizedTopic[0].toLowerCase() : ''
  };
}

function precheckListPosts(opts) {
  return normalizeListPostsOpts(opts).result || null;
}

function listPostsIn(db, opts) {
  opts = opts || {};
  const query = normalizeListPostsOpts(opts);
  if (query.result) return query.result;
  const scope = query.scope, page = query.page, size = query.size, targetUserId = query.targetUserId, topic = query.topic;
  const t = now();
  const sort = opts.sort === 'hot' ? 'hot' : 'latest';
  const viewerId = resolveViewerId(db, opts.viewerId);
  const viewer = viewerId ? findUserIn(db, viewerId) : null;
  const admin = isAdminUser(viewer);
  const includeHidden = opts.includeHidden === true && admin;
  const keyword = String(opts.keyword || '').trim().toLowerCase();

  if ((scope === 'following' || scope === 'favorites' || scope === 'self') && !viewerId) {
    return { ok: true, items: [], total: 0, hasMore: false, page: page, size: size };
  }
  const followingSet = {};
  if (scope === 'following') {
    db.follows.forEach(function (f) { if (f.followerId === viewerId) followingSet[f.followeeId] = true; });
  }
  const list = db.posts.filter(function (p) {
    if (p.status === 'taken_down' && !includeHidden) return false;
    if (!includeHidden && !canViewPostIn(db, p, viewerId)) return false;
    if (includeHidden && p.status !== 'normal' && p.status !== 'taken_down') return false;
    if (scope === 'following' && !followingSet[p.authorId]) return false;
    if (scope === 'self' && p.authorId !== viewerId) return false;
    if (scope === 'user' && p.authorId !== targetUserId) return false;
    if (scope === 'favorites' && p.favorites.indexOf(viewerId) === -1) return false;
    if (topic && !(p.topics || []).some(function (item) { return String(item).toLowerCase() === topic; })) return false;
    if (keyword) {
      const author = findUserIn(db, p.authorId);
      const hay = (p.content || '').toLowerCase() + ' ' + (p.topics || []).join(' ').toLowerCase() + ' ' + ((author && author.nickname) || '').toLowerCase();
      if (hay.indexOf(keyword) === -1) return false;
    }
    return true;
  });
  if (sort === 'hot') list.sort(function (a, b) { return hotScore(b, t) - hotScore(a, t) || b.createdAt - a.createdAt; });
  else list.sort(function (a, b) { return b.createdAt - a.createdAt; });
  const total = list.length;
  const start = (page - 1) * size;
  const items = list.slice(start, start + size).map(function (p) {
    const item = enrichPost(db, p);
    item.hotScore = Math.round(hotScore(p, t) * 100) / 100;
    return item;
  });
  return { ok: true, items: items, total: total, hasMore: start + items.length < total, page: page, size: size };
}

export { listPostsIn, precheckListPosts };
