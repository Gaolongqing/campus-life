/* ============================================================
   荔园圈 · feed 模块 · 首页信息流（src/modules/feed/page.js）
   负责人：高龙青（A）
   功能：全站/关注 Tab、最新/最热排序、骨架屏、无限加载（IntersectionObserver）、
        游客欢迎条、NEW 标记 + 最新动态跑马灯、右栏（签到/热门/话题/推荐关注）
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell, restoreLikeBumps } from '../../components/shell.js';
import { esc, avatar } from '../../components/format.js';
import { icon } from '../../components/icons.js';
import { toast, requireLogin } from '../../components/overlay.js';
import { feedCard, feedSkeletonCards, emptyState, imageList } from '../../components/post-card.js';
import { render as renderCheckinCard } from './checkin.js';
import { getSeenAt, setSeenAt } from './seen.js';

  var state = {
    scope: 'all',
    sort: 'latest',
    page: 1,
    size: 6,
    total: 0,
    hasMore: true,
    loading: false,
    items: [],
    viewer: null,
    seenAt: 0,
    observer: null,
    railTimer: null,
    version: 0,
    railVersion: 0,
    marqueeVersion: 0,
    reloadQueued: false,
    seenCommitted: false,
    marqueeHtml: null,
    layoutCols: 0,
    layoutWidth: 0,
    layoutObserver: null,
    resizeFrame: 0
  };

  var els = {};
  var lastStorageToastAt = 0;
  var ratioCache = Object.create(null);
  var ratioPending = Object.create(null);

  function $(id) { return document.getElementById(id); }

  async function init() {
    try {
      await store.ready();
    } catch (error) {
      console.error('[feed] data layer initialization failed', error);
      renderFatalError(error);
      return;
    }
    mountShell({ active: 'home' });
    state.viewer = store.currentUser();
    state.seenAt = getSeenAt();

    els.list = $('feed-list');
    els.sentinel = $('feed-sentinel');
    els.end = $('feed-end');
    els.loader = $('feed-loader');
    els.banner = $('feed-guest-banner');
    els.marquee = $('feed-marquee');
    els.tabs = $('feed-tabs');
    els.sort = $('feed-sort');

    renderGuestBanner();
    bindEvents();
    setupLayoutObserver();
    refreshRail();

    store.on('auth', onStoreAuth);
    store.on('change', onStoreChange);
    store.on('storage-error', onStorageError);

    await initFeed();
  }

  function onStorageError() {
    var now = Date.now();
    if (now - lastStorageToastAt < 3000) return;
    lastStorageToastAt = now;
    toast('Failed to save local data. Check your browser storage or clear site data.', 'error');
  }

  function renderFatalError(error) {
    var main = $('cl-main');
    if (!main) return;
    var corrupt = !!(error && error.code === 'DB_CORRUPT');
    main.innerHTML =
      '<div class="cl-page-head"><div><h1 class="cl-page-title">Home</h1>' +
      '<p class="cl-page-sub">Failed to load data</p></div></div>' +
      emptyState({
        title: corrupt ? 'Local data is corrupted and cannot be loaded' : 'Page failed to initialize',
        desc: corrupt
          ? 'The local Liyuan Circle data in this browser is corrupted. You can reset the demo data to continue (this clears drafts and the login session on this device).'
          : (error && error.message) || 'Please refresh the page and try again.',
        actionHtml: corrupt
          ? '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-feed-reset-db>Reset demo data and retry</button>'
          : '<a class="cl-btn cl-btn--primary cl-btn--sm" href="index.html">Refresh page</a>'
      });
    var resetBtn = main.querySelector('[data-feed-reset-db]');
    if (!resetBtn) return;
    resetBtn.addEventListener('click', async function () {
      if (resetBtn.dataset.busy === '1') return;
      resetBtn.dataset.busy = '1';
      resetBtn.setAttribute('aria-disabled', 'true');
      resetBtn.textContent = 'Resetting…';
      var res = await store.resetDemo();
      if (res && res.ok) {
        location.reload();
        return;
      }
      delete resetBtn.dataset.busy;
      resetBtn.removeAttribute('aria-disabled');
      resetBtn.textContent = 'Reset demo data and retry';
      toast((res && res.error) || 'Reset failed, please try again later', 'error');
    });
  }

  /* ---------------- 首屏 ---------------- */
  async function initFeed() {
    var version = state.version;
    await refreshMarquee();
    if (version !== state.version) return;
    await loadPage(1, false, false);
  }

  /* ---------------- 游客欢迎条 ---------------- */
  function renderGuestBanner() {
    if (!els.banner) return;
    if (state.viewer) {
      els.banner.innerHTML = '';
      return;
    }
    els.banner.innerHTML =
      '<div class="feed-guest-banner">' +
        '<div class="feed-guest-text"><strong>Welcome to Liyuan Circle</strong> — the campus life community for SZU students. Log in to like, favorite, comment on and publish posts.</div>' +
        '<div class="feed-guest-actions">' +
          '<a class="cl-btn cl-btn--primary cl-btn--sm" href="login.html">Log in</a>' +
          '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="register.html">Register</a>' +
        '</div>' +
      '</div>';
  }

  /* ---------------- 跑马灯 ---------------- */
  function snippet(p) {
    var t = String(p.content || '').replace(/\s+/g, ' ').trim();
    if (!t) t = 'shared ' + ((p.images || []).length) + ' images';
    if (t.length > 34) t = t.slice(0, 34) + '…';
    return t;
  }

  function marqueeGroup(items, duplicate) {
    return items.map(function (p) {
      var isNew = !!state.seenAt && p.createdAt > state.seenAt;
      var author = p.author || {};
      return '<a class="feed-marquee-item' + (isNew ? ' is-new' : '') + '"' +
        (duplicate ? ' tabindex="-1"' : '') +
        ' href="post.html?id=' + encodeURIComponent(p.id) + '">' +
        '<span class="feed-marquee-dot"></span>' +
        (isNew ? '<span class="feed-marquee-newtag">NEW</span>' : '') +
        '<span>' + esc(author.nickname || 'Classmate') + ': ' + esc(snippet(p)) + '</span>' +
      '</a>';
    }).join('');
  }

  function renderMarquee(items) {
    if (!els.marquee) return;
    var top = (items || []).slice(0, 4);
    if (!top.length) {
      if (state.marqueeHtml !== '') {
        state.marqueeHtml = '';
        els.marquee.innerHTML = '';
      }
      return;
    }
    var group = marqueeGroup(top, false);
    var html =
      '<span class="feed-marquee-label">' + icon('sparkles') + 'Latest posts</span>' +
      '<div class="feed-marquee-track">' +
        '<div class="feed-marquee-inner">' +
          '<div class="feed-marquee-group">' + group + '</div>' +
          '<div class="feed-marquee-group" aria-hidden="true">' + marqueeGroup(top, true) + '</div>' +
        '</div>' +
      '</div>';
    if (state.marqueeHtml === html) return;
    state.marqueeHtml = html;
    els.marquee.innerHTML = html;
  }

  async function refreshMarquee() {
    var version = ++state.marqueeVersion;
    var viewerId = state.viewer ? state.viewer.id : null;
    try {
      var all = await store.listPosts({
        scope: 'all',
        sort: 'latest',
        page: 1,
        size: 4,
        viewerId: viewerId
      });
      if (version !== state.marqueeVersion) return false;
      renderMarquee((all && all.items) || []);
      return true;
    } catch (e) {
      if (version === state.marqueeVersion) console.error('[feed] failed to refresh marquee', e);
      return false;
    }
  }

  /* ---------------- 列表加载 ---------------- */
  function setLoadingMore(show) {
    if (!els.loader) return;
    els.loader.hidden = !show;
  }

  function getColumnCount() {
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 767px)').matches) return 1;
    var width = els.list ? els.list.clientWidth : 0;
    if (!width && typeof window !== 'undefined') width = window.innerWidth || 0;
    if (width >= 1180) return 4;
    if (width >= 840) return 3;
    if (width >= 520) return 2;
    return 1;
  }

  function preloadRatios(items) {
    var jobs = [];
    (items || []).forEach(function (p) {
      var imgs = imageList(p);
      var src = imgs.length ? imgs[0] : '';
      if (!src || ratioCache[src] || ratioPending[src]) return;
      var promise = new Promise(function (resolve) {
        var settled = false;
        var probe = new Image();
        var timer = setTimeout(function () { finish(false); }, 350);
        function finish(ok) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          delete ratioPending[src];
          if (ok && probe.naturalWidth && probe.naturalHeight) {
            ratioCache[src] = { width: probe.naturalWidth, height: probe.naturalHeight };
          }
          resolve();
        }
        probe.onload = function () { finish(true); };
        probe.onerror = function () { finish(false); };
        probe.src = src;
      });
      ratioPending[src] = promise;
      jobs.push(promise);
    });
    return jobs.length ? Promise.all(jobs) : Promise.resolve();
  }

  function makeMasonry(count) {
    var wrap = document.createElement('div');
    wrap.className = 'feed-masonry';
    wrap.style.setProperty('--feed-cols', String(count));
    for (var i = 0; i < count; i++) {
      var col = document.createElement('div');
      col.className = 'feed-masonry-col';
      col.setAttribute('data-feed-col', String(i));
      wrap.appendChild(col);
    }
    return wrap;
  }

  function shortestColumn(wrap) {
    var cols = wrap ? wrap.children : [];
    var best = cols[0] || null;
    var minHeight = Infinity;
    for (var i = 0; i < cols.length; i++) {
      var height = cols[i].offsetHeight || cols[i].scrollHeight || 0;
      if (height < minHeight) {
        minHeight = height;
        best = cols[i];
      }
    }
    return best;
  }

  function appendCardToMasonry(wrap, html) {
    var col = shortestColumn(wrap);
    if (col) col.insertAdjacentHTML('beforeend', html);
  }

  function feedCardHtml(p) {
    return feedCard(p, {
      isNew: !!state.seenAt && p.createdAt > state.seenAt,
      ratios: ratioCache
    });
  }

  function renderMasonry(items, preserveFocus) {
    var focus = preserveFocus ? captureListFocus() : null;
    var count = getColumnCount();
    state.layoutCols = count;
    state.layoutWidth = els.list.clientWidth || 0;
    var wrap = makeMasonry(count);
    els.list.innerHTML = '';
    els.list.appendChild(wrap);
    for (var i = 0; i < items.length; i++) {
      appendCardToMasonry(wrap, feedCardHtml(items[i]));
    }
    if (focus) restoreListFocus(focus);
    restoreLikeBumps(els.list);
  }

  function renderFeedSkeleton() {
    var count = getColumnCount();
    state.layoutCols = count;
    state.layoutWidth = els.list.clientWidth || 0;
    var wrap = makeMasonry(count);
    els.list.innerHTML = '';
    els.list.appendChild(wrap);
    var tpl = document.createElement('template');
    tpl.innerHTML = feedSkeletonCards(Math.max(count * 2, 4));
    var cards = Array.prototype.slice.call(tpl.content.children);
    for (var i = 0; i < cards.length; i++) {
      var col = shortestColumn(wrap);
      if (col) col.appendChild(cards[i]);
    }
  }

  function setupLayoutObserver() {
    if (state.layoutObserver) return;
    function schedule() {
      if (state.resizeFrame) return;
      state.resizeFrame = requestAnimationFrame(function () {
        state.resizeFrame = 0;
        if (!els.list || els.list.querySelector('.cl-skel-card')) return;
        if (!els.list.querySelector('.feed-masonry')) return;
        var width = els.list.clientWidth;
        if (!width || width === state.layoutWidth) return;
        var next = getColumnCount();
        if (next === state.layoutCols) {
          state.layoutWidth = width;
          return;
        }
        if (!state.items.length) return;
        renderMasonry(state.items, true);
      });
    }
    if ('ResizeObserver' in window && els.list && els.list.parentElement) {
      state.layoutObserver = new ResizeObserver(schedule);
      state.layoutObserver.observe(els.list.parentElement);
    } else {
      window.addEventListener('resize', schedule);
    }
  }

  async function loadPage(page, append, silent) {
    var snapshot = {
      scope: state.scope,
      sort: state.sort,
      page: page,
      size: state.size,
      viewerId: state.viewer ? state.viewer.id : null,
      append: !!append,
      silent: !!silent
    };
    var version = snapshot.append ? state.version : ++state.version;
    if (snapshot.append && state.loading) return;
    state.loading = true;

    if (snapshot.append) {
      setLoadingMore(true);
    } else {
      setLoadingMore(false);
      if (els.end) els.end.hidden = true;
      if (!snapshot.silent) renderFeedSkeleton();
    }

    var res = null;
    try {
      var requests = [];
      var firstPage = snapshot.append ? snapshot.page : 1;
      for (var pageNumber = firstPage; pageNumber <= snapshot.page; pageNumber++) {
        requests.push(store.listPosts({
          scope: snapshot.scope,
          sort: snapshot.sort,
          viewerId: snapshot.viewerId,
          page: pageNumber,
          size: snapshot.size
        }));
      }
      var responses = await Promise.all(requests);
      res = responses.find(function (item) { return !item || item.ok === false; }) || responses[responses.length - 1];
      if (!snapshot.append && res && res.ok !== false) {
        res = Object.assign({}, res, {
          items: responses.reduce(function (items, response) { return items.concat(response.items || []); }, [])
        });
      }
    } catch (e) {
      if (version === state.version) console.error('[feed] load failed', e);
      res = { ok: false, error: 'Failed to load, please try again later' };
    }
    if (version !== state.version) return;
    if (res && res.ok !== false && res.items && res.items.length) {
      await preloadRatios(res.items);
      if (version !== state.version) return;
    }
    state.loading = false;
    setLoadingMore(false);

    if (!res || res.ok === false) {
      var showErrorState = !snapshot.silent || !state.items.length || els.list.innerHTML.indexOf('cl-skel-card') > -1;
      if (!snapshot.append && showErrorState) {
        state.hasMore = false;
        replaceList(emptyState({ title: 'Failed to load', desc: (res && res.error) || 'Please try again later' }));
        syncObserver();
      }
      toast((res && res.error) || 'Failed to load, please try again later', 'error');
      return;
    }

    if (!snapshot.append) state.items = [];
    state.items = state.items.concat(res.items);
    state.total = res.total;
    state.page = snapshot.page;
    state.hasMore = !!res.hasMore;

    renderList(res.items, snapshot.append);
    updateEnd();
    syncObserver();
    if (!snapshot.append) commitSeen();
  }

  function commitSeen() {
    if (state.seenCommitted) return;
    state.seenCommitted = true;
    var committedAt = Date.now();
    state.seenAt = committedAt;
    setSeenAt(committedAt);
  }

  function captureListFocus() {
    var active = document.activeElement;
    if (!active || !els.list.contains(active)) return null;
    var card = active.closest('[data-post-id]');
    return {
      postId: card ? card.getAttribute('data-post-id') : '',
      action: active.getAttribute('data-action') || '',
      id: active.getAttribute('data-id') || '',
      href: active.tagName === 'A' ? active.getAttribute('href') || '' : '',
      ariaLabel: active.getAttribute('aria-label') || ''
    };
  }

  function restoreListFocus(snapshot) {
    if (!snapshot) return;
    var candidates = els.list.querySelectorAll('[data-action], a[href]');
    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i];
      var card = candidate.closest('[data-post-id]');
      if ((card ? card.getAttribute('data-post-id') : '') !== snapshot.postId) continue;
      if ((candidate.getAttribute('data-action') || '') !== snapshot.action) continue;
      if ((candidate.getAttribute('data-id') || '') !== snapshot.id) continue;
      if ((candidate.tagName === 'A' ? candidate.getAttribute('href') || '' : '') !== snapshot.href) continue;
      if ((candidate.getAttribute('aria-label') || '') !== snapshot.ariaLabel) continue;
      try { candidate.focus({ preventScroll: true }); } catch { candidate.focus(); }
      return;
    }
    var selectedTab = els.tabs && els.tabs.querySelector('.cl-tab[aria-selected="true"]');
    if (selectedTab) {
      try { selectedTab.focus({ preventScroll: true }); } catch { selectedTab.focus(); }
    }
  }

  function replaceList(html) {
    var focus = captureListFocus();
    els.list.innerHTML = html;
    restoreListFocus(focus);
    restoreLikeBumps(els.list);
  }

  function renderList(items, append) {
    if (!items.length && !append) {
      replaceList(renderEmpty());
      state.layoutCols = 0;
      return;
    }
    if (append && els.list.querySelector('.feed-masonry')) {
      var wrap = els.list.querySelector('.feed-masonry');
      for (var i = 0; i < items.length; i++) {
        appendCardToMasonry(wrap, feedCardHtml(items[i]));
      }
      restoreLikeBumps(els.list);
      return;
    }
    renderMasonry(items, true);
  }

  function renderEmpty() {
    if (state.scope === 'following') {
      return emptyState({
        title: 'No new posts from your Following list',
        desc: 'Visit Discover to find classmates you like; once you follow them, their posts will show up here.',
        actionHtml: '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="discover.html">Explore Discover</a>'
      });
    }
    if (state.sort === 'hot') {
      return emptyState({
        title: 'No posts yet',
        desc: 'There is no content to rank by heat yet.',
        actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">' + icon('plus') + 'Publish your first post</a>'
      });
    }
    return emptyState({
      title: 'No posts yet',
      desc: 'Be the first to share your campus life.',
      actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">' + icon('plus') + 'Publish your first post</a>'
    });
  }

  function updateEnd() {
    if (!els.end) return;
    els.end.hidden = !(state.hasMore === false && state.items.length > 0);
  }

  function setupObserver() {
    if (state.observer) return;
    if (!('IntersectionObserver' in window) || !els.sentinel) return;
    state.observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && state.hasMore && !state.loading) {
          loadPage(state.page + 1, true, false);
        }
      });
    }, { rootMargin: '320px 0px' });
  }

  function syncObserver() {
    if (!state.observer) setupObserver();
    if (!state.observer || !els.sentinel) return;
    state.observer.unobserve(els.sentinel);
    if (state.hasMore) state.observer.observe(els.sentinel);
  }

  /* ---------------- 事件 ---------------- */
  function bindEvents() {
    if (els.list) {
      els.list.addEventListener('load', function (e) {
        var img = e.target;
        if (!img || img.tagName !== 'IMG' || !img.closest) return;
        var media = img.closest('.feed-card-media');
        if (!media || !img.naturalWidth || !img.naturalHeight) return;
        var src = img.getAttribute('src') || '';
        if (src) ratioCache[src] = { width: img.naturalWidth, height: img.naturalHeight };
        media.style.aspectRatio = img.naturalWidth + ' / ' + img.naturalHeight;
      }, true);
    }

    if (els.tabs) {
      els.tabs.addEventListener('click', function (e) {
        var btn = e.target.closest('.cl-tab');
        if (!btn) return;
        var scope = btn.getAttribute('data-scope');
        if (!scope || scope === state.scope) return;
        if (scope === 'following' && !store.currentUser()) {
          requireLogin('Log in to view the Following feed. Follow classmates you like and their updates will appear here.');
          return;
        }
        state.scope = scope;
        syncTabs();
        loadPage(1, false, false);
      });

      els.tabs.addEventListener('keydown', function (e) {
        var key = e.key;
        if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return;
        var tabList = Array.prototype.slice.call(els.tabs.querySelectorAll('.cl-tab'));
        var current = tabList.indexOf(document.activeElement);
        if (current === -1) return;
        e.preventDefault();
        var next = current;
        if (key === 'ArrowRight') next = (current + 1) % tabList.length;
        else if (key === 'ArrowLeft') next = (current - 1 + tabList.length) % tabList.length;
        else if (key === 'Home') next = 0;
        else next = tabList.length - 1;
        tabList[next].focus();
        tabList[next].click();
      });
    }

    if (els.sort) {
      els.sort.addEventListener('change', function () {
        state.sort = els.sort.value === 'hot' ? 'hot' : 'latest';
        loadPage(1, false, false);
      });
    }

    var railUsers = $('rail-users');
    if (railUsers) {
      railUsers.addEventListener('click', async function (e) {
        var btn = e.target.closest('[data-rail-follow]');
        if (!btn || btn.dataset.busy === '1') return;
        if (!store.currentUser()) {
          requireLogin('Log in to follow classmates.');
          return;
        }
        var uid = btn.getAttribute('data-rail-follow');
        btn.dataset.busy = '1';
        btn.setAttribute('aria-disabled', 'true');
        try {
          var r = await store.follow(uid);
          if (!r.ok) {
            toast(r.error || 'Failed to follow', 'error');
            return;
          }
          toast('Followed — switch to Following to see their updates', 'success');
        } finally {
          delete btn.dataset.busy;
          btn.removeAttribute('aria-disabled');
        }
      });
    }

  }

  function syncTabs() {
    if (!els.tabs) return;
    var tabs = els.tabs.querySelectorAll('.cl-tab');
    for (var i = 0; i < tabs.length; i++) {
      var active = tabs[i].getAttribute('data-scope') === state.scope;
      tabs[i].classList.toggle('is-active', active);
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  function syncViewer() {
    state.viewer = store.currentUser();
    if (!state.viewer && state.scope === 'following') {
      state.scope = 'all';
      syncTabs();
    }
    renderGuestBanner();
  }

  function onStoreAuth() {
    syncViewer();
    invalidateForStoreEvent();
  }

  function onStoreChange(event) {
    syncViewer();
    var reason = event && event.reason;
    if (reason === 'active' || reason === 'visit' || reason === 'visit-user') return;
    if (reason === 'checkin') {
      scheduleRailRefresh();
      return;
    }
    invalidateForStoreEvent();
  }

  function invalidateForStoreEvent() {
    state.version++;
    state.marqueeVersion++;
    scheduleFeedReload();
    scheduleRailRefresh();
  }

  function scheduleRailRefresh() {
    state.railVersion++;
    clearTimeout(state.railTimer);
    state.railTimer = setTimeout(refreshRail, 250);
  }

  function scheduleFeedReload() {
    if (state.reloadQueued) return;
    state.reloadQueued = true;
    Promise.resolve().then(async function () {
      state.reloadQueued = false;
      var version = state.version;
      await refreshMarquee();
      if (version !== state.version) return;
      await loadPage(state.page, false, true);
    });
  }

  /* ---------------- 右栏 ---------------- */
  function renderCheckin() {
    var el = $('rail-checkin');
    if (el) renderCheckinCard(el);
  }

  async function refreshRail() {
    var version = ++state.railVersion;
    renderCheckin();
    renderHot(version);
    renderTopics(version);
    renderUsers(version);
  }

  async function renderHot(version) {
    var el = $('rail-hot');
    if (!el) return;
    var res = await store.listPosts({
      scope: 'all',
      sort: 'hot',
      page: 1,
      size: 5,
      viewerId: state.viewer ? state.viewer.id : null
    });
    if (version !== state.railVersion) return;
    var head =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('flame') + 'Hot posts</span>' +
        '<span class="cl-card-more">By heat</span>' +
      '</div>';
    if (!res || res.ok === false) {
      el.innerHTML = head + '<div class="feed-rail-empty">' + esc((res && res.error) || 'Failed to load hot posts, please try again later') + '</div>';
      return;
    }
    var items = res.items || [];
    var body = items.length
      ? items.map(function (p, i) {
          var heat = Math.round(p.hotScore || 0);
          return '<a class="feed-rank-item" href="post.html?id=' + encodeURIComponent(p.id) + '">' +
            '<span class="feed-rank-no">' + (i + 1) + '</span>' +
            '<span class="feed-rank-text">' + esc(snippet(p)) + '</span>' +
            '<span class="feed-rank-heat">' + heat + ' heat</span>' +
          '</a>';
        }).join('')
      : '<div class="feed-rail-empty">No posts yet</div>';
    el.innerHTML = head + body;
  }

  async function renderTopics(version) {
    var el = $('rail-topics');
    if (!el) return;
    var res = await store.getHotTopics(6);
    if (version !== state.railVersion) return;
    var items = res && res.items ? res.items : [];
    var body = items.length
      ? items.map(function (t) {
          return '<a class="feed-topic-item" href="discover.html?topic=' + encodeURIComponent(t.topic) + '">' +
            '<span class="feed-topic-name">' + esc(t.topic) + '</span>' +
            '<span class="feed-topic-count">' + t.count + (t.count === 1 ? ' post' : ' posts') + '</span>' +
          '</a>';
        }).join('')
      : '<div class="feed-rail-empty">No topics yet — add #topics when you publish a post</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('sparkles') + 'Hot topics</span>' +
        '<a class="cl-card-more" href="discover.html">Explore</a>' +
      '</div>' + body;
  }

  async function renderUsers(version) {
    var el = $('rail-users');
    if (!el) return;
    var res = await store.getRecommendedUsers(3);
    if (version !== state.railVersion) return;
    var items = res && res.items ? res.items : [];
    var body = items.length
      ? items.map(function (u) {
          return '<div class="feed-user-item">' +
            '<a href="user.html?id=' + encodeURIComponent(u.id) + '" aria-label="View the profile of ' + esc(u.nickname) + '">' + avatar(u, 'sm') + '</a>' +
            '<a class="feed-user-info" href="user.html?id=' + encodeURIComponent(u.id) + '">' +
              '<div class="feed-user-name">' + esc(u.nickname) + '</div>' +
              '<div class="feed-user-desc">' + esc(u.reason || '') + '</div>' +
            '</a>' +
            '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-rail-follow="' + esc(u.id) + '">+ Follow</button>' +
          '</div>';
        }).join('')
      : '<div class="feed-rail-empty">You already follow all suggested classmates</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('users') + 'Suggested follows</span>' +
      '</div>' + body;
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    init().catch(function (e) { console.error('[feed] initialization failed', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
