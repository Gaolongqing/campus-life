/* ============================================================
   荔园圈 · 公共壳层与全局事件委托
   ============================================================ */

import { store } from '../core/index.js';
import { core } from '../core/store-core.js';
import { ICONS, PLACEHOLDER_IMG, icon } from './icons.js';
import { esc, avatar } from './format.js';
import { sanitizeNext, currentNext, loginHref } from './routing.js';
import { applyTheme, initThemeWatcher, syncThemeButtons, handleThemeCycle } from './theme.js';
import { toast, confirmDialog, requireLogin, closeAllMenus, closeAllModals, bindOverlayKeyboard } from './overlay.js';
import { emptyState } from './post-card.js';

/* ---------------- 壳层渲染 ---------------- */
  function navItems(me) {
    var items = [
      { key: 'home', href: 'index.html', icon: 'home', label: 'Home' },
      { key: 'discover', href: 'discover.html', icon: 'compass', label: 'Discover' },
      { key: 'publish', href: 'publish.html', icon: 'plus', label: 'Publish' },
      { key: 'profile', href: 'profile.html', icon: 'user', label: 'My profile' },
      { key: 'favorites', href: 'profile.html?tab=favorites', icon: 'bookmark', label: 'My favorites' }
    ];
    if (me && me.role === 'admin') {
      items.push({ key: 'admin', href: 'admin.html', icon: 'shield', label: 'Admin Console' });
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
      ? '<a class="cl-side-user" href="profile.html" title="' + esc(me.nickname) + '" aria-label="My profile (' + esc(me.nickname) + ')">' + avatar(me, 'sm') +
          '<span class="cl-side-user-info"><span class="cl-side-user-name">' + esc(me.nickname) + '</span>' +
          '<span class="cl-side-user-role">' + (me.role === 'admin' ? 'Administrator' : 'Student ID ' + esc(me.studentId)) + '</span></span></a>'
      : '<div class="cl-side-auth"><a class="cl-btn cl-btn--ghost cl-btn--sm" href="' + loginHref(next) + '" title="Log in" aria-label="Log in">' + icon('user') + '<span class="cl-side-auth-label">Log in</span></a><a class="cl-btn cl-btn--ink cl-btn--sm" href="' + registerHref + '" title="Register" aria-label="Register">' + icon('plus') + '<span class="cl-side-auth-label">Register</span></a></div>';
    return '' +
      '<a class="cl-brand" href="index.html" aria-label="Liyuan Circle home">' +
        '<img class="cl-brand-logo" src="assets/logo.svg" alt=""><span class="cl-brand-name">Liyuan Circle</span>' +
      '</a>' +
      '<nav class="cl-nav" aria-label="Main navigation">' + links + '</nav>' +
      '<div class="cl-sidebar-foot">' +
        '<button type="button" class="cl-theme-btn" data-action="theme-cycle"><span class="cl-ic" data-theme-icon></span><span data-theme-label></span></button>' +
        foot +
      '</div>';
  }

  function renderUserMenu(me) {
    return '' +
      '<div class="cl-menu-wrap">' +
        '<button type="button" class="cl-avatar-btn" data-action="toggle-menu" aria-haspopup="true" aria-expanded="false" aria-controls="cl-user-menu" aria-label="User menu">' + avatar(me, 'md') + '</button>' +
        '<div class="cl-menu" id="cl-user-menu">' +
          '<div class="cl-menu-user"><div class="cl-menu-user-name">' + esc(me.nickname) + '</div>' +
          '<div class="cl-menu-user-id">' + (me.role === 'admin' ? 'Administrator' : 'Student ID ' + esc(me.studentId)) + '</div></div>' +
          '<div class="cl-menu-sep"></div>' +
          '<a class="cl-menu-item" href="profile.html">' + icon('user') + 'My profile</a>' +
          '<a class="cl-menu-item" href="profile.html?tab=favorites">' + icon('bookmark') + 'My favorites</a>' +
          (me.role === 'admin' ? '<a class="cl-menu-item" href="admin.html">' + icon('shield') + 'Admin Console</a>' : '') +
          '<div class="cl-menu-sep"></div>' +
          '<button type="button" class="cl-menu-item cl-menu-item--danger" data-action="logout">' + icon('logout') + 'Log out</button>' +
        '</div>' +
      '</div>';
  }

  function renderTopbar(me, next) {
    var registerHref = next && next !== 'index.html' ? 'register.html?next=' + encodeURIComponent(next) : 'register.html';
    return '' +
      '<a class="cl-brand cl-topbar-brand" href="index.html" aria-label="Liyuan Circle home">' +
        '<img class="cl-brand-logo" src="assets/logo.svg" alt=""><span class="cl-brand-name">Liyuan Circle</span>' +
      '</a>' +
      '<form class="cl-search" role="search" action="discover.html" method="get">' +
        icon('search') +
        '<input type="search" name="q" placeholder="Search posts, topics or classmates…" aria-label="Search the site" autocomplete="off">' +
      '</form>' +
      '<div class="cl-topbar-actions">' +
        '<a class="cl-btn cl-btn--primary cl-btn--sm cl-topbar-publish" href="publish.html" aria-label="Publish a post">' + icon('plus') + '<span class="cl-topbar-publish-text">Publish</span></a>' +
        '<button type="button" class="cl-icon-btn cl-topbar-theme" data-action="theme-cycle"><span class="cl-ic" data-theme-icon></span></button>' +
        (me
          ? renderUserMenu(me)
          : '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="' + loginHref(next) + '">Log in</a><a class="cl-btn cl-btn--ink cl-btn--sm cl-topbar-register" href="' + registerHref + '">Register</a>') +
      '</div>';
  }

  function renderBottomNav(me, active) {
    var profileActive = active === 'profile' || active === 'favorites';
    return '' +
      '<a class="cl-bottomnav-item' + (active === 'home' ? ' is-active' : '') + '" href="index.html"' + (active === 'home' ? ' aria-current="page"' : '') + '>' + icon('home') + '<span>Home</span></a>' +
      '<a class="cl-bottomnav-item' + (active === 'discover' ? ' is-active' : '') + '" href="discover.html"' + (active === 'discover' ? ' aria-current="page"' : '') + '>' + icon('compass') + '<span>Discover</span></a>' +
      '<a class="cl-bottomnav-item cl-bottomnav-publish' + (active === 'publish' ? ' is-active' : '') + '" href="publish.html" aria-label="Publish a post"' + (active === 'publish' ? ' aria-current="page"' : '') + '>' + icon('plus') + '<span>Publish</span></a>' +
      '<a class="cl-bottomnav-item' + (profileActive ? ' is-active' : '') + '" href="' + (me ? 'profile.html' : loginHref('profile.html')) + '"' + (profileActive ? ' aria-current="page"' : '') + '>' + icon('user') + '<span>Me</span></a>';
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
        toast('Your login status changed in another tab. Save your draft or log in again first.', 'error', 4000);
      } else if (!nextUser) {
        location.replace(loginHref(currentNext()));
      } else {
        location.reload();
      }
      return;
    }
    if (hasDirtyMainInput()) {
      redrawShellUser(nextUser);
      toast('Your login status changed in another tab. Please check the current account.', '', 3600);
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
    window.addEventListener('focus', function () {
      if (!window.BroadcastChannel) checkShellSession();
    });
    window.addEventListener('storage', function (e) {
      if (!window.BroadcastChannel && (e.key === core.KEYS.SESSION || e.key === null)) checkShellSession();
    });
    document.addEventListener('visibilitychange', function () {
      if (!window.BroadcastChannel) checkShellSession();
    });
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
        main.innerHTML = '<div class="cl-page-head"><div><h1 class="cl-page-title">Admin Console</h1>' +
          '<p class="cl-page-sub">Only administrators can access the Admin Console</p></div></div>' +
          emptyState({
            title: 'No access',
            desc: 'Only administrators can access the Admin Console.',
            actionHtml: '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">Back to home</a>'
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
  var _likeBumps = Object.create(null);

  function finishLikeBump(id) {
    var entry = _likeBumps[id];
    if (!entry) return;
    clearTimeout(entry.timer);
    delete _likeBumps[id];
    var current = document.querySelectorAll('.cl-action--like[data-action="like"]');
    for (var i = 0; i < current.length; i++) {
      if (current[i].getAttribute('data-id') === id) current[i].classList.remove('is-bump');
    }
  }

  function bumpLike(id) {
    if (!id) return;
    if (_likeBumps[id]) clearTimeout(_likeBumps[id].timer);
    var entry = { timer: null };
    _likeBumps[id] = entry;
    restoreLikeBumps(document);
    entry.timer = setTimeout(function () { finishLikeBump(id); }, 500);
  }

  function restoreLikeBumps(root) {
    if (!root || !root.querySelectorAll) return;
    var buttons = root.querySelectorAll('.cl-action--like[data-action="like"]');
    for (var i = 0; i < buttons.length; i++) {
      if (_likeBumps[buttons[i].getAttribute('data-id')]) buttons[i].classList.add('is-bump');
    }
  }

  function lockAction(btn) {
    if (btn.dataset.busy === '1') return false;
    btn.dataset.busy = '1';
    btn.setAttribute('aria-disabled', 'true');
    return true;
  }

  function unlockAction(btn) {
    delete btn.dataset.busy;
    btn.removeAttribute('aria-disabled');
  }

  function bindGlobalDelegation() {
    if (_delegationBound) return;
    _delegationBound = true;
    bindOverlayKeyboard();

    document.addEventListener('animationend', function (e) {
      var btn = e.target && e.target.closest && e.target.closest('.cl-action--like.is-bump');
      if (btn) finishLikeBump(btn.getAttribute('data-id'));
    });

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
        requireLogin('Log in to publish image and text posts.', { next: 'publish.html' });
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
          var yes = await confirmDialog({ title: 'Log out?', message: 'You will continue browsing as a guest and can log in again at any time.', confirmText: 'Log out', danger: true });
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
          toast('Logged out', 'success');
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
          if (!requireLogin('Log in to like posts you enjoy.')) return;
          var res = await store.toggleLike(id);
          if (!res.ok) { toast(res.error || 'Something went wrong', 'error'); return; }
          if (res.liked) bumpLike(id);
          else finishLikeBump(id);
        } finally {
          unlockAction(btn);
        }
        return;
      }

      if (action === 'favorite') {
        if (!lockAction(btn)) return;
        try {
          if (!requireLogin('Log in to favorite posts you like.')) return;
          var fres = await store.toggleFavorite(id);
          if (!fres.ok) { toast(fres.error || 'Something went wrong', 'error'); return; }
          toast(fres.favorited ? 'Added to favorites — view it in My favorites' : 'Removed from favorites', fres.favorited ? 'success' : '');
        } finally {
          unlockAction(btn);
        }
        return;
      }

      if (action === 'repost') {
        if (!lockAction(btn)) return;
        try {
          if (!requireLogin('Log in to repost posts.')) return;
          var rres = await store.repost(id);
          if (!rres.ok) { toast(rres.error || 'Something went wrong', 'error'); return; }
          toast(rres.reposted ? 'Reposted' : 'Repost removed', rres.reposted ? 'success' : '');
        } finally {
          unlockAction(btn);
        }
        return;
      }

      if (action === 'delete-post') {
        if (!lockAction(btn)) return;
        try {
          if (!requireLogin('Please log in first')) return;
          var okDel = await confirmDialog({ title: 'Delete this post?', message: 'This cannot be undone. Its comments, likes and favorites will be removed as well.', confirmText: 'Delete', danger: true });
          if (!okDel) return;
          var dres = await store.deletePost(id);
          if (!dres.ok) { toast(dres.error || 'Failed to delete', 'error'); return; }
          toast('Post deleted', 'success');
        } finally {
          unlockAction(btn);
        }
      }
    });
  }

export { mountShell, bindGlobalDelegation, restoreLikeBumps };
