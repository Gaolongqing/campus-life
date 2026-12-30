/* ============================================================
   荔园圈 · 主题偏好与切换
   ============================================================ */

import { core } from '../core/store-core.js';
import { ICONS } from './icons.js';
import { toast } from './overlay.js';

var THEME_KEY = 'sy_theme_preference';
var THEME_ORDER = ['light', 'dark', 'system'];

function getThemePref() {
    try {
      var v = core.localGet(THEME_KEY);
      return (v === 'light' || v === 'dark' || v === 'system') ? v : 'system';
    } catch { return 'system'; }
  }
  function resolveTheme(pref) {
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  function applyTheme(pref) {
    pref = pref || getThemePref();
    var resolved = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', resolved);
    return resolved;
  }
  function themeMeta(pref) {
    if (pref === 'dark') return { icon: 'moon', label: 'Dark mode' };
    if (pref === 'light') return { icon: 'sun', label: 'Light mode' };
    return { icon: 'monitor', label: 'System' };
  }
  function syncThemeButtons() {
    var meta = themeMeta(getThemePref());
    var btns = document.querySelectorAll('[data-action="theme-cycle"]');
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      var ic = btn.querySelector('[data-theme-icon]');
      if (ic) ic.innerHTML = ICONS[meta.icon] || '';
      var label = btn.querySelector('[data-theme-label]');
      if (label) label.textContent = meta.label;
      btn.setAttribute('title', 'Current: ' + meta.label + ' (click to switch)');
      btn.setAttribute('aria-label', 'Switch theme, currently ' + meta.label);
    }
  }
  var _themeWatcherBound = false;
  function initThemeWatcher() {
    if (_themeWatcherBound) return;
    _themeWatcherBound = true;
    window.addEventListener('storage', function (e) {
      if (e.key === THEME_KEY || e.key === null) {
        applyTheme();
        syncThemeButtons();
      }
    });
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var handler = function () { if (getThemePref() === 'system') applyTheme('system'); };
    if (mq.addEventListener) mq.addEventListener('change', handler);
    else if (mq.addListener) mq.addListener(handler);
  }

async function handleThemeCycle() {
    var cur = getThemePref();
    var next = THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length];
    core.localSet(THEME_KEY, next);
    applyTheme(next);
    syncThemeButtons();
    toast('Theme switched to ' + themeMeta(next).label);
  }

export { getThemePref, applyTheme, themeMeta, syncThemeButtons, initThemeWatcher, handleThemeCycle };
