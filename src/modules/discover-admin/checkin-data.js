/* ============================================================
   荔园圈 · discover-admin 模块 · 签到数据层（src/modules/discover-admin/checkin-data.js）
   ============================================================ */

import { core } from '../../core/store-core.js';

const {
  now, ok, fail, prepareRead, mutate, currentUserRaw
} = core;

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
      if (!me) return fail('Log in to check in');
      if (userId !== undefined) {
        if (typeof userId !== 'string' || !userId.trim()) return fail('Invalid check-in parameters');
        if (userId.trim() !== me.id) return fail('You can only check in for the currently logged-in account');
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
    return fail('Save failed: local storage is full');
  }
}

async function getCheckin(userId) {
  const db = await prepareRead();
  const me = currentUserRaw(db);
  let uid = me ? me.id : null;
  if (userId !== undefined) {
    if (!me || typeof userId !== 'string' || userId.trim() !== me.id) return fail("You cannot view another user's check-in records");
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

export { checkin, getCheckin, cleanCheckinDates, dayKey };
