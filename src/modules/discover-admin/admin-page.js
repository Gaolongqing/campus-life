/* ============================================================
   荔园圈 · 管理员后台脚本（src/modules/discover-admin/admin-page.js）
   负责人：张逸（E）｜ admin.html
   功能：
     - 角色守卫：仅 role === 'admin' 可进入（shell.js 自动处理游客跳转与学生无权限空状态）
     - F30 数据概览：store.adminStats() 展示 12 项核心指标 + 最新用户与动态快照
     - F26 用户管理：listUsers({keyword})、banUser / unbanUser / resetUserProfile（二次确认）
     - F30 动态管理：listPosts({scope:'all', includeHidden:true})、takeDownPost / restorePost / deletePost
     - 重置演示数据：store.resetDemo()（二次确认）
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell } from '../../components/shell.js';
import { esc, avatar, formatDateTime, timeAgo } from '../../components/format.js';
import { icon } from '../../components/icons.js';
import { toast, modal, confirmDialog } from '../../components/overlay.js';
import { imageList, skeletonCards, emptyState } from '../../components/post-card.js';

var VALID_TABS = ['overview', 'users', 'posts'];
var POST_PAGE_SIZE = 10;
var IGNORED_CHANGE_REASONS = ['active', 'visit', 'visit-user'];

var state = {
  tab: 'overview',
  userKeyword: '',
  userStatus: 'all',
  postKeyword: '',
  postStatus: 'all',
  postSort: 'latest',
  postPage: 1,
  posts: [],
  postTotal: 0,
  postHasMore: false,
  statsData: null,
  usersData: null,
  requestSeq: 0,
  userDebounce: null,
  postDebounce: null,
  changeTimer: null,
  lastStorageToastAt: 0,
  eventsBound: false,
  storeBound: false
};

var els = {};

function $(id) {
  return document.getElementById(id);
}

function readTabFromUrl() {
  try {
    var tab = new URLSearchParams(location.search).get('tab');
    state.tab = VALID_TABS.indexOf(tab) > -1 ? tab : 'overview';
  } catch {
    state.tab = 'overview';
  }
}

function syncTabUrl() {
  try {
    var nextUrl = state.tab === 'overview' ? 'admin.html' : 'admin.html?tab=' + encodeURIComponent(state.tab);
    history.replaceState(null, '', nextUrl);
  } catch { /* ignore */ }
}

function syncTabButtons() {
  if (!els.tabs) return;
  var buttons = els.tabs.querySelectorAll('[data-admin-tab]');
  for (var i = 0; i < buttons.length; i++) {
    var active = buttons[i].getAttribute('data-admin-tab') === state.tab;
    buttons[i].classList.toggle('is-active', active);
    buttons[i].setAttribute('aria-selected', active ? 'true' : 'false');
  }
}

function renderStorageChip() {
  if (!els.storageChip) return;
  var mode = store.storageMode();
  els.storageChip.textContent = mode === 'indexeddb' ? '存储：IndexedDB' : '存储：localStorage 回退';
}

function renderLoading() {
  if (!els.stage) return;
  els.stage.innerHTML = '<div role="status"><span class="cl-sr-only">正在加载管理数据</span>' + skeletonCards(2) + '</div>';
}

/* ---------------- Tab 1：数据概览 ---------------- */
function renderOverview(data) {
  if (!els.stage || !data) return;
  var s = data.stats || {};
  var kpis = [
    { label: '学生用户', val: s.users || 0, hint: '不含管理员账号', ic: 'users', tone: 'primary' },
    { label: '近 7 天活跃', val: s.activeUsers || 0, hint: '近期有访问或互动', ic: 'sparkles', tone: 'success' },
    { label: '当前封禁', val: s.bannedUsers || 0, hint: '到期临时封禁自动排除', ic: 'lock', tone: 'danger' },
    { label: '累计签到', val: s.checkins || 0, hint: '全部学生有效打卡次', ic: 'calendar', tone: 'gold' },
    { label: '在架动态', val: s.posts || 0, hint: '正常展示的动态总数', ic: 'flame', tone: 'primary' },
    { label: '今日发布', val: s.todayPosts || 0, hint: '今日 0 点起新增', ic: 'plus', tone: 'success' },
    { label: '已下架动态', val: s.hiddenPosts || 0, hint: '仅管理员可审阅与恢复', ic: 'shield', tone: 'danger' },
    { label: '公开话题', val: s.topics || 0, hint: '去重后的在架话题', ic: 'compass', tone: 'gold' },
    { label: '总评论数', val: s.comments || 0, hint: '仅计在架动态', ic: 'comment', tone: '' },
    { label: '总点赞数', val: s.likes || 0, hint: '仅计在架动态', ic: 'heart', tone: 'primary' },
    { label: '总收藏数', val: s.favorites || 0, hint: '仅计在架动态', ic: 'bookmark', tone: 'gold' },
    { label: '总转发数', val: s.reposts || 0, hint: '仅计在架动态', ic: 'repost', tone: '' }
  ];

  var kpiHtml = '<section class="admin-kpi-grid" aria-label="平台核心统计">' + kpis.map(function (k) {
    return '<div class="admin-kpi-card' + (k.tone ? ' admin-kpi-card--' + k.tone : '') + '">' +
      '<div class="admin-kpi-top"><span>' + esc(k.label) + '</span>' + icon(k.ic) + '</div>' +
      '<div class="admin-kpi-val">' + k.val + '</div>' +
      '<div class="admin-kpi-hint">' + esc(k.hint) + '</div>' +
    '</div>';
  }).join('') + '</section>';

  var latestUsers = Array.isArray(data.latestUsers) ? data.latestUsers : [];
  var usersHtml = latestUsers.length
    ? '<div class="admin-snap-list">' + latestUsers.map(function (u) {
        var banned = !!(u.banned && u.banned.active);
        return '<div class="admin-snap-row">' +
          '<a href="user.html?id=' + encodeURIComponent(u.id) + '">' + avatar(u, 'sm') + '</a>' +
          '<div class="admin-snap-body">' +
            '<a class="admin-snap-title" href="user.html?id=' + encodeURIComponent(u.id) + '">' + esc(u.nickname) + '</a>' +
            '<div class="admin-snap-meta">学号 ' + esc(u.studentId) + ' · 注册于 ' + esc(timeAgo(u.createdAt)) + '</div>' +
          '</div>' +
          (banned ? '<span class="cl-chip cl-chip--danger">已封禁</span>' : '<span class="cl-chip cl-chip--success">正常</span>') +
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-jump-user="' + esc(u.studentId) + '">管理</button>' +
        '</div>';
      }).join('') + '</div>'
    : '<div class="cl-muted" style="font-size:13px">暂无注册学生</div>';

  var latestPosts = Array.isArray(data.latestPosts) ? data.latestPosts : [];
  var postsHtml = latestPosts.length
    ? '<div class="admin-snap-list">' + latestPosts.map(function (p) {
        var hidden = p.status === 'taken_down';
        var authorName = (p.author && p.author.nickname) || '未知用户';
        var snippet = String(p.content || '').trim() || ('[图片动态 ' + ((p.images && p.images.length) || 0) + ' 张]');
        return '<div class="admin-snap-row">' +
          '<div class="admin-snap-body">' +
            '<a class="admin-snap-title" href="post.html?id=' + encodeURIComponent(p.id) + '">' + esc(snippet) + '</a>' +
            '<div class="admin-snap-meta">' + esc(authorName) + ' · ' + esc(timeAgo(p.createdAt)) + ' · ' + p.likes.length + ' 赞 / ' + p.comments.length + ' 评</div>' +
          '</div>' +
          (hidden ? '<span class="cl-chip cl-chip--danger">已下架</span>' : '<span class="cl-chip cl-chip--success">在架</span>') +
          (hidden
            ? '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-restore-post="' + esc(p.id) + '">恢复</button>'
            : '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-takedown-post="' + esc(p.id) + '">下架</button>') +
        '</div>';
      }).join('') + '</div>'
    : '<div class="cl-muted" style="font-size:13px">暂无动态记录</div>';

  var snapHtml = '<section class="admin-snap-grid" aria-label="近期动态与用户快照">' +
    '<div class="cl-card admin-snap-card">' +
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('users') + '<span>最新注册学生</span></span>' +
        '<button type="button" class="cl-card-more" data-admin-switch="users">全部用户 →</button>' +
      '</div>' +
      usersHtml +
    '</div>' +
    '<div class="cl-card admin-snap-card">' +
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('flame') + '<span>最新发布动态</span></span>' +
        '<button type="button" class="cl-card-more" data-admin-switch="posts">全部动态 →</button>' +
      '</div>' +
      postsHtml +
    '</div>' +
  '</section>';

  els.stage.innerHTML = kpiHtml + snapHtml;
}

/* ---------------- Tab 2：用户管理 ---------------- */
function ensureUsersShell() {
  if (!els.stage) return;
  if (els.stage.querySelector('[data-admin-users-view]')) return;
  els.stage.innerHTML =
    '<section class="admin-stage" data-admin-users-view>' +
      '<div class="admin-toolbar">' +
        '<div class="admin-search-box">' +
          icon('search') +
          '<input type="search" id="admin-user-search" placeholder="搜索昵称、学号或用户 ID…" aria-label="搜索用户" value="' + esc(state.userKeyword) + '" autocomplete="off">' +
        '</div>' +
        '<select class="cl-select admin-filter-select" id="admin-user-status" aria-label="账号状态筛选">' +
          '<option value="all"' + (state.userStatus === 'all' ? ' selected' : '') + '>全部状态</option>' +
          '<option value="normal"' + (state.userStatus === 'normal' ? ' selected' : '') + '>正常账号</option>' +
          '<option value="banned"' + (state.userStatus === 'banned' ? ' selected' : '') + '>已封禁</option>' +
        '</select>' +
        '<span class="admin-count-note" id="admin-user-count"></span>' +
      '</div>' +
      '<div class="cl-card admin-table-card" id="admin-users-body"></div>' +
    '</section>';
}

function renderUsersList(res) {
  ensureUsersShell();
  var countEl = $('admin-user-count');
  var bodyEl = $('admin-users-body');
  if (!bodyEl) return;

  var allItems = (res && res.items) || [];
  var filtered = allItems.filter(function (u) {
    var banned = !!(u.banned && u.banned.active);
    if (state.userStatus === 'normal') return !banned;
    if (state.userStatus === 'banned') return banned;
    return true;
  });

  if (countEl) {
    countEl.textContent = '当前显示 ' + filtered.length + ' 人（匹配总计 ' + (res.total || 0) + ' 人，学生 ' + (res.studentTotal || 0) + ' 人）';
  }

  if (!filtered.length) {
    bodyEl.innerHTML = emptyState({
      title: '没有匹配的用户',
      desc: '尝试更换搜索关键词或状态筛选条件',
      actionHtml: (state.userKeyword || state.userStatus !== 'all')
        ? '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-admin-user-reset>清空筛选</button>'
        : ''
    });
    return;
  }

  var rows = filtered.map(function (u) {
    var isAdmin = u.role === 'admin';
    var banned = !!(u.banned && u.banned.active);
    var href = 'user.html?id=' + encodeURIComponent(u.id);
    var statusHtml;
    if (banned) {
      var untilText = u.banned.until === 0 ? '永久封禁' : '封禁至 ' + formatDateTime(u.banned.until);
      statusHtml = '<div class="admin-status-stack">' +
        '<span class="cl-chip cl-chip--danger">已封禁</span>' +
        '<span class="admin-ban-detail">' + esc(untilText) + ' · ' + esc(u.banned.reason || '违反社区规范') + '</span>' +
      '</div>';
    } else {
      statusHtml = '<span class="cl-chip cl-chip--success">正常</span>';
    }

    var actionsHtml = isAdmin
      ? '<span class="cl-chip cl-chip--primary">受保护管理员</span>'
      : (banned
          ? '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-unban-user="' + esc(u.id) + '">解封</button>'
          : '<button type="button" class="cl-btn cl-btn--danger cl-btn--sm" data-ban-user="' + esc(u.id) + '">封禁</button>') +
        '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-reset-profile="' + esc(u.id) + '">重置资料</button>';

    return '<tr>' +
      '<td>' +
        '<div class="admin-user-cell">' +
          '<a href="' + href + '">' + avatar(u, 'sm') + '</a>' +
          '<div class="admin-user-meta">' +
            '<div class="admin-user-name-row">' +
              '<a class="admin-user-name" href="' + href + '">' + esc(u.nickname) + '</a>' +
              (isAdmin ? '<span class="cl-chip cl-chip--primary">管理员</span>' : '') +
            '</div>' +
            '<div class="admin-user-sub">学号 ' + esc(u.studentId) + ' · ID ' + esc(u.id) + '</div>' +
          '</div>' +
        '</div>' +
      '</td>' +
      '<td data-label="资料摘要">' +
        '<div class="admin-user-bio" title="' + esc(u.bio || '') + '">' + (u.bio ? esc(u.bio) : '<span class="cl-muted">暂无简介</span>') + '</div>' +
        '<div class="admin-user-sub">标签 ' + ((u.tags && u.tags.length) || 0) + ' 个 · 访问 ' + (u.visitCount || 0) + ' 次</div>' +
      '</td>' +
      '<td data-label="最近活跃"><span class="admin-user-sub">' + esc(timeAgo(u.lastActiveAt)) + '</span></td>' +
      '<td data-label="账号状态">' + statusHtml + '</td>' +
      '<td data-label="操作"><div class="admin-actions-cell">' + actionsHtml + '</div></td>' +
    '</tr>';
  }).join('');

  bodyEl.innerHTML =
    '<table class="admin-table">' +
      '<thead><tr><th>用户</th><th>资料与访问</th><th>最近活跃</th><th>状态</th><th style="text-align:right">管理操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table>';
}

/* ---------------- Tab 3：动态管理 ---------------- */
function ensurePostsShell() {
  if (!els.stage) return;
  if (els.stage.querySelector('[data-admin-posts-view]')) return;
  els.stage.innerHTML =
    '<section class="admin-stage" data-admin-posts-view>' +
      '<div class="admin-toolbar">' +
        '<div class="admin-search-box">' +
          icon('search') +
          '<input type="search" id="admin-post-search" placeholder="搜索动态正文、话题或作者昵称…" aria-label="搜索动态" value="' + esc(state.postKeyword) + '" autocomplete="off">' +
        '</div>' +
        '<select class="cl-select admin-filter-select" id="admin-post-status" aria-label="动态状态筛选">' +
          '<option value="all"' + (state.postStatus === 'all' ? ' selected' : '') + '>全部动态</option>' +
          '<option value="normal"' + (state.postStatus === 'normal' ? ' selected' : '') + '>在架正常</option>' +
          '<option value="taken_down"' + (state.postStatus === 'taken_down' ? ' selected' : '') + '>已下架</option>' +
        '</select>' +
        '<select class="cl-select admin-filter-select" id="admin-post-sort" aria-label="动态排序方式">' +
          '<option value="latest"' + (state.postSort === 'latest' ? ' selected' : '') + '>最新发布</option>' +
          '<option value="hot"' + (state.postSort === 'hot' ? ' selected' : '') + '>热度优先</option>' +
        '</select>' +
        '<span class="admin-count-note" id="admin-post-count"></span>' +
      '</div>' +
      '<div class="admin-post-list" id="admin-posts-body"></div>' +
    '</section>';
}

function renderPostsList() {
  ensurePostsShell();
  var countEl = $('admin-post-count');
  var bodyEl = $('admin-posts-body');
  if (!bodyEl) return;

  if (countEl) {
    countEl.textContent = '共 ' + state.postTotal + ' 条动态';
  }

  if (!state.posts.length) {
    bodyEl.innerHTML = emptyState({
      title: '没有匹配的动态',
      desc: '调整搜索关键词或状态筛选再看看',
      actionHtml: (state.postKeyword || state.postStatus !== 'all')
        ? '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-admin-post-reset>清空筛选</button>'
        : ''
    });
    return;
  }

  var cards = state.posts.map(function (p) {
    var hidden = p.status === 'taken_down';
    var author = p.author || { id: p.authorId, nickname: '未知用户', avatar: '' };
    var imgs = imageList(p);
    var visText = p.visibility === 'friends' ? '仅好友可见' : p.visibility === 'private' ? '仅自己可见' : '公开';
    var topics = Array.isArray(p.topics) ? p.topics : [];
    var excerpt = String(p.content || '').trim() || ('[图片动态 · 共 ' + imgs.length + ' 张配图]');

    return '<article class="cl-card admin-post-card' + (hidden ? ' is-hidden-post' : '') + '">' +
      '<div class="admin-post-head">' +
        '<div class="admin-post-author">' +
          '<a href="user.html?id=' + encodeURIComponent(p.authorId) + '">' + avatar(author, 'sm') + '</a>' +
          '<div class="admin-post-author-meta">' +
            '<a class="admin-post-author-name" href="user.html?id=' + encodeURIComponent(p.authorId) + '">' + esc(author.nickname) + '</a>' +
            '<div class="admin-post-time">' +
              '<span>' + esc(formatDateTime(p.createdAt)) + '</span>' +
              '<span>· ID ' + esc(p.id) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="admin-post-badges">' +
          '<span class="cl-chip">' + esc(visText) + '</span>' +
          (hidden
            ? '<span class="cl-chip cl-chip--danger">已下架</span>'
            : '<span class="cl-chip cl-chip--success">在架中</span>') +
        '</div>' +
      '</div>' +
      '<div class="admin-post-main">' +
        (imgs.length ? '<img class="admin-post-thumb" src="' + esc(imgs[0]) + '" alt="动态封面缩略图" loading="lazy">' : '') +
        '<div class="admin-post-content-wrap">' +
          '<p class="admin-post-excerpt">' + esc(excerpt) + '</p>' +
          (topics.length
            ? '<div class="admin-post-topics">' + topics.map(function (t) {
                return '<span class="cl-chip cl-chip--topic">' + esc(t) + '</span>';
              }).join('') + '</div>'
            : '') +
        '</div>' +
      '</div>' +
      (hidden
        ? '<div class="admin-takedown-note">下架原因：' + esc(p.takedownReason || '违反社区规范') + '</div>'
        : '') +
      '<div class="admin-post-foot">' +
        '<div class="admin-post-stats">' +
          '<span>赞 ' + (p.likes ? p.likes.length : 0) + '</span>' +
          '<span>评论 ' + (p.comments ? p.comments.length : 0) + '</span>' +
          '<span>收藏 ' + (p.favorites ? p.favorites.length : 0) + '</span>' +
          '<span>转发 ' + (p.reposts ? p.reposts.length : 0) + '</span>' +
          (imgs.length ? '<span>图片 ' + imgs.length + ' 张</span>' : '') +
        '</div>' +
        '<div class="admin-post-actions">' +
          '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="post.html?id=' + encodeURIComponent(p.id) + '">查看详情</a>' +
          (hidden
            ? '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-restore-post="' + esc(p.id) + '">恢复上架</button>'
            : '<button type="button" class="cl-btn cl-btn--danger cl-btn--sm" data-takedown-post="' + esc(p.id) + '">下架</button>') +
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-admin-del-post="' + esc(p.id) + '">删除</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }).join('');

  var tail = state.postHasMore
    ? '<div class="admin-more-wrap"><button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-admin-post-more>加载更多动态</button></div>'
    : '';

  bodyEl.innerHTML = cards + tail;
}

/* ---------------- 数据加载 ---------------- */
async function loadOverview(seq) {
  var res = await store.adminStats();
  if (seq !== state.requestSeq) return;
  if (!res || !res.ok) {
    els.stage.innerHTML = emptyState({
      title: '概览数据加载失败',
      desc: (res && res.error) || '请稍后重试',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>重试</button>'
    });
    return;
  }
  state.statsData = res;
  renderOverview(res);
}

async function loadUsers(seq) {
  var res = await store.listUsers({ keyword: state.userKeyword });
  if (seq !== state.requestSeq) return;
  if (!res || !res.ok) {
    els.stage.innerHTML = emptyState({
      title: '用户列表加载失败',
      desc: (res && res.error) || '请稍后重试',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>重试</button>'
    });
    return;
  }
  state.usersData = res;
  renderUsersList(res);
}

async function fetchAllMatchingPostsByStatus(keyword, sort, status) {
  var matched = [];
  var page = 1;
  var hasMore = true;
  while (hasMore) {
    var res = await store.listPosts({
      scope: 'all',
      includeHidden: true,
      keyword: keyword,
      sort: sort,
      page: page,
      size: 50
    });
    if (!res || !res.ok) return res;
    (res.items || []).forEach(function (item) {
      if (item.status === status) matched.push(item);
    });
    hasMore = !!res.hasMore;
    page++;
  }
  return { ok: true, items: matched, total: matched.length, hasMore: false };
}

async function loadPosts(seq, page, append) {
  if (state.postStatus === 'all') {
    var res = await store.listPosts({
      scope: 'all',
      includeHidden: true,
      keyword: state.postKeyword,
      sort: state.postSort,
      page: page,
      size: POST_PAGE_SIZE
    });
    if (seq !== state.requestSeq) return;
    if (!res || !res.ok) {
      els.stage.innerHTML = emptyState({
        title: '动态列表加载失败',
        desc: (res && res.error) || '请稍后重试',
        actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>重试</button>'
      });
      return;
    }
    state.postPage = res.page || page;
    state.postTotal = res.total || 0;
    state.postHasMore = !!res.hasMore;
    state.posts = append ? state.posts.concat(res.items || []) : (res.items || []);
    renderPostsList();
    return;
  }

  var filteredRes = await fetchAllMatchingPostsByStatus(state.postKeyword, state.postSort, state.postStatus);
  if (seq !== state.requestSeq) return;
  if (!filteredRes || !filteredRes.ok) {
    els.stage.innerHTML = emptyState({
      title: '动态列表加载失败',
      desc: (filteredRes && filteredRes.error) || '请稍后重试',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>重试</button>'
    });
    return;
  }
  state.postPage = 1;
  state.postTotal = filteredRes.total;
  state.postHasMore = false;
  state.posts = filteredRes.items;
  renderPostsList();
}

async function loadCurrentTab(showSkeleton) {
  var seq = ++state.requestSeq;
  if (showSkeleton) renderLoading();
  try {
    if (state.tab === 'overview') await loadOverview(seq);
    else if (state.tab === 'users') await loadUsers(seq);
    else await loadPosts(seq, 1, false);
  } catch (err) {
    if (seq !== state.requestSeq) return;
    console.error('[admin] 加载失败', err);
    els.stage.innerHTML = emptyState({
      title: '加载出现异常',
      desc: '请稍后重试',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>重试</button>'
    });
  }
}

/* ---------------- 管理操作弹窗 ---------------- */
function openBanModal(user) {
  if (!user) return;
  var selectedMode = '7';
  modal({
    title: '封禁账号',
    bodyHtml:
      '<form class="admin-modal-form" id="admin-ban-form" novalidate>' +
        '<div class="admin-modal-user">' +
          avatar(user, 'sm') +
          '<div><div style="font-weight:700">' + esc(user.nickname) + '</div><div class="admin-user-sub">学号 ' + esc(user.studentId) + '</div></div>' +
        '</div>' +
        '<div class="cl-field">' +
          '<span class="cl-label">封禁时长</span>' +
          '<div class="admin-presets" id="admin-ban-presets">' +
            '<button type="button" class="admin-preset-btn" data-days="1">1 天</button>' +
            '<button type="button" class="admin-preset-btn is-active" data-days="7">7 天</button>' +
            '<button type="button" class="admin-preset-btn" data-days="30">30 天</button>' +
            '<button type="button" class="admin-preset-btn" data-days="custom">自定义</button>' +
            '<button type="button" class="admin-preset-btn" data-days="perm">永久封禁</button>' +
          '</div>' +
        '</div>' +
        '<div class="cl-field" id="admin-ban-custom-wrap" hidden>' +
          '<label class="cl-label" for="admin-ban-custom-days">自定义天数（1–3650 整数）</label>' +
          '<input class="cl-input" id="admin-ban-custom-days" type="number" min="1" max="3650" step="1" placeholder="输入封禁天数，例如 14">' +
          '<p class="cl-field-error" id="admin-ban-days-err" hidden></p>' +
        '</div>' +
        '<div class="cl-field">' +
          '<label class="cl-label" for="admin-ban-reason">封禁原因（最多 60 字）</label>' +
          '<input class="cl-input" id="admin-ban-reason" type="text" maxlength="60" placeholder="违反社区规范（留空使用默认原因）">' +
        '</div>' +
      '</form>',
    actionsHtml:
      '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-ban-cancel>取消</button>' +
      '<button type="submit" form="admin-ban-form" class="cl-btn cl-btn--danger cl-btn--sm">下一步确认</button>',
    onMount: function (el, close) {
      var presets = el.querySelector('#admin-ban-presets');
      var customWrap = el.querySelector('#admin-ban-custom-wrap');
      var customInput = el.querySelector('#admin-ban-custom-days');
      var daysErr = el.querySelector('#admin-ban-days-err');
      var reasonInput = el.querySelector('#admin-ban-reason');
      var form = el.querySelector('#admin-ban-form');

      el.querySelector('[data-ban-cancel]').addEventListener('click', close);
      presets.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-days]');
        if (!btn) return;
        selectedMode = btn.getAttribute('data-days');
        var all = presets.querySelectorAll('[data-days]');
        for (var i = 0; i < all.length; i++) all[i].classList.toggle('is-active', all[i] === btn);
        customWrap.hidden = selectedMode !== 'custom';
        daysErr.hidden = true;
        if (selectedMode === 'custom') customInput.focus();
      });

      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var days = null;
        var label = '永久封禁';
        if (selectedMode === 'custom') {
          var raw = String(customInput.value || '').trim();
          var num = Number(raw);
          if (!raw || !Number.isInteger(num) || num < 1 || num > 3650) {
            daysErr.textContent = '请输入 1 到 3650 之间的整数天数';
            daysErr.hidden = false;
            customInput.focus();
            return;
          }
          days = num;
          label = num + ' 天';
        } else if (selectedMode !== 'perm') {
          days = Number(selectedMode);
          label = days + ' 天';
        }

        var reason = String(reasonInput.value || '').trim().slice(0, 60) || '违反社区规范';
        var confirmed = await confirmDialog({
          title: '确认封禁该账号？',
          message: '将对「' + user.nickname + '」执行' + label + '处理（原因：' + reason + '），其当前登录状态将立即失效。',
          confirmText: '确认封禁',
          danger: true
        });
        if (!confirmed) return;

        var res = await store.banUser(user.id, reason, days);
        if (!res || !res.ok) {
          toast((res && res.error) || '封禁失败', 'error');
          return;
        }
        close();
        toast('已封禁用户「' + user.nickname + '」', 'success');
      });
    }
  });
}

function openTakeDownModal(postId) {
  if (!postId) return;
  modal({
    title: '下架动态',
    bodyHtml:
      '<form class="admin-modal-form" id="admin-takedown-form" novalidate>' +
        '<p style="margin:0">下架后普通用户与游客将无法在首页、发现页或主页看到这条动态，管理员仍可审阅或恢复。</p>' +
        '<div class="cl-field">' +
          '<label class="cl-label" for="admin-takedown-reason">下架原因（最多 60 字）</label>' +
          '<input class="cl-input" id="admin-takedown-reason" type="text" maxlength="60" placeholder="违反社区规范（留空使用默认原因）">' +
        '</div>' +
      '</form>',
    actionsHtml:
      '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-td-cancel>取消</button>' +
      '<button type="submit" form="admin-takedown-form" class="cl-btn cl-btn--danger cl-btn--sm">确认下架</button>',
    onMount: function (el, close) {
      el.querySelector('[data-td-cancel]').addEventListener('click', close);
      var form = el.querySelector('#admin-takedown-form');
      var reasonInput = el.querySelector('#admin-takedown-reason');
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var reason = String(reasonInput.value || '').trim().slice(0, 60) || '违反社区规范';
        var confirmed = await confirmDialog({
          title: '确认下架这条动态？',
          message: '下架原因：' + reason,
          confirmText: '确认下架',
          danger: true
        });
        if (!confirmed) return;

        var res = await store.takeDownPost(postId, reason);
        if (!res || !res.ok) {
          toast((res && res.error) || '下架失败', 'error');
          return;
        }
        close();
        toast('动态已下架', 'success');
      });
    }
  });
}

function switchTab(nextTab, extra) {
  if (VALID_TABS.indexOf(nextTab) === -1) nextTab = 'overview';
  state.tab = nextTab;
  if (extra && typeof extra.userKeyword === 'string') state.userKeyword = extra.userKeyword;
  syncTabButtons();
  syncTabUrl();
  loadCurrentTab(true);
}

/* ---------------- 事件绑定 ---------------- */
function bindEvents() {
  if (state.eventsBound) return;
  state.eventsBound = true;

  if (els.resetDemoBtn) {
    els.resetDemoBtn.addEventListener('click', async function () {
      if (els.resetDemoBtn.dataset.busy === '1') return;
      var ok = await confirmDialog({
        title: '重置演示数据？',
        message: '将恢复 8 个种子账号、18 条动态、19 条关注关系，并清空全部签到记录与草稿。',
        confirmText: '确认重置',
        danger: true
      });
      if (!ok) return;
      els.resetDemoBtn.dataset.busy = '1';
      els.resetDemoBtn.setAttribute('aria-disabled', 'true');
      try {
        var res = await store.resetDemo();
        if (!res || !res.ok) {
          toast((res && res.error) || '重置失败', 'error');
          return;
        }
        toast('已恢复默认演示数据', 'success');
      } finally {
        delete els.resetDemoBtn.dataset.busy;
        els.resetDemoBtn.removeAttribute('aria-disabled');
      }
    });
  }

  if (els.tabs) {
    els.tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-admin-tab]');
      if (!btn) return;
      var next = btn.getAttribute('data-admin-tab');
      if (next && next !== state.tab) switchTab(next);
    });
    els.tabs.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      var tabs = Array.from(els.tabs.querySelectorAll('[data-admin-tab]'));
      var idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      e.preventDefault();
      var nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else nextIdx = tabs.length - 1;
      tabs[nextIdx].focus();
      tabs[nextIdx].click();
    });
  }

  if (!els.stage) return;

  els.stage.addEventListener('input', function (e) {
    var userInput = e.target.closest('#admin-user-search');
    if (userInput) {
      state.userKeyword = userInput.value.trim();
      clearTimeout(state.userDebounce);
      state.userDebounce = setTimeout(function () {
        loadUsers(++state.requestSeq);
      }, 280);
      return;
    }

    var postInput = e.target.closest('#admin-post-search');
    if (postInput) {
      state.postKeyword = postInput.value.trim();
      clearTimeout(state.postDebounce);
      state.postDebounce = setTimeout(function () {
        loadPosts(++state.requestSeq, 1, false);
      }, 280);
    }
  });

  els.stage.addEventListener('change', function (e) {
    var userStatus = e.target.closest('#admin-user-status');
    if (userStatus) {
      state.userStatus = userStatus.value;
      if (state.usersData) renderUsersList(state.usersData);
      else loadUsers(++state.requestSeq);
      return;
    }

    var postStatus = e.target.closest('#admin-post-status');
    if (postStatus) {
      state.postStatus = postStatus.value;
      loadPosts(++state.requestSeq, 1, false);
      return;
    }

    var postSort = e.target.closest('#admin-post-sort');
    if (postSort) {
      state.postSort = postSort.value === 'hot' ? 'hot' : 'latest';
      loadPosts(++state.requestSeq, 1, false);
    }
  });

  els.stage.addEventListener('click', async function (e) {
    var target = e.target;
    if (!(target instanceof Element)) return;

    var switchBtn = target.closest('[data-admin-switch]');
    if (switchBtn) {
      switchTab(switchBtn.getAttribute('data-admin-switch'));
      return;
    }

    var jumpUserBtn = target.closest('[data-jump-user]');
    if (jumpUserBtn) {
      switchTab('users', { userKeyword: jumpUserBtn.getAttribute('data-jump-user') || '' });
      return;
    }

    if (target.closest('[data-admin-retry]')) {
      loadCurrentTab(true);
      return;
    }

    if (target.closest('[data-admin-user-reset]')) {
      state.userKeyword = '';
      state.userStatus = 'all';
      var uSearch = $('admin-user-search');
      var uStatus = $('admin-user-status');
      if (uSearch) uSearch.value = '';
      if (uStatus) uStatus.value = 'all';
      loadUsers(++state.requestSeq);
      return;
    }

    if (target.closest('[data-admin-post-reset]')) {
      state.postKeyword = '';
      state.postStatus = 'all';
      var pSearch = $('admin-post-search');
      var pStatus = $('admin-post-status');
      if (pSearch) pSearch.value = '';
      if (pStatus) pStatus.value = 'all';
      loadPosts(++state.requestSeq, 1, false);
      return;
    }

    var moreBtn = target.closest('[data-admin-post-more]');
    if (moreBtn && state.postHasMore) {
      moreBtn.textContent = '正在加载…';
      moreBtn.setAttribute('aria-disabled', 'true');
      loadPosts(++state.requestSeq, state.postPage + 1, true);
      return;
    }

    var banBtn = target.closest('[data-ban-user]');
    if (banBtn) {
      var uid = banBtn.getAttribute('data-ban-user');
      var userObj = state.usersData && (state.usersData.items || []).find(function (u) { return u.id === uid; });
      if (!userObj) userObj = store.getUser(uid);
      openBanModal(userObj);
      return;
    }

    var unbanBtn = target.closest('[data-unban-user]');
    if (unbanBtn && unbanBtn.dataset.busy !== '1') {
      var unbanId = unbanBtn.getAttribute('data-unban-user');
      var okUnban = await confirmDialog({
        title: '解除账号封禁？',
        message: '解封后该用户可立即重新登录并正常发布与互动。',
        confirmText: '确认解封'
      });
      if (!okUnban) return;
      unbanBtn.dataset.busy = '1';
      try {
        var ures = await store.unbanUser(unbanId);
        if (!ures || !ures.ok) toast((ures && ures.error) || '解封失败', 'error');
        else toast('已解除封禁', 'success');
      } finally {
        delete unbanBtn.dataset.busy;
      }
      return;
    }

    var resetBtn = target.closest('[data-reset-profile]');
    if (resetBtn && resetBtn.dataset.busy !== '1') {
      var resetId = resetBtn.getAttribute('data-reset-profile');
      var okReset = await confirmDialog({
        title: '重置用户资料？',
        message: '将清空该用户的头像、个人简介与兴趣标签（保留账号与历史动态），操作不可撤销。',
        confirmText: '确认重置',
        danger: true
      });
      if (!okReset) return;
      resetBtn.dataset.busy = '1';
      try {
        var rres = await store.resetUserProfile(resetId);
        if (!rres || !rres.ok) toast((rres && rres.error) || '重置失败', 'error');
        else toast('已重置该用户资料', 'success');
      } finally {
        delete resetBtn.dataset.busy;
      }
      return;
    }

    var tdBtn = target.closest('[data-takedown-post]');
    if (tdBtn) {
      openTakeDownModal(tdBtn.getAttribute('data-takedown-post'));
      return;
    }

    var restoreBtn = target.closest('[data-restore-post]');
    if (restoreBtn && restoreBtn.dataset.busy !== '1') {
      var restoreId = restoreBtn.getAttribute('data-restore-post');
      var okRestore = await confirmDialog({
        title: '恢复动态上架？',
        message: '恢复后该动态将按原有可见范围重新展示。',
        confirmText: '确认恢复'
      });
      if (!okRestore) return;
      restoreBtn.dataset.busy = '1';
      try {
        var pRes = await store.restorePost(restoreId);
        if (!pRes || !pRes.ok) toast((pRes && pRes.error) || '恢复失败', 'error');
        else toast('动态已恢复上架', 'success');
      } finally {
        delete restoreBtn.dataset.busy;
      }
      return;
    }

    var delBtn = target.closest('[data-admin-del-post]');
    if (delBtn && delBtn.dataset.busy !== '1') {
      var delId = delBtn.getAttribute('data-admin-del-post');
      var okDel = await confirmDialog({
        title: '永久删除这条动态？',
        message: '删除后无法恢复，关联评论、点赞与收藏也会一并清除。',
        confirmText: '确认删除',
        danger: true
      });
      if (!okDel) return;
      delBtn.dataset.busy = '1';
      try {
        var dRes = await store.deletePost(delId);
        if (!dRes || !dRes.ok) toast((dRes && dRes.error) || '删除失败', 'error');
        else toast('动态已永久删除', 'success');
      } finally {
        delete delBtn.dataset.busy;
      }
    }
  });
}

function bindStore() {
  if (state.storeBound) return;
  state.storeBound = true;
  store.on('change', function (event) {
    var reason = event && event.reason;
    if (IGNORED_CHANGE_REASONS.indexOf(reason) > -1) return;
    clearTimeout(state.changeTimer);
    state.changeTimer = setTimeout(function () {
      if (state.tab === 'posts' && state.postStatus === 'all') {
        var seq = ++state.requestSeq;
        store.listPosts({
          scope: 'all',
          includeHidden: true,
          keyword: state.postKeyword,
          sort: state.postSort,
          page: 1,
          size: Math.max(POST_PAGE_SIZE, state.postPage * POST_PAGE_SIZE)
        }).then(function (res) {
          if (seq !== state.requestSeq || !res || !res.ok) return;
          state.posts = res.items || [];
          state.postTotal = res.total || 0;
          state.postHasMore = !!res.hasMore;
          renderPostsList();
        }).catch(function () {});
        return;
      }
      loadCurrentTab(false);
    }, 80);
  });
  store.on('storage-error', function () {
    var now = Date.now();
    if (now - state.lastStorageToastAt < 3000) return;
    state.lastStorageToastAt = now;
    toast('本地数据保存失败，请检查浏览器存储空间', 'error');
  });
}

async function init() {
  await store.ready();
  var shell = mountShell({ active: 'admin' });
  if (!shell.canAccess) return;

  els.storageChip = $('admin-storage-chip');
  els.resetDemoBtn = $('admin-reset-demo');
  els.tabs = $('admin-tabs');
  els.stage = $('admin-stage');

  renderStorageChip();
  readTabFromUrl();
  syncTabButtons();
  bindEvents();
  bindStore();

  await loadCurrentTab(true);
}

function boot() {
  init().catch(function (e) { console.error('[admin] 初始化失败', e); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
