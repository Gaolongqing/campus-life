/* ============================================================
   荔园圈 · 每日签到打卡组件（js/checkin.js）
   负责人：高龙青（A）｜ 首页右栏签到卡片，基于 SY.store.checkin / getCheckin
   ============================================================ */

window.SY = window.SY || {};
window.SY.pages = window.SY.pages || {};

(function () {
  'use strict';

  async function render(el) {
    if (!el) return;
    var ui = SY.ui;
    var store = SY.store;
    var me = store.currentUser();
    var res = await store.getCheckin();
    if (!res || !res.ok) return;

    var days = (res.calendar || []).slice(-7);
    var statusChip = res.checkedToday
      ? '<span class="cl-chip cl-chip--success">今日已签</span>'
      : '<span class="cl-chip cl-chip--gold">今日未签</span>';

    var daysHtml = days.map(function (d) {
      return '<div class="checkin-day' + (d.checked ? ' is-checked' : '') + (d.isToday ? ' is-today' : '') + '" title="' + d.date + (d.checked ? ' 已签到' : ' 未签到') + '">' +
        '<span class="checkin-day-dot">' + ui.icon('check') + '</span>' +
        '<span>' + (d.isToday ? '今天' : (d.day + '日')) + '</span>' +
      '</div>';
    }).join('');

    var btnHtml;
    if (!me) {
      btnHtml = '<button type="button" class="cl-btn cl-btn--ink cl-btn--sm checkin-btn" data-checkin-btn>登录后签到打卡</button>';
    } else if (res.checkedToday) {
      btnHtml = '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm checkin-btn" disabled>' + ui.icon('check') + '今日已签到</button>';
    } else {
      btnHtml = '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm checkin-btn" data-checkin-btn>' + ui.icon('calendar') + '签到打卡</button>';
    }

    el.innerHTML =
      '<div class="checkin-head">' +
        '<div class="checkin-title">' + ui.icon('calendar') + '<span>每日签到</span></div>' +
        statusChip +
      '</div>' +
      '<div class="checkin-streak">' +
        '<span class="checkin-streak-num">' + (res.streak || 0) + '</span>' +
        '<span class="checkin-streak-label">天连续签到 · 累计 ' + (res.total || 0) + ' 天</span>' +
      '</div>' +
      '<div class="checkin-days" aria-label="最近 7 天签到情况">' + daysHtml + '</div>' +
      btnHtml +
      '<div class="checkin-meta">' + (me ? '坚持记录校园生活的每一天' : '登录后即可累计连续签到天数') + '</div>';

    var btn = el.querySelector('[data-checkin-btn]');
    if (btn) {
      btn.addEventListener('click', async function () {
        if (!store.currentUser()) {
          ui.requireLogin('登录后即可每日签到打卡，累计连续签到天数。');
          return;
        }
        btn.disabled = true;
        var r = await store.checkin();
        if (!r.ok) {
          btn.disabled = false;
          ui.toast(r.error || '签到失败', 'error');
          return;
        }
        if (r.already) ui.toast('今天已经签到过啦');
        else ui.toast('签到成功！已连续签到 ' + r.streak + ' 天', 'success');
        render(el);
      });
    }
  }

  SY.pages.checkin = { render: render };
})();