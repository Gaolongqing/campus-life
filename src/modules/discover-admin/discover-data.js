/* ============================================================
   荔园圈 · discover-admin 模块 · 发现页数据层（src/modules/discover-admin/discover-data.js）
   负责人：张逸（E）｜ 本领域接口由模块负责人维护；公共核心 src/core 只读调用
   说明：导出本领域接口，由 src/core/index.js 统一装配到 store；对外 API 名称与行为保持不变；
        内部共享能力由 src/core/store-core.js 提供；持久化统一走 core.persist（IndexedDB 优先）。
   ============================================================ */

import { core } from '../../core/store-core.js';
import { listPosts } from '../post/data.js';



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
     公开接口：搜索 / 话题 / 签到 / 统计
     ============================================================ */

  async function search(keyword, opts) {
    opts = opts || {};
    var kw = String(keyword || '').trim();
    var db = loadDb();
    var viewerId = resolveViewerId(db, opts.viewerId);
    var postsRes = await listPosts({ scope: 'all', keyword: kw, sort: opts.sort || 'latest', page: opts.page || 1, size: opts.size || 10, viewerId: viewerId });
    var lower = kw.toLowerCase();
    var users = db.users.filter(function (u) {
      if (u.role === 'admin') return false;
      if (!lower) return false;
      return u.nickname.toLowerCase().indexOf(lower) > -1 || (u.bio || '').toLowerCase().indexOf(lower) > -1 || (u.tags || []).join(' ').toLowerCase().indexOf(lower) > -1;
    }).slice(0, 10).map(publicUser);
    var topicMap = {};
    db.posts.forEach(function (p) {
      if (p.status !== 'normal' || p.visibility !== 'public') return;
      (p.topics || []).forEach(function (t) {
        if (lower && t.toLowerCase().indexOf(lower) === -1) return;
        topicMap[t] = (topicMap[t] || 0) + 1;
      });
    });
    var topics = Object.keys(topicMap).map(function (t) { return { topic: t, count: topicMap[t] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 8);
    return ok({ posts: postsRes, users: users, topics: topics });
  }

  async function getHotTopics(limit) {
    limit = Math.max(1, parseInt(limit, 10) || 6);
    var db = loadDb();
    var map = {};
    db.posts.forEach(function (p) {
      if (p.status !== 'normal' || p.visibility !== 'public') return;
      (p.topics || []).forEach(function (t) { map[t] = (map[t] || 0) + 1; });
    });
    var items = Object.keys(map).map(function (t) { return { topic: t, count: map[t] }; })
      .sort(function (a, b) { return b.count - a.count || a.topic.localeCompare(b.topic, 'zh'); })
      .slice(0, limit);
    return ok({ items: items });
  }

  /* ---------- 签到 ---------- */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function dateFromKey(key) {
    var parts = String(key).split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }
  function shiftDayKey(key, delta) {
    var d = dateFromKey(key);
    d.setDate(d.getDate() + delta);
    return dayKey(d);
  }
  function calcCheckinStats(dates, todayKey) {
    var set = {};
    (dates || []).forEach(function (k) { set[k] = true; });
    var checkedToday = !!set[todayKey];
    var streak = 0;
    var cursor = checkedToday ? todayKey : shiftDayKey(todayKey, -1);
    while (set[cursor]) { streak++; cursor = shiftDayKey(cursor, -1); }
    var total = (dates || []).length;
    var longest = 0, run = 0, prev = null;
    (dates || []).slice().sort().forEach(function (k) {
      if (prev && shiftDayKey(prev, 1) === k) run++;
      else run = 1;
      if (run > longest) longest = run;
      prev = k;
    });
    return { checkedToday: checkedToday, streak: streak, total: total, longest: longest };
  }

  async function checkin(userId) {
    var db = loadDb();
    var uid; var me = null;
    if (userId) {
      uid = userId;
      if (!findUserIn(db, uid)) return fail('用户不存在');
    } else {
      me = currentUserRaw();
      if (!me) return fail('登录后才能签到');
      uid = me.id;
    }
    var today = dayKey(new Date());
    db.checkins[uid] = db.checkins[uid] || [];
    var already = db.checkins[uid].indexOf(today) > -1;
    if (!already) {
      db.checkins[uid].push(today);
      db.checkins[uid].sort();
      var prevActive = me ? me.lastActiveAt : undefined;
      if (me) me.lastActiveAt = now();
      if (!await persist()) {
        var pos = db.checkins[uid].indexOf(today);
        if (pos > -1) db.checkins[uid].splice(pos, 1);
        if (me) me.lastActiveAt = prevActive;
        return fail('保存失败：本地存储空间不足');
      }
    }
    var stats = calcCheckinStats(db.checkins[uid], today);
    return ok(Object.assign({ already: already, today: today }, stats));
  }

  async function getCheckin(userId) {
    var db = loadDb();
    var uid;
    if (userId) uid = userId;
    else {
      var sid = sessionUserId();
      uid = sid || null;
    }
    var today = dayKey(new Date());
    var dates = (uid && db.checkins[uid]) ? db.checkins[uid].slice() : [];
    var stats = calcCheckinStats(dates, today);
    var set = {};
    dates.forEach(function (k) { set[k] = true; });
    var calendar = [];
    for (var i = 27; i >= 0; i--) {
      var key = shiftDayKey(today, -i);
      var d = dateFromKey(key);
      calendar.push({ date: key, day: d.getDate(), checked: !!set[key], isToday: key === today });
    }
    return ok(Object.assign({ calendar: calendar, today: today }, stats));
  }

export { search, getHotTopics, checkin, getCheckin };
