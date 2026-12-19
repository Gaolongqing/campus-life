/* ============================================================
   荔园圈 · discover-admin 模块 · 发现页数据层
   ============================================================ */

import { core } from '../../core/store-core.js';
import { listPostsIn } from '../post/query.js';

const {
  now, ok, prepareRead, publicUser, resolveViewerId, isUserBanned
} = core;

async function search(keyword, opts) {
  opts = opts || {};
  const kw = String(keyword || '').trim();
  const db = await prepareRead();
  const viewerId = resolveViewerId(db, opts.viewerId);
  const postsRes = listPostsIn(db, {
    scope: 'all', keyword: kw, sort: opts.sort || 'latest', page: opts.page || 1,
    size: opts.size || 10, viewerId: viewerId
  });
  const lower = kw.toLowerCase();
  const t = now();
  const users = db.users.filter(function (u) {
    if (u.role === 'admin' || isUserBanned(u, t) || !lower) return false;
    return u.nickname.toLowerCase().indexOf(lower) > -1 ||
      (u.bio || '').toLowerCase().indexOf(lower) > -1 ||
      (u.tags || []).join(' ').toLowerCase().indexOf(lower) > -1;
  }).slice(0, 10).map(publicUser);
  const topicMap = {};
  db.posts.forEach(function (p) {
    if (p.status !== 'normal' || p.visibility !== 'public') return;
    (p.topics || []).forEach(function (topic) {
      const key = String(topic).toLowerCase();
      if (lower && key.indexOf(lower) === -1) return;
      if (!topicMap[key]) topicMap[key] = { topic: topic, count: 0 };
      topicMap[key].count++;
    });
  });
  const topics = Object.keys(topicMap).map(function (key) { return topicMap[key]; })
    .sort(function (a, b) { return b.count - a.count; }).slice(0, 8);
  return ok({ posts: postsRes, users: users, topics: topics });
}

async function getHotTopics(limit) {
  limit = Math.max(1, parseInt(limit, 10) || 6);
  const db = await prepareRead();
  const map = {};
  db.posts.forEach(function (p) {
    if (p.status !== 'normal' || p.visibility !== 'public') return;
    (p.topics || []).forEach(function (topic) {
      const key = String(topic).toLowerCase();
      if (!map[key]) map[key] = { topic: topic, count: 0 };
      map[key].count++;
    });
  });
  const items = Object.keys(map).map(function (key) { return map[key]; })
    .sort(function (a, b) { return b.count - a.count || a.topic.localeCompare(b.topic, 'zh'); })
    .slice(0, limit);
  return ok({ items: items });
}

export { search, getHotTopics };
