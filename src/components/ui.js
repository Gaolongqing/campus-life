/* ============================================================
   荔园圈 · 公共 UI 组件（src/components/ui.js）
   负责人：高龙青（A）｜ 全员只调用、不修改本文件
   提供：主题切换、壳层注入（侧栏/顶栏/底栏）、头像、动态卡片、
        Toast、Modal、确认框、登录引导、骨架屏、空状态、图片压缩
   ============================================================ */

import { store } from '../core/index.js';
import { core } from '../core/store-core.js';

  var THEME_KEY = 'sy_theme_preference';
  var THEME_ORDER = ['light', 'dark', 'system'];

  /* ---------------- 图标库（内联 SVG，统一 currentColor 描边） ---------------- */
  var ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/></svg>',
    compass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.5 3.4 7.8 8 9 4.6-1.2 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg>',
    monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.6-9.3-9A5.4 5.4 0 0 1 12 6.6a5.4 5.4 0 0 1 9.3 4.9c-1.8 4.4-9.3 9-9.3 9Z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l2.3-3.4a8.5 8.5 0 1 1 14.7-5.1Z"/></svg>',
    repost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M17.5 14.5A6.5 6.5 0 0 1 21.5 20"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c4 0 7-2.8 7-7 0-3-2-5.2-3.8-6.2-.3 1.3-1 2.2-2 2.7C13 8 11.5 5 8.5 2.5 8.7 6 5 8.2 5 15c0 4.2 3 7 7 7Z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 15-5-4.5L5 20"/></svg>'
  };

  var PLACEHOLDER_IMG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#e9e9e6"/><text x="200" y="156" font-size="16" fill="#8e8e93" text-anchor="middle" font-family="sans-serif">图片加载失败</text></svg>'
  );

  var AVATAR_PALETTE = ['#d98a7f', '#c9a26a', '#8fae8b', '#7f9cb5', '#a58fc2', '#c98fa8'];
  var APP_PAGES = ['index.html', 'publish.html', 'post.html', 'profile.html', 'user.html', 'discover.html', 'admin.html'];
  var AUTH_PAGES = ['login.html', 'register.html', 'forgot.html'];
  var INITIAL_FOCUSABLE = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]):not([data-modal-close]), a[href], [tabindex]:not([tabindex="-1"])';
  var FOCUSABLE = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

  /* ---------------- 基础工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(name, cls) {
    return '<span class="' + (cls || 'cl-ic') + '" aria-hidden="true">' + (ICONS[name] || '') + '</span>';
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function validDate(ts) {
    if (typeof ts !== 'number' && typeof ts !== 'string') return null;
    var d = new Date(ts);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  function formatDateTime(ts) {
    var d = validDate(ts);
    if (!d) return '时间未知';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function timeAgo(ts) {
    var d = validDate(ts);
    if (!d) return '时间未知';
    var diff = Date.now() - d.getTime();
    if (diff < 0) diff = 0;
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 3600 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 24 * 3600 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 48 * 3600 * 1000) return '昨天 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (diff < 7 * 24 * 3600 * 1000) return Math.floor(diff / 86400000) + ' 天前';
    var n = new Date();
    if (d.getFullYear() === n.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function safeImageSrc(src) {
    if (typeof src !== 'string') return '';
    var s = src.trim();
    if (!s || /\s|\\/.test(s)) return '';
    if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return s;
    if (/(?:^|\/)\.\.(?:\/|$|[?#])/.test(s)) return '';
    s = s.replace(/^(?:\.\/|\/)assets\//, 'assets/');
    if (/^https?:\/\//i.test(s) || /^assets\/.+/.test(s)) return s;
    return '';
  }
  function avatar(user, size) {
    if (!user) return '';
    size = size || 'md';
    var name = String(user.nickname || '同学');
    var cls = 'cl-avatar cl-avatar--' + size;
    var src = safeImageSrc(user.avatar);
    if (src) {
      return '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(name) + '的头像" loading="lazy">';
    }
    var sum = 0;
    for (var i = 0; i < name.length; i++) sum += name.charCodeAt(i);
    var color = AVATAR_PALETTE[sum % AVATAR_PALETTE.length];
    var first = Array.from(name.trim() || '同学')[0];
    return '<span class="' + cls + '" style="--cl-avatar-bg:' + color + '" aria-hidden="true">' + esc(first) + '</span>';
  }
  function sanitizeNext(raw) {
    if (typeof raw !== 'string') return '';
    var s = raw.trim();
    if (!s || s.length > 1024 || /[\u0000-\u001F\u007F\\]/.test(s) || s.charAt(0) === '/') return '';
    try {
      var u = new URL(s, 'https://campus.invalid/app/');
      if (u.origin !== 'https://campus.invalid' || !u.pathname.startsWith('/app/')) return '';
      var file = u.pathname.slice('/app/'.length);
      if (APP_PAGES.indexOf(file) === -1) return '';
      return file + u.search + u.hash;
    } catch {
      return '';
    }
  }
  function currentNext(loc) {
    if (loc === undefined) loc = typeof location !== 'undefined' ? location : null;
    if (!loc) return 'index.html';
    var pathname = typeof loc.pathname === 'string' ? loc.pathname : '/';
    var seg = pathname.split('/').pop() || 'index.html';
    var search = typeof loc.search === 'string' ? loc.search : '';
    var hash = typeof loc.hash === 'string' ? loc.hash : '';
    if (AUTH_PAGES.indexOf(seg.toLowerCase()) > -1) {
      try {
        return sanitizeNext(new URLSearchParams(search).get('next')) || 'index.html';
      } catch {
        return 'index.html';
      }
    }
    return sanitizeNext(seg + search + hash) || 'index.html';
  }
  function loginHref(target) {
    if (target === undefined) target = currentNext();
    var clean = sanitizeNext(target);
    return clean && clean !== 'index.html' ? 'login.html?next=' + encodeURIComponent(clean) : 'login.html';
  }

  /* ---------------- 主题 ---------------- */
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
    if (pref === 'dark') return { icon: 'moon', label: '深色模式' };
    if (pref === 'light') return { icon: 'sun', label: '浅色模式' };
    return { icon: 'monitor', label: '跟随系统' };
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
      btn.setAttribute('title', '当前：' + meta.label + '（点击切换）');
      btn.setAttribute('aria-label', '切换主题，当前为' + meta.label);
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

  /* ---------------- Toast ---------------- */
  function toast(message, type, duration) {
    var wrap = document.getElementById('cl-toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'cl-toast-wrap';
      wrap.className = 'cl-toast-wrap';
      wrap.setAttribute('aria-live', 'polite');
      (document.getElementById('cl-overlays') || document.body).appendChild(wrap);
    }
    var el = document.createElement('div');
    el.className = 'cl-toast' + (type === 'success' ? ' cl-toast--success' : type === 'error' ? ' cl-toast--error' : '');
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, duration || 2400);
  }

  /* ---------------- Modal ---------------- */
  var _modalStack = [];
  var _modalKeyBound = false;
  var _bodyOverflow = '';

  function bindOverlayKeyboard() {
    if (_modalKeyBound) return;
    _modalKeyBound = true;
    document.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (e.repeat) return;
        if (_modalStack.length) {
          _modalStack[_modalStack.length - 1].close();
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        var openMenus = document.querySelectorAll('.cl-menu.is-open');
        if (openMenus.length) {
          var menuWrap = openMenus[openMenus.length - 1].closest('.cl-menu-wrap');
          var toggle = menuWrap && menuWrap.querySelector('[data-action="toggle-menu"]');
          closeAllMenus();
          if (toggle && typeof toggle.focus === 'function') toggle.focus();
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      if (e.key !== 'Tab' || !_modalStack.length) return;
      var modalEl = _modalStack[_modalStack.length - 1].wrap.querySelector('.cl-modal');
      if (!modalEl) return;
      var focusable = Array.from(modalEl.querySelectorAll(FOCUSABLE));
      if (!focusable.length) {
        e.preventDefault();
        modalEl.focus();
        return;
      }
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      var active = document.activeElement;
      var outside = !modalEl.contains(active);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  function closeAllModals() {
    while (_modalStack.length) _modalStack[_modalStack.length - 1].close(false);
  }

  function modal(opts) {
    opts = opts || {};
    bindOverlayKeyboard();
    var wrap = document.createElement('div');
    wrap.className = 'cl-modal-backdrop';
    wrap.innerHTML =
      '<div class="cl-modal" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || '对话框') + '" tabindex="-1">' +
        '<div class="cl-modal-head">' +
          '<h3 class="cl-modal-title">' + esc(opts.title || '') + '</h3>' +
          '<button type="button" class="cl-icon-btn" data-modal-close aria-label="关闭">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="cl-modal-body">' + (opts.bodyHtml || '') + '</div>' +
        (opts.actionsHtml ? '<div class="cl-modal-actions">' + opts.actionsHtml + '</div>' : '') +
      '</div>';
    var triggerEl = document.activeElement;
    var closed = false;
    var entry = { wrap: wrap, close: close };
    var appEl = document.querySelector('.cl-app');
    if (!_modalStack.length) {
      _bodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      if (appEl) appEl.inert = true;
    } else {
      _modalStack[_modalStack.length - 1].wrap.inert = true;
    }
    _modalStack.push(entry);
    (document.getElementById('cl-overlays') || document.body).appendChild(wrap);

    function close(restoreFocus) {
      if (closed) return;
      var index = _modalStack.indexOf(entry);
      if (index === -1) return;
      while (_modalStack.length - 1 > index) _modalStack[_modalStack.length - 1].close(false);
      closed = true;
      try {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      } finally {
        var currentIndex = _modalStack.indexOf(entry);
        if (currentIndex > -1) _modalStack.splice(currentIndex, 1);
        if (_modalStack.length) {
          _modalStack[_modalStack.length - 1].wrap.inert = false;
        } else {
          if (appEl) appEl.inert = false;
          document.body.style.overflow = _bodyOverflow;
        }
        if (restoreFocus !== false && triggerEl && triggerEl.isConnected && typeof triggerEl.focus === 'function') {
          triggerEl.focus();
        }
      }
      if (typeof opts.onClose === 'function') opts.onClose();
    }

    var backdropDown = false;
    var downEvent = typeof window !== 'undefined' && 'PointerEvent' in window ? 'pointerdown' : 'mousedown';
    wrap.addEventListener(downEvent, function (e) { backdropDown = e.target === wrap; });
    wrap.addEventListener('click', function (e) {
      var shouldClose = e.target === wrap && backdropDown;
      backdropDown = false;
      if (shouldClose || (e.target.closest && e.target.closest('[data-modal-close]'))) close();
    });
    var firstInput = wrap.querySelector(INITIAL_FOCUSABLE);
    var focusTarget = firstInput || wrap.querySelector('[data-modal-close]') || wrap.querySelector('.cl-modal');
    if (focusTarget && focusTarget.focus) { try { focusTarget.focus(); } catch { /* ignore */ } }
    if (typeof opts.onMount === 'function') {
      try {
        opts.onMount(wrap, close);
      } catch (err) {
        close(false);
        throw err;
      }
    }
    return { el: wrap, close: close };
  }

  function confirmDialog(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var answered = false;
      modal({
        title: opts.title || '请确认',
        bodyHtml: '<p style="margin:0">' + esc(opts.message || '') + '</p>',
        actionsHtml:
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-act="cancel">' + esc(opts.cancelText || '取消') + '</button>' +
          '<button type="button" class="cl-btn ' + (opts.danger ? 'cl-btn--danger' : 'cl-btn--primary') + ' cl-btn--sm" data-act="ok">' + esc(opts.confirmText || '确定') + '</button>',
        onClose: function () { if (!answered) resolve(false); },
        onMount: function (el, close) {
          el.querySelector('[data-act="cancel"]').addEventListener('click', function () { answered = true; close(); resolve(false); });
          el.querySelector('[data-act="ok"]').addEventListener('click', function () { answered = true; close(); resolve(true); });
        }
      });
    });
  }

  function requireLogin(message, opts) {
    if (store.currentUser()) return true;
    var target = opts && opts.next !== undefined ? opts.next : currentNext();
    modal({
      title: '登录后即可继续',
      bodyHtml: '<p style="margin:0">' + esc(message || '登录后即可参与互动。') + '</p>',
      actionsHtml:
        '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-act="cancel">再看看</button>' +
        '<a class="cl-btn cl-btn--primary cl-btn--sm" href="' + loginHref(target) + '">去登录</a>',
      onMount: function (el, close) {
        el.querySelector('[data-act="cancel"]').addEventListener('click', close);
      }
    });
    return false;
  }

  /* ---------------- 动态卡片 ---------------- */
  function imageList(post) {
    var source = Array.isArray(post && post.images) ? post.images : [];
    var imgs = source.map(function (i) {
      return safeImageSrc(typeof i === 'string' ? i : i && i.src);
    }).filter(Boolean).slice(0, 9);
    var coverValue = post && post.coverIndex;
    var cover = (typeof coverValue === 'number' || typeof coverValue === 'string') ? Number(coverValue) : NaN;
    if (Number.isInteger(cover) && cover > 0 && cover < imgs.length) {
      var picked = imgs.splice(cover, 1)[0];
      imgs.unshift(picked);
    }
    return imgs;
  }

  function postCard(post, opts) {
    opts = opts || {};
    var viewer = store.currentUser();
    var author = post.author || { id: post.authorId, nickname: '未知用户', avatar: '' };
    var isOwn = !!(viewer && viewer.id === post.authorId);
    var likes = Array.isArray(post.likes) ? post.likes : [];
    var favorites = Array.isArray(post.favorites) ? post.favorites : [];
    var topics = Array.isArray(post.topics) ? post.topics : [];
    var comments = Array.isArray(post.comments) ? post.comments : [];
    var liked = !!(viewer && likes.indexOf(viewer.id) > -1);
    var favorited = !!(viewer && favorites.indexOf(viewer.id) > -1);
    var imgs = imageList(post);
    var visText = post.visibility === 'friends' ? '仅好友可见' : post.visibility === 'private' ? '仅自己可见' : '';
    var visHtml = visText ? '<span class="cl-vis-chip">' + icon('lock') + visText + '</span>' : '';
    var createdDate = validDate(post.createdAt);
    var updatedDate = validDate(post.updatedAt);
    var edited = createdDate && updatedDate && updatedDate.getTime() - createdDate.getTime() > 5000 ? '<span class="cl-dot">已编辑</span>' : '';
    var topicsHtml = topics.length
      ? '<div class="cl-post-topics">' + topics.map(function (t) {
          return '<a class="cl-chip cl-chip--topic" href="discover.html?topic=' + encodeURIComponent(t) + '">' + esc(t) + '</a>';
        }).join('') + '</div>'
      : '';
    var gridClass = imgs.length === 1 ? 'cl-imgrid--1' : imgs.length === 2 ? 'cl-imgrid--2' : imgs.length === 4 ? 'cl-imgrid--4' : 'cl-imgrid--multi';
    var imgHtml = imgs.length
      ? '<div class="cl-imgrid ' + gridClass + '">' + imgs.map(function (src, i) {
          return '<a href="post.html?id=' + encodeURIComponent(post.id) + '" aria-label="查看动态大图 ' + (i + 1) + '"><img src="' + esc(src) + '" alt="动态配图 ' + (i + 1) + '" loading="lazy"></a>';
        }).join('') + '</div>'
      : '';
    var favCount = favorites.length;
    var authorHref = isOwn ? 'profile.html' : 'user.html?id=' + encodeURIComponent(post.authorId);
    var timeHtml = '<time' + (createdDate ? ' datetime="' + createdDate.toISOString() + '"' : '') + ' title="' + esc(formatDateTime(post.createdAt)) + '">' + timeAgo(post.createdAt) + '</time>';

    return '' +
      '<article class="cl-postcard' + (imgs.length ? '' : ' cl-postcard--text') + '" data-post-id="' + esc(post.id) + '">' +
        '<header class="cl-post-head">' +
          '<div class="cl-post-author">' +
            '<a class="cl-post-avatar-link" href="' + authorHref + '" aria-label="查看 ' + esc(author.nickname) + ' 的主页">' + avatar(author, 'md') + '</a>' +
            '<div class="cl-post-who">' +
              '<a class="cl-post-name" href="' + authorHref + '">' + esc(author.nickname) + '</a>' +
              '<div class="cl-post-meta">' +
                timeHtml +
                visHtml + edited +
                (opts.isNew ? '<span class="cl-badge-new">NEW</span>' : '') +
              '</div>' +
            '</div>' +
          '</div>' +
          (isOwn ? '<button type="button" class="cl-icon-btn cl-action--danger" data-action="delete-post" data-id="' + esc(post.id) + '" title="删除动态" aria-label="删除动态">' + icon('trash') + '</button>' : '') +
        '</header>' +
        (post.content ? '<div class="cl-post-body">' + esc(post.content) + '</div>' : '') +
        topicsHtml +
        imgHtml +
        '<footer class="cl-post-actions">' +
          '<button type="button" class="cl-action cl-action--like' + (liked ? ' is-liked' : '') + '" data-action="like" data-id="' + esc(post.id) + '" aria-pressed="' + (liked ? 'true' : 'false') + '" aria-label="点赞">' + icon('heart') + '<span data-like-count>' + likes.length + '</span></button>' +
          '<a class="cl-action" href="post.html?id=' + encodeURIComponent(post.id) + '" aria-label="查看评论">' + icon('comment') + '<span>' + comments.length + '</span></a>' +
          '<button type="button" class="cl-action cl-action--fav' + (favorited ? ' is-active' : '') + '" data-action="favorite" data-id="' + esc(post.id) + '" aria-pressed="' + (favorited ? 'true' : 'false') + '" aria-label="收藏">' + icon('bookmark') + '<span data-fav-count>' + (favCount > 0 ? favCount : '收藏') + '</span></button>' +
          '<span class="cl-action-spacer"></span>' +
          '<span class="cl-post-viewall"><a class="cl-link" href="post.html?id=' + encodeURIComponent(post.id) + '">查看详情</a></span>' +
        '</footer>' +
      '</article>';
  }

  function skeletonCards(n) {
    var one = '' +
      '<div class="cl-skel-card" aria-hidden="true">' +
        '<div class="cl-skel-row">' +
          '<div class="cl-skeleton" style="width:40px;height:40px;border-radius:50%"></div>' +
          '<div style="flex:1">' +
            '<div class="cl-skeleton" style="width:30%;height:12px"></div>' +
            '<div class="cl-skeleton" style="width:20%;height:10px;margin-top:8px"></div>' +
          '</div>' +
        '</div>' +
        '<div class="cl-skeleton cl-skel-line" style="width:92%"></div>' +
        '<div class="cl-skeleton cl-skel-line" style="width:70%"></div>' +
        '<div class="cl-skeleton cl-skel-img"></div>' +
      '</div>';
    var out = '';
    for (var i = 0; i < (n || 3); i++) out += one;
    return out;
  }

  function emptyState(opts) {
    opts = opts || {};
    return '' +
      '<div class="cl-empty">' +
        '<div class="cl-empty-art">' + (ICONS.sparkles || '') + '</div>' +
        '<div class="cl-empty-title">' + esc(opts.title || '这里空空的') + '</div>' +
        (opts.desc ? '<div class="cl-empty-desc">' + esc(opts.desc) + '</div>' : '') +
        (opts.actionHtml || '') +
      '</div>';
  }

  /* ---------------- 壳层渲染 ---------------- */
  function navItems(me) {
    var items = [
      { key: 'home', href: 'index.html', icon: 'home', label: '首页' },
      { key: 'discover', href: 'discover.html', icon: 'compass', label: '发现' },
      { key: 'publish', href: 'publish.html', icon: 'plus', label: '发布' },
      { key: 'profile', href: 'profile.html', icon: 'user', label: '我的主页' },
      { key: 'favorites', href: 'profile.html?tab=favorites', icon: 'bookmark', label: '我的收藏' }
    ];
    if (me && me.role === 'admin') {
      items.push({ key: 'admin', href: 'admin.html', icon: 'shield', label: '管理后台' });
    }
    return items;
  }

  function renderSidebar(me, active, next) {
    var links = navItems(me).map(function (it) {
      var isActive = it.key === active;
      return '<a class="cl-nav-item' + (isActive ? ' is-active' : '') + '" href="' + it.href + '" title="' + esc(it.label) + '" aria-label="' + esc(it.label) + '"' + (isActive ? ' aria-current="page"' : '') + '>' +
        '<span class="cl-nav-icon" aria-hidden="true">' + (ICONS[it.icon] || '') + '</span>' +
        '<span class="cl-nav-label">' + it.label + '</span></a>';
    }).join('');
    var registerHref = next && next !== 'index.html' ? 'register.html?next=' + encodeURIComponent(next) : 'register.html';
    var foot = me
      ? '<a class="cl-side-user" href="profile.html" title="' + esc(me.nickname) + '" aria-label="我的主页（' + esc(me.nickname) + '）">' + avatar(me, 'sm') +
          '<span class="cl-side-user-info"><span class="cl-side-user-name">' + esc(me.nickname) + '</span>' +
          '<span class="cl-side-user-role">' + (me.role === 'admin' ? '管理员' : '学号 ' + esc(me.studentId)) + '</span></span></a>'
      : '<div class="cl-side-auth"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="' + loginHref(next) + '">登录</a><a class="cl-btn cl-btn--ink cl-btn--sm" href="' + registerHref + '">注册</a></div>';
    return '' +
      '<a class="cl-brand" href="index.html" aria-label="荔园圈首页">' +
        '<img class="cl-brand-logo" src="assets/logo.svg" alt=""><span class="cl-brand-name">荔园圈</span>' +
      '</a>' +
      '<nav class="cl-nav" aria-label="主导航">' + links + '</nav>' +
      '<div class="cl-sidebar-foot">' +
        '<button type="button" class="cl-theme-btn" data-action="theme-cycle"><span class="cl-ic" data-theme-icon></span><span data-theme-label></span></button>' +
        foot +
      '</div>';
  }

  function renderUserMenu(me) {
    return '' +
      '<div class="cl-menu-wrap">' +
        '<button type="button" class="cl-avatar-btn" data-action="toggle-menu" aria-haspopup="true" aria-expanded="false" aria-controls="cl-user-menu" aria-label="用户菜单">' + avatar(me, 'md') + '</button>' +
        '<div class="cl-menu" id="cl-user-menu">' +
          '<div class="cl-menu-user"><div class="cl-menu-user-name">' + esc(me.nickname) + '</div>' +
          '<div class="cl-menu-user-id">' + (me.role === 'admin' ? '管理员' : '学号 ' + esc(me.studentId)) + '</div></div>' +
          '<div class="cl-menu-sep"></div>' +
          '<a class="cl-menu-item" href="profile.html">' + icon('user') + '我的主页</a>' +
          '<a class="cl-menu-item" href="profile.html?tab=favorites">' + icon('bookmark') + '我的收藏</a>' +
          (me.role === 'admin' ? '<a class="cl-menu-item" href="admin.html">' + icon('shield') + '管理后台</a>' : '') +
          '<div class="cl-menu-sep"></div>' +
          '<button type="button" class="cl-menu-item cl-menu-item--danger" data-action="logout">' + icon('logout') + '退出登录</button>' +
        '</div>' +
      '</div>';
  }

  function renderTopbar(me, next) {
    var registerHref = next && next !== 'index.html' ? 'register.html?next=' + encodeURIComponent(next) : 'register.html';
    return '' +
      '<a class="cl-brand cl-topbar-brand" href="index.html" aria-label="荔园圈首页">' +
        '<img class="cl-brand-logo" src="assets/logo.svg" alt=""><span class="cl-brand-name">荔园圈</span>' +
      '</a>' +
      '<form class="cl-search" role="search" action="discover.html" method="get">' +
        icon('search') +
        '<input type="search" name="q" placeholder="搜索动态、话题或同学…" aria-label="站内搜索" autocomplete="off">' +
      '</form>' +
      '<div class="cl-topbar-actions">' +
        '<a class="cl-btn cl-btn--primary cl-btn--sm cl-topbar-publish" href="publish.html" aria-label="发布动态">' + icon('plus') + '<span class="cl-topbar-publish-text">发布</span></a>' +
        '<button type="button" class="cl-icon-btn cl-topbar-theme" data-action="theme-cycle"><span class="cl-ic" data-theme-icon></span></button>' +
        (me
          ? renderUserMenu(me)
          : '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="' + loginHref(next) + '">登录</a><a class="cl-btn cl-btn--ink cl-btn--sm cl-topbar-register" href="' + registerHref + '">注册</a>') +
      '</div>';
  }

  function renderBottomNav(me, active) {
    var profileActive = active === 'profile' || active === 'favorites';
    return '' +
      '<a class="cl-bottomnav-item' + (active === 'home' ? ' is-active' : '') + '" href="index.html"' + (active === 'home' ? ' aria-current="page"' : '') + '>' + icon('home') + '<span>首页</span></a>' +
      '<a class="cl-bottomnav-item' + (active === 'discover' ? ' is-active' : '') + '" href="discover.html"' + (active === 'discover' ? ' aria-current="page"' : '') + '>' + icon('compass') + '<span>发现</span></a>' +
      '<a class="cl-bottomnav-item cl-bottomnav-publish' + (active === 'publish' ? ' is-active' : '') + '" href="publish.html" aria-label="发布动态"' + (active === 'publish' ? ' aria-current="page"' : '') + '>' + icon('plus') + '<span>发布</span></a>' +
      '<a class="cl-bottomnav-item' + (profileActive ? ' is-active' : '') + '" href="' + (me ? 'profile.html' : loginHref('profile.html')) + '"' + (profileActive ? ' aria-current="page"' : '') + '>' + icon('user') + '<span>我的</span></a>';
  }

  function defaultAccess(page) {
    if (page === 'login' || page === 'register' || page === 'forgot') return 'guest';
    if (page === 'publish' || page === 'profile') return 'authenticated';
    if (page === 'admin') return 'admin';
    return 'public';
  }

  function defaultActive(page) {
    return ['home', 'discover', 'publish', 'profile', 'user', 'admin'].indexOf(page) > -1 ? page : '';
  }

  function renderShell(me, active, next, page) {
    var sidebarEl = document.getElementById('cl-sidebar');
    var topbarEl = document.getElementById('cl-topbar');
    var bottomEl = document.getElementById('cl-bottomnav');
    if (sidebarEl) sidebarEl.innerHTML = renderSidebar(me, active, next);
    if (topbarEl) topbarEl.innerHTML = renderTopbar(me, next);
    if (bottomEl) bottomEl.innerHTML = renderBottomNav(me, active);
    if (topbarEl && page === 'discover') {
      try {
        var q = new URLSearchParams(location.search).get('q');
        var input = topbarEl.querySelector('.cl-search input');
        if (q && input) input.value = q;
      } catch { /* ignore */ }
    }
  }

  function redrawShellUser(user) {
    var state = _shellSync;
    if (!state) return;
    var topbarEl = document.getElementById('cl-topbar');
    var oldInput = topbarEl && topbarEl.querySelector('.cl-search input');
    var inputState = oldInput ? {
      value: oldInput.value,
      focused: document.activeElement === oldInput,
      start: oldInput.selectionStart,
      end: oldInput.selectionEnd
    } : null;
    renderShell(user, state.active, currentNext(), state.page);
    syncThemeButtons();
    var newInput = topbarEl && topbarEl.querySelector('.cl-search input');
    if (inputState && newInput) {
      newInput.value = inputState.value;
      if (inputState.focused) {
        newInput.focus();
        try {
          if (typeof inputState.start === 'number' && typeof inputState.end === 'number') {
            newInput.setSelectionRange(inputState.start, inputState.end);
          }
        } catch { /* ignore */ }
      }
    }
  }

  function userSnapshot(user) {
    if (!user) return { id: null, role: null, summary: '||||' };
    return {
      id: user.id,
      role: user.role,
      summary: [user.id, user.role, user.nickname, user.avatar, user.studentId].map(function (value) {
        return value == null ? '' : String(value);
      }).join('|')
    };
  }

  function hasDirtyMainInput() {
    var main = document.getElementById('cl-main');
    if (!main) return false;
    var fields = main.querySelectorAll('textarea, [contenteditable], input');
    var textTypes = ['text', 'password', 'email', 'number', 'tel', 'url', 'date', 'datetime-local', 'month', 'time', 'week'];
    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      if (field.tagName === 'TEXTAREA' && String(field.value || '').length) return true;
      if (field.hasAttribute('contenteditable') && field.getAttribute('contenteditable') !== 'false' && String(field.textContent || '').length) return true;
      if (field.tagName === 'INPUT') {
        var type = String(field.getAttribute('type') || 'text').toLowerCase();
        if (type !== 'search' && textTypes.indexOf(type) > -1 && String(field.value || '').length) return true;
      }
    }
    return false;
  }

  function requestedAuthNext() {
    try {
      return sanitizeNext(new URLSearchParams(location.search).get('next')) || 'index.html';
    } catch {
      return 'index.html';
    }
  }

  var _shellSync = null;
  var _shellSyncBound = false;
  var _sessionExpiryTimer = null;

  function scheduleSessionExpiryCheck() {
    if (_sessionExpiryTimer !== null) {
      clearTimeout(_sessionExpiryTimer);
      _sessionExpiryTimer = null;
    }
    var session;
    try { session = core.readSession(); } catch { return; }
    if (!session || session.remember !== true) return;
    var remaining = session.loginAt + core.SESSION_TTL - Date.now();
    if (remaining > 24 * 3600 * 1000) return;
    _sessionExpiryTimer = setTimeout(function () {
      _sessionExpiryTimer = null;
      checkShellSession();
    }, Math.max(0, remaining));
  }

  function checkShellSession(payload) {
    var state = _shellSync;
    if (!state || state.suspend) return;
    if (state.access === 'guest' && payload && payload.source === 'local' && (payload.reason === 'login' || payload.reason === 'register')) {
      state.suspend = true;
      return;
    }
    var nextUser;
    try { nextUser = store.currentUser(); } catch { return; }
    var previous = state.user;
    var next = userSnapshot(nextUser);
    state.user = next;
    scheduleSessionExpiryCheck();

    if (previous.id === next.id && previous.role === next.role) {
      if (previous.summary === next.summary) return;
      redrawShellUser(nextUser);
      return;
    }

    closeAllModals();
    closeAllMenus();
    if (state.access === 'guest' && nextUser) {
      location.replace(requestedAuthNext());
      return;
    }
    if (state.access === 'admin') {
      if (!nextUser) location.replace(loginHref(currentNext()));
      else if (nextUser.role !== 'admin') location.replace('index.html');
      else location.reload();
      return;
    }
    if (state.access === 'authenticated') {
      if (state.page !== 'profile' && hasDirtyMainInput()) {
        redrawShellUser(nextUser);
        toast('登录状态已在其他页面变更，请先保存草稿或重新登录', 'error', 4000);
      } else if (!nextUser) {
        location.replace(loginHref(currentNext()));
      } else {
        location.reload();
      }
      return;
    }
    if (hasDirtyMainInput()) {
      redrawShellUser(nextUser);
      toast('登录状态已在其他页面变更，请注意核对当前账号', '', 3600);
    } else {
      location.reload();
    }
  }

  function bindShellSynchronizer(context, me) {
    _shellSync = {
      page: context.page,
      active: context.active,
      access: context.access,
      user: userSnapshot(me),
      suspend: false
    };
    scheduleSessionExpiryCheck();
    if (_shellSyncBound) return;
    _shellSyncBound = true;
    store.on('auth', checkShellSession);
    store.on('change', checkShellSession);
    window.addEventListener('pageshow', checkShellSession);
    window.addEventListener('focus', checkShellSession);
    window.addEventListener('storage', function (e) {
      if (e.key === core.KEYS.SESSION || e.key === null) checkShellSession();
    });
    document.addEventListener('visibilitychange', checkShellSession);
  }

  function mountShell(opts) {
    opts = opts || {};
    applyTheme();
    initThemeWatcher();
    var page = (document.body && document.body.getAttribute('data-page')) || '';
    var access = (opts && opts.access) || defaultAccess(page);
    var active = opts && opts.active !== undefined && opts.active !== null ? String(opts.active) : defaultActive(page);
    try {
      if (page === 'profile' && active === 'profile' && new URLSearchParams(location.search).get('tab') === 'favorites') active = 'favorites';
    } catch { /* ignore */ }
    var me = store.currentUser();
    if (access === 'guest' && me) {
      location.replace(requestedAuthNext());
      return { user: me, canAccess: false };
    }
    if ((access === 'authenticated' || access === 'admin') && !me) {
      location.replace(loginHref(currentNext()));
      return { user: null, canAccess: false };
    }

    var adminDenied = access === 'admin' && me.role !== 'admin';
    renderShell(me, active, currentNext(), page);
    if (adminDenied) {
      var main = document.getElementById('cl-main');
      if (main) {
        main.innerHTML = '<div class="cl-page-head"><div><h1 class="cl-page-title">管理后台</h1>' +
          '<p class="cl-page-sub">仅管理员可访问管理后台</p></div></div>' +
          emptyState({
            title: '无访问权限',
            desc: '仅管理员可访问管理后台。',
            actionHtml: '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">返回首页</a>'
          });
      }
    }
    syncThemeButtons();
    bindGlobalDelegation();
    bindShellSynchronizer({ page: page, active: active, access: access }, me);
    if (me) { try { store.touchActive(); } catch { /* ignore */ } }
    document.documentElement.classList.add('cl-shell-ready');
    return { user: me, canAccess: !adminDenied };
  }

  /* ---------------- 全局事件委托 ---------------- */
  var _delegationBound = false;
  function closeAllMenus() {
    var menus = document.querySelectorAll('.cl-menu.is-open');
    for (var i = 0; i < menus.length; i++) menus[i].classList.remove('is-open');
    var btns = document.querySelectorAll('[data-action="toggle-menu"][aria-expanded="true"]');
    for (var j = 0; j < btns.length; j++) btns[j].setAttribute('aria-expanded', 'false');
  }

  async function handleThemeCycle() {
    var cur = getThemePref();
    var next = THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length];
    core.localSet(THEME_KEY, next);
    applyTheme(next);
    syncThemeButtons();
    toast('主题已切换为「' + themeMeta(next).label + '」');
  }

  function lockAction(btn) {
    if (btn.dataset.busy === '1') return false;
    btn.dataset.busy = '1';
    btn.disabled = true;
    return true;
  }

  function unlockAction(btn) {
    delete btn.dataset.busy;
    btn.disabled = false;
  }

  function bindGlobalDelegation() {
    if (_delegationBound) return;
    _delegationBound = true;
    bindOverlayKeyboard();

    /* 图片加载失败兜底 */
    document.addEventListener('error', function (e) {
      var t = e.target;
      if (t && t.tagName === 'IMG' && !t.dataset.fallbackApplied) {
        t.dataset.fallbackApplied = '1';
        t.src = PLACEHOLDER_IMG;
      }
    }, true);

    document.addEventListener('click', async function (e) {
      var target = e.target;
      if (!(target instanceof Element)) return;

      /* 点击菜单外部关闭菜单 */
      if (!target.closest('.cl-menu-wrap')) closeAllMenus();

      var publishLink = target.closest('a[href="publish.html"]');
      if (publishLink && publishLink.closest('#cl-topbar, #cl-sidebar, #cl-bottomnav') && !store.currentUser()) {
        e.preventDefault();
        closeAllMenus();
        requireLogin('登录后即可发布图文动态。', { next: 'publish.html' });
        return;
      }

      var btn = target.closest('[data-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');

      if (action === 'toggle-menu') {
        var menu = btn.parentElement && btn.parentElement.querySelector('.cl-menu');
        if (!menu) return;
        var willOpen = !menu.classList.contains('is-open');
        closeAllMenus();
        if (willOpen) {
          menu.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
        }
        return;
      }

      if (action === 'theme-cycle') {
        handleThemeCycle();
        return;
      }

      if (action === 'logout') {
        if (!lockAction(btn)) return;
        try {
          closeAllMenus();
          var yes = await confirmDialog({ title: '退出登录？', message: '退出后将以游客身份继续浏览，随时可以重新登录。', confirmText: '退出登录', danger: true });
          if (!yes) return;
          if (_shellSync) _shellSync.suspend = true;
          try {
            store.logout();
          } catch (err) {
            if (_shellSync) _shellSync.suspend = false;
            throw err;
          }
          closeAllModals();
          closeAllMenus();
          toast('已退出登录', 'success');
          var page = (_shellSync && _shellSync.page) || document.body.getAttribute('data-page');
          var access = _shellSync && _shellSync.access;
          var isProtected = access === 'authenticated' || access === 'admin' || page === 'publish' || page === 'profile' || page === 'admin';
          setTimeout(function () {
            if (isProtected) location.replace('index.html');
            else location.reload();
          }, 350);
        } finally {
          unlockAction(btn);
        }
        return;
      }

      if (action === 'like') {
        if (!lockAction(btn)) return;
        try {
          if (!requireLogin('登录后才能点赞喜欢的内容。')) return;
          var res = await store.toggleLike(id);
          if (!res.ok) { toast(res.error || '操作失败', 'error'); return; }
          btn.classList.toggle('is-liked', res.liked);
          btn.setAttribute('aria-pressed', res.liked ? 'true' : 'false');
          var c = btn.querySelector('[data-like-count]');
          if (c) c.textContent = res.likeCount;
          if (res.liked) {
            btn.classList.remove('is-bump');
            void btn.offsetWidth;
            btn.classList.add('is-bump');
          }
        } finally {
          unlockAction(btn);
        }
        return;
      }

      if (action === 'favorite') {
        if (!lockAction(btn)) return;
        try {
          if (!requireLogin('登录后才能收藏喜欢的动态。')) return;
          var fres = await store.toggleFavorite(id);
          if (!fres.ok) { toast(fres.error || '操作失败', 'error'); return; }
          btn.classList.toggle('is-active', fres.favorited);
          btn.setAttribute('aria-pressed', fres.favorited ? 'true' : 'false');
          var fc = btn.querySelector('[data-fav-count]');
          if (fc) fc.textContent = fres.favoriteCount > 0 ? fres.favoriteCount : '收藏';
          toast(fres.favorited ? '已收藏，可在「我的收藏」查看' : '已取消收藏', fres.favorited ? 'success' : '');
        } finally {
          unlockAction(btn);
        }
        return;
      }

      if (action === 'repost') {
        if (!lockAction(btn)) return;
        try {
          if (!requireLogin('登录后才能转发动态。')) return;
          var rres = await store.repost(id);
          if (!rres.ok) { toast(rres.error || '操作失败', 'error'); return; }
          btn.classList.toggle('is-active', rres.reposted);
          btn.setAttribute('aria-pressed', rres.reposted ? 'true' : 'false');
          var rc = btn.querySelector('[data-repost-count]');
          if (rc) rc.textContent = rres.repostCount > 0 ? rres.repostCount : '转发';
          toast(rres.reposted ? '已转发这条动态' : '已取消转发', rres.reposted ? 'success' : '');
        } finally {
          unlockAction(btn);
        }
        return;
      }

      if (action === 'delete-post') {
        if (!lockAction(btn)) return;
        try {
          if (!requireLogin('请先登录')) return;
          var okDel = await confirmDialog({ title: '删除这条动态？', message: '删除后无法恢复，相关的评论、点赞和收藏也会一并消失。', confirmText: '删除', danger: true });
          if (!okDel) return;
          var dres = await store.deletePost(id);
          if (!dres.ok) { toast(dres.error || '删除失败', 'error'); return; }
          var card = btn.closest('.cl-postcard');
          if (card) card.parentNode.removeChild(card);
          toast('动态已删除', 'success');
          document.dispatchEvent(new CustomEvent('cl:post-deleted', { detail: { id: id } }));
        } finally {
          unlockAction(btn);
        }
      }
    });
  }

  /* ---------------- 图片压缩（上传管线共用） ---------------- */
  /**
   * 将 File 压缩为 JPEG dataURL
   * @param {File} file
   * @param {{maxSide?: number, quality?: number}} [opts]
   * @returns {Promise<{src: string, width: number, height: number}>}
   */
  function compressImage(file, opts) {
    opts = opts || {};
    var maxSide = opts.maxSide || 1080;
    var quality = opts.quality || 0.78;
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        reject(new Error('请选择图片文件'));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取图片失败，请重试')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解析失败，请更换一张图片')); };
        img.onload = function () {
          var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          try {
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve({ src: canvas.toDataURL('image/jpeg', quality), width: w, height: h });
          } catch {
            reject(new Error('图片压缩失败，请重试'));
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- 导出 ---------------- */
  const ui = {
    ICONS: ICONS,
    PLACEHOLDER_IMG: PLACEHOLDER_IMG,
    esc: esc,
    icon: icon,
    formatDateTime: formatDateTime,
    timeAgo: timeAgo,
    avatar: avatar,
    getThemePref: getThemePref,
    applyTheme: applyTheme,
    themeMeta: themeMeta,
    toast: toast,
    modal: modal,
    confirmDialog: confirmDialog,
    requireLogin: requireLogin,
    sanitizeNext: sanitizeNext,
    currentNext: currentNext,
    loginHref: loginHref,
    imageList: imageList,
    postCard: postCard,
    skeletonCards: skeletonCards,
    emptyState: emptyState,
    mountShell: mountShell,
    bindGlobalDelegation: bindGlobalDelegation,
    closeAllMenus: closeAllMenus,
    compressImage: compressImage
  };

  if (typeof window !== 'undefined') {
    window.SY = window.SY || {};
    window.SY.ui = ui;
  }

  export { ui };
