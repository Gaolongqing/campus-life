/* ============================================================
   荔园圈 · discover-admin 模块 · 发现页数据层
   ============================================================ */

import { core } from '../../core/store-core.js';
import { listPosts } from '../post/data.js';

const {
  now, ok, fail, prepareRead, mutate, publicUser,
  currentUserRaw, resolveViewerId
} = core;

async function search(keyword, opts) {
  opts = opts || {};
  const kw = String(keyword || '').trim();
  const db = await prepareRead();
  const viewerId = resolveViewerId(db, opts.viewerId);
  const postsRes = await listPosts({
    scope: 'all', keyword: kw, sort: opts.sort || 'latest', page: opts.page || 1,
    size: opts.size || 10, viewerId: viewerId
  });
  const lower = kw.toLowerCase();
  const users = db.users.filter(function (u) {
    if (u.role === 'admin' || !lower) return false;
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

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function dateFromKey(key) {
  const parts = String(key).split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}
function shiftDayKey(key, delta) {
  const date = dateFromKey(key);
  date.setDate(date.getDate() + delta);
  return dayKey(date);
}
function cleanCheckinDates(dates, todayKey) {
  const cleaned = (Array.isArray(dates) ? dates : []).filter(function (key) {
    return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
      dayKey(dateFromKey(key)) === key && key <= todayKey;
  });
  return Array.from(new Set(cleaned)).sort();
}
function calcCheckinStats(dates, todayKey) {
  const cleaned = cleanCheckinDates(dates, todayKey);
  const set = new Set(cleaned);
  const checkedToday = set.has(todayKey);
  let streak = 0;
  let cursor = checkedToday ? todayKey : shiftDayKey(todayKey, -1);
  while (set.has(cursor)) { streak++; cursor = shiftDayKey(cursor, -1); }
  let longest = 0, run = 0, prev = null;
  cleaned.forEach(function (key) {
    if (prev && shiftDayKey(prev, 1) === key) run++;
    else run = 1;
    if (run > longest) longest = run;
    prev = key;
  });
  return { checkedToday: checkedToday, streak: streak, total: cleaned.length, longest: longest };
}

async function checkin(userId) {
  try {
    return await mutate(function (db, ctx) {
      const today = dayKey(new Date());
      const me = currentUserRaw(db);
      if (!me) return fail('登录后才能签到');
      if (userId !== undefined) {
        if (typeof userId !== 'string' || !userId.trim()) return fail('签到参数不合法');
        if (userId.trim() !== me.id) return fail('只能为当前登录账号签到');
      }
      const dates = cleanCheckinDates(db.checkins[me.id], today);
      const already = dates.indexOf(today) > -1;
      if (already) {
        ctx.skipCommit();
      } else {
        dates.push(today);
        dates.sort();
        db.checkins[me.id] = dates;
        me.lastActiveAt = now();
      }
      return ok(Object.assign({ already: already, today: today }, calcCheckinStats(dates, today)));
    }, { reason: 'checkin' });
  } catch {
    return fail('保存失败：本地存储空间不足');
  }
}

async function getCheckin(userId) {
  const db = await prepareRead();
  const me = currentUserRaw(db);
  let uid = me ? me.id : null;
  if (userId !== undefined) {
    if (!me || typeof userId !== 'string' || userId.trim() !== me.id) return fail('无权查看他人签到记录');
    uid = me.id;
  }
  const today = dayKey(new Date());
  const dates = cleanCheckinDates(uid && db.checkins[uid], today);
  const stats = calcCheckinStats(dates, today);
  const set = new Set(dates);
  const calendar = [];
  for (let i = 27; i >= 0; i--) {
    const key = shiftDayKey(today, -i);
    const date = dateFromKey(key);
    calendar.push({ date: key, day: date.getDate(), checked: set.has(key), isToday: key === today });
  }
  return ok(Object.assign({ calendar: calendar, today: today }, stats));
}

export { search, getHotTopics, checkin, getCheckin, cleanCheckinDates, dayKey };
