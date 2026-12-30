/* ============================================================
   荔园圈 · feed 模块 · 每日签到卡片（src/modules/feed/checkin.js）
   负责人：高龙青（A）｜ 首页右栏签到卡片，基于 store.checkin / getCheckin
   ============================================================ */

import { store } from '../../core/index.js';
import { icon } from '../../components/icons.js';
import { requireLogin, toast } from '../../components/overlay.js';

  export async function render(el) {
    if (!el) return;
    var active = document.activeElement;
    var hadFocus = !!(active && el.contains(active));
    var me = store.currentUser();
    var res = await store.getCheckin();
    if (!res || !res.ok) return;

    var days = (res.calendar || []).slice(-7);
    var statusChip = res.checkedToday
      ? '<span class="cl-chip cl-chip--success">Checked in today</span>'
      : '<span class="cl-chip cl-chip--gold">Not checked in</span>';

    var daysHtml = days.map(function (d) {
      return '<div class="checkin-day' + (d.checked ? ' is-checked' : '') + (d.isToday ? ' is-today' : '') + '" title="' + d.date + (d.checked ? ' checked in' : ' not checked in') + '">' +
        '<span class="checkin-day-dot">' + icon('check') + '</span>' +
        '<span>' + (d.isToday ? 'Today' : d.day) + '</span>' +
      '</div>';
    }).join('');

    var btnHtml;
    if (!me) {
      btnHtml = '<button type="button" class="cl-btn cl-btn--ink cl-btn--sm checkin-btn" data-checkin-btn>Log in to check in</button>';
    } else if (res.checkedToday) {
      btnHtml = '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm checkin-btn" disabled>' + icon('check') + 'Checked in today</button>';
    } else {
      btnHtml = '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm checkin-btn" data-checkin-btn>' + icon('calendar') + 'Check in</button>';
    }

    el.innerHTML =
      '<div class="checkin-head">' +
        '<div class="checkin-title">' + icon('calendar') + '<span>Daily check-in</span></div>' +
        statusChip +
      '</div>' +
      '<div class="checkin-streak">' +
        '<span class="checkin-streak-num">' + (res.streak || 0) + '</span>' +
        '<span class="checkin-streak-label">day streak · total ' + (res.total || 0) + '</span>' +
      '</div>' +
      '<div class="checkin-days" aria-label="Check-ins over the last 7 days">' + daysHtml + '</div>' +
      btnHtml +
      '<div class="checkin-meta">' + (me ? 'Keep recording every day of campus life' : 'Log in to build your check-in streak') + '</div>';

    var btn = el.querySelector('[data-checkin-btn]');
    if (btn) {
      btn.addEventListener('click', async function () {
        if (btn.dataset.busy === '1') return;
        if (!store.currentUser()) {
          requireLogin('Log in to check in daily and build your streak.');
          return;
        }
        btn.dataset.busy = '1';
        btn.setAttribute('aria-disabled', 'true');
        var r = await store.checkin();
        if (!r.ok) {
          delete btn.dataset.busy;
          btn.removeAttribute('aria-disabled');
          toast(r.error || 'Check-in failed', 'error');
          return;
        }
        if (r.already) await render(el);
        if (r.already) toast('You have already checked in today');
        else toast('Checked in! Your streak is now ' + r.streak + (r.streak === 1 ? ' day' : ' days'), 'success');
      });
    }

    if (hadFocus) {
      if (btn && !btn.disabled) {
        try { btn.focus({ preventScroll: true }); } catch { btn.focus(); }
      } else {
        el.setAttribute('tabindex', '-1');
        try { el.focus({ preventScroll: true }); } catch { el.focus(); }
      }
    }
  }