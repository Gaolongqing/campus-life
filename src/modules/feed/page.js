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
import { postCard, skeletonCards, emptyState } from '../../components/post-card.js';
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
    seenCommitted: false
  };

  var els = {};

  function $(id) { return document.getElementById(id); }

  async function init() {
    await store.ready();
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
    refreshRail();

    store.on('auth', onStoreAuth);
    store.on('change', onStoreChange);

    await initFeed();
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
        '<div class="feed-guest-text"><strong>欢迎来到荔园圈</strong> — 深大人的校园生活圈。登录后可以点赞、收藏、评论和发布动态。</div>' +
        '<div class="feed-guest-actions">' +
          '<a class="cl-btn cl-btn--primary cl-btn--sm" href="login.html">登录</a>' +
          '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="register.html">注册</a>' +
        '</div>' +
      '</div>';
  }

  /* ---------------- 跑马灯 ---------------- */
  function snippet(p) {
    var t = String(p.content || '').replace(/\s+/g, ' ').trim();
    if (!t) t = '分享了 ' + ((p.images || []).length) + ' 张图片';
    if (t.length > 34) t = t.slice(0, 34) + '…';
    return t;
  }

  function renderMarquee(items) {
    if (!els.marquee) return;
    var top = (items || []).slice(0, 4);
    if (!top.length) {
      els.marquee.innerHTML = '';
      return;
    }
    var group = top.map(function (p) {
      var isNew = !!state.seenAt && p.createdAt > state.seenAt;
      var author = p.author || {};
      return '<a class="feed-marquee-item' + (isNew ? ' is-new' : '') + '" href="post.html?id=' + encodeURIComponent(p.id) + '">' +
        '<span class="feed-marquee-dot"></span>' +
        (isNew ? '<span class="feed-marquee-newtag">NEW</span>' : '') +
        '<span>' + esc(author.nickname || '同学') + '：' + esc(snippet(p)) + '</span>' +
      '</a>';
    }).join('');

    els.marquee.innerHTML =
      '<span class="feed-marquee-label">' + icon('sparkles') + '最新动态</span>' +
      '<div class="feed-marquee-track">' +
        '<div class="feed-marquee-inner">' +
          '<div class="feed-marquee-group">' + group + '</div>' +
          '<div class="feed-marquee-group" aria-hidden="true">' + group + '</div>' +
        '</div>' +
      '</div>';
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
      if (!state.seenCommitted) {
        state.seenCommitted = true;
        setSeenAt(Date.now());
      }
      return true;
    } catch (e) {
      if (version === state.marqueeVersion) console.error('[feed] 刷新跑马灯失败', e);
      return false;
    }
  }

  /* ---------------- 列表加载 ---------------- */
  function setLoadingMore(show) {
    if (!els.loader) return;
    els.loader.hidden = !show;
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
      if (!snapshot.silent) els.list.innerHTML = skeletonCards(3);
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
      if (version === state.version) console.error('[feed] 加载失败', e);
      res = { ok: false, error: '加载失败，请稍后重试' };
    }
    if (version !== state.version) return;
    state.loading = false;
    setLoadingMore(false);

    if (!res || res.ok === false) {
      var showErrorState = !snapshot.silent || !state.items.length || els.list.innerHTML.indexOf('cl-skel-card') > -1;
      if (!snapshot.append && showErrorState) {
        state.hasMore = false;
        replaceList(emptyState({ title: '加载失败', desc: (res && res.error) || '请稍后重试' }));
        syncObserver();
      }
      toast((res && res.error) || '加载失败，请稍后重试', 'error');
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
      return;
    }
    var html = items.map(function (p) {
      return postCard(p, { isNew: !!state.seenAt && p.createdAt > state.seenAt });
    }).join('');
    if (append) els.list.insertAdjacentHTML('beforeend', html);
    else replaceList(html);
  }

  function renderEmpty() {
    if (state.scope === 'following') {
      return emptyState({
        title: '关注列表里还没有新动态',
        desc: '去发现页看看感兴趣的同学，关注之后 TA 的动态会出现在这里。',
        actionHtml: '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="discover.html">去发现页逛逛</a>'
      });
    }
    if (state.sort === 'hot') {
      return emptyState({
        title: '暂时没有动态',
        desc: '还没有可以参与热度排序的内容。',
        actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">' + icon('plus') + '发布第一条动态</a>'
      });
    }
    return emptyState({
      title: '还没有动态',
      desc: '成为第一个分享校园生活的人吧。',
      actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">' + icon('plus') + '发布第一条动态</a>'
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
    if (els.tabs) {
      els.tabs.addEventListener('click', function (e) {
        var btn = e.target.closest('.cl-tab');
        if (!btn) return;
        var scope = btn.getAttribute('data-scope');
        if (!scope || scope === state.scope) return;
        if (scope === 'following' && !store.currentUser()) {
          requireLogin('登录后才能查看关注动态，关注喜欢的同学即可在这里看到 TA 的更新。');
          return;
        }
        state.scope = scope;
        syncTabs();
        loadPage(1, false, false);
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
          requireLogin('登录后才能关注同学。');
          return;
        }
        var uid = btn.getAttribute('data-rail-follow');
        btn.dataset.busy = '1';
        btn.setAttribute('aria-disabled', 'true');
        try {
          var r = await store.follow(uid);
          if (!r.ok) {
            toast(r.error || '关注失败', 'error');
            return;
          }
          toast('已关注，切换到「关注动态」就能看到 TA 的更新', 'success');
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
    var items = res && res.items ? res.items : [];
    var body = items.length
      ? items.map(function (p, i) {
          var heat = Math.round(p.hotScore || 0);
          return '<a class="feed-rank-item" href="post.html?id=' + encodeURIComponent(p.id) + '">' +
            '<span class="feed-rank-no">' + (i + 1) + '</span>' +
            '<span class="feed-rank-text">' + esc(snippet(p)) + '</span>' +
            '<span class="feed-rank-heat">' + heat + ' 热度</span>' +
          '</a>';
        }).join('')
      : '<div class="feed-rail-empty">暂时还没有动态</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('flame') + '热门推荐</span>' +
        '<span class="cl-card-more">按互动热度</span>' +
      '</div>' + body;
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
            '<span class="feed-topic-count">' + t.count + ' 条动态</span>' +
          '</a>';
        }).join('')
      : '<div class="feed-rail-empty">还没有话题，发布动态时带上 #话题 试试</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('sparkles') + '热门话题</span>' +
        '<a class="cl-card-more" href="discover.html">去发现</a>' +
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
            '<a href="user.html?id=' + encodeURIComponent(u.id) + '" aria-label="查看 ' + esc(u.nickname) + ' 的主页">' + avatar(u, 'sm') + '</a>' +
            '<a class="feed-user-info" href="user.html?id=' + encodeURIComponent(u.id) + '">' +
              '<div class="feed-user-name">' + esc(u.nickname) + '</div>' +
              '<div class="feed-user-desc">' + esc(u.reason || '') + '</div>' +
            '</a>' +
            '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-rail-follow="' + esc(u.id) + '">+ 关注</button>' +
          '</div>';
        }).join('')
      : '<div class="feed-rail-empty">已经关注了所有推荐的同学</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('users') + '推荐关注</span>' +
      '</div>' + body;
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    init().catch(function (e) { console.error('[feed] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
