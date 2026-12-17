/* ============================================================
   荔园圈 · feed 模块 · 首页信息流（src/modules/feed/page.js）
   负责人：高龙青（A）
   功能：全站/关注 Tab、最新/最热排序、骨架屏、无限加载（IntersectionObserver）、
        游客欢迎条、NEW 标记 + 最新动态跑马灯、右栏（签到/热门/话题/推荐关注）
   ============================================================ */

import { store } from '../../core/index.js';
import { ui } from '../../components/ui.js';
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
    newIds: {},
    viewer: null,
    seenAt: 0,
    observer: null,
    railTimer: null
  };

  var els = {};

  function $(id) { return document.getElementById(id); }

  async function init() {
    await store.ready();
    ui.mountShell({ active: 'home' });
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
    renderCheckin();
    refreshRail();
    initFeed();
    setupObserver();

    store.on('change', onStoreChange);
  }

  /* ---------------- 首屏 ---------------- */
  async function initFeed() {
    try {
      var all = await store.listPosts({
        scope: 'all',
        sort: 'latest',
        page: 1,
        size: 50,
        viewerId: state.viewer ? state.viewer.id : null
      });
      state.newIds = {};
      if (state.seenAt && all && all.items) {
        all.items.forEach(function (p) {
          if (p.createdAt > state.seenAt) state.newIds[p.id] = true;
        });
      }
      renderMarquee((all && all.items) || []);
    } catch (e) {
      console.error('[feed] 初始化跑马灯失败', e);
    }
    await loadPage(1, false);
    setSeenAt(Date.now());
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
      var isNew = !!state.newIds[p.id];
      var author = p.author || {};
      return '<a class="feed-marquee-item' + (isNew ? ' is-new' : '') + '" href="post.html?id=' + encodeURIComponent(p.id) + '">' +
        '<span class="feed-marquee-dot"></span>' +
        (isNew ? '<span class="feed-marquee-newtag">NEW</span>' : '') +
        '<span>' + ui.esc(author.nickname || '同学') + '：' + ui.esc(snippet(p)) + '</span>' +
      '</a>';
    }).join('');

    els.marquee.innerHTML =
      '<span class="feed-marquee-label">' + ui.icon('sparkles') + '最新动态</span>' +
      '<div class="feed-marquee-track">' +
        '<div class="feed-marquee-inner">' +
          '<div class="feed-marquee-group">' + group + '</div>' +
          '<div class="feed-marquee-group" aria-hidden="true">' + group + '</div>' +
        '</div>' +
      '</div>';
  }

  /* ---------------- 列表加载 ---------------- */
  function setLoadingMore(show) {
    if (!els.loader) return;
    els.loader.hidden = !show;
  }

  async function loadPage(page, append) {
    if (state.loading) return;
    state.loading = true;

    if (append) {
      setLoadingMore(true);
    } else {
      if (els.end) els.end.hidden = true;
      els.list.innerHTML = ui.skeletonCards(3);
    }

    var viewerId = state.viewer ? state.viewer.id : null;
    var res = null;
    try {
      /* 短暂延迟让骨架屏/加载态可感知，体现异步加载过程 */
      await new Promise(function (resolve) { setTimeout(resolve, append ? 180 : 420); });
      res = await store.listPosts({
        scope: state.scope,
        sort: state.sort,
        viewerId: viewerId,
        page: page,
        size: state.size
      });
    } catch (e) {
      console.error('[feed] 加载失败', e);
      res = { ok: false, error: '加载失败，请稍后重试' };
    }
    state.loading = false;
    setLoadingMore(false);

    if (!res || res.ok === false) {
      if (!append) els.list.innerHTML = ui.emptyState({ title: '加载失败', desc: (res && res.error) || '请稍后重试' });
      ui.toast((res && res.error) || '加载失败，请稍后重试', 'error');
      return;
    }

    if (!append) {
      state.items = [];
      els.list.innerHTML = '';
    }
    state.items = state.items.concat(res.items);
    state.total = res.total;
    state.page = page;
    state.hasMore = !!res.hasMore;

    renderList(res.items, append);
    updateEnd();
  }

  function renderList(items, append) {
    if (!items.length && !append) {
      els.list.innerHTML = renderEmpty();
      return;
    }
    var html = items.map(function (p) {
      return ui.postCard(p, { isNew: !!state.newIds[p.id] });
    }).join('');
    if (append) els.list.insertAdjacentHTML('beforeend', html);
    else els.list.innerHTML = html;
  }

  function renderEmpty() {
    if (state.scope === 'following') {
      return ui.emptyState({
        title: '关注列表里还没有新动态',
        desc: '去发现页看看感兴趣的同学，关注之后 TA 的动态会出现在这里。',
        actionHtml: '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="discover.html">去发现页逛逛</a>'
      });
    }
    if (state.sort === 'hot') {
      return ui.emptyState({
        title: '暂时没有动态',
        desc: '还没有可以参与热度排序的内容。',
        actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">' + ui.icon('plus') + '发布第一条动态</a>'
      });
    }
    return ui.emptyState({
      title: '还没有动态',
      desc: '成为第一个分享校园生活的人吧。',
      actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">' + ui.icon('plus') + '发布第一条动态</a>'
    });
  }

  function updateEnd() {
    if (!els.end) return;
    els.end.hidden = !(state.hasMore === false && state.items.length > 0);
  }

  function setupObserver() {
    if (!('IntersectionObserver' in window) || !els.sentinel) return;
    state.observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && state.hasMore && !state.loading) {
          loadPage(state.page + 1, true);
        }
      });
    }, { rootMargin: '320px 0px' });
    state.observer.observe(els.sentinel);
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
          ui.requireLogin('登录后才能查看关注动态，关注喜欢的同学即可在这里看到 TA 的更新。');
          return;
        }
        state.scope = scope;
        syncTabs();
        loadPage(1, false);
      });
    }

    if (els.sort) {
      els.sort.addEventListener('change', function () {
        state.sort = els.sort.value === 'hot' ? 'hot' : 'latest';
        loadPage(1, false);
      });
    }

    var railUsers = $('rail-users');
    if (railUsers) {
      railUsers.addEventListener('click', async function (e) {
        var btn = e.target.closest('[data-rail-follow]');
        if (!btn) return;
        if (!store.currentUser()) {
          ui.requireLogin('登录后才能关注同学。');
          return;
        }
        var uid = btn.getAttribute('data-rail-follow');
        btn.disabled = true;
        var r = await store.follow(uid);
        btn.disabled = false;
        if (!r.ok) {
          ui.toast(r.error || '关注失败', 'error');
          return;
        }
        ui.toast('已关注，切换到「关注动态」就能看到 TA 的更新', 'success');
        refreshRail();
      });
    }

    document.addEventListener('cl:post-deleted', function () {
      refreshRail();
    });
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

  function onStoreChange() {
    clearTimeout(state.railTimer);
    state.railTimer = setTimeout(refreshRail, 250);
  }

  /* ---------------- 右栏 ---------------- */
  function renderCheckin() {
    var el = $('rail-checkin');
    if (el) renderCheckinCard(el);
  }

  async function refreshRail() {
    renderHot();
    renderTopics();
    renderUsers();
  }

  async function renderHot() {
    var el = $('rail-hot');
    if (!el) return;
    var res = await store.listPosts({
      scope: 'all',
      sort: 'hot',
      page: 1,
      size: 5,
      viewerId: state.viewer ? state.viewer.id : null
    });
    var items = res && res.items ? res.items : [];
    var body = items.length
      ? items.map(function (p, i) {
          var heat = Math.round(p.hotScore || 0);
          return '<a class="feed-rank-item" href="post.html?id=' + encodeURIComponent(p.id) + '">' +
            '<span class="feed-rank-no">' + (i + 1) + '</span>' +
            '<span class="feed-rank-text">' + ui.esc(snippet(p)) + '</span>' +
            '<span class="feed-rank-heat">' + heat + ' 热度</span>' +
          '</a>';
        }).join('')
      : '<div class="feed-rail-empty">暂时还没有动态</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + ui.icon('flame') + '热门推荐</span>' +
        '<span class="cl-card-more">按互动热度</span>' +
      '</div>' + body;
  }

  async function renderTopics() {
    var el = $('rail-topics');
    if (!el) return;
    var res = await store.getHotTopics(6);
    var items = res && res.items ? res.items : [];
    var body = items.length
      ? items.map(function (t) {
          return '<a class="feed-topic-item" href="discover.html?topic=' + encodeURIComponent(t.topic) + '">' +
            '<span class="feed-topic-name">' + ui.esc(t.topic) + '</span>' +
            '<span class="feed-topic-count">' + t.count + ' 条动态</span>' +
          '</a>';
        }).join('')
      : '<div class="feed-rail-empty">还没有话题，发布动态时带上 #话题 试试</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + ui.icon('sparkles') + '热门话题</span>' +
        '<a class="cl-card-more" href="discover.html">去发现</a>' +
      '</div>' + body;
  }

  async function renderUsers() {
    var el = $('rail-users');
    if (!el) return;
    var res = await store.getRecommendedUsers(3);
    var items = res && res.items ? res.items : [];
    var body = items.length
      ? items.map(function (u) {
          return '<div class="feed-user-item">' +
            '<a href="user.html?id=' + encodeURIComponent(u.id) + '" aria-label="查看 ' + ui.esc(u.nickname) + ' 的主页">' + ui.avatar(u, 'sm') + '</a>' +
            '<a class="feed-user-info" href="user.html?id=' + encodeURIComponent(u.id) + '">' +
              '<div class="feed-user-name">' + ui.esc(u.nickname) + '</div>' +
              '<div class="feed-user-desc">' + ui.esc(u.reason || '') + '</div>' +
            '</a>' +
            '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-rail-follow="' + ui.esc(u.id) + '">+ 关注</button>' +
          '</div>';
        }).join('')
      : '<div class="feed-rail-empty">已经关注了所有推荐的同学</div>';
    el.innerHTML =
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + ui.icon('users') + '推荐关注</span>' +
      '</div>' + body;
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    init().catch(function (e) { console.error('[feed] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
