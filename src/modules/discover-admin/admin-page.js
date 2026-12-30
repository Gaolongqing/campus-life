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
  els.storageChip.textContent = mode === 'indexeddb' ? 'Storage: IndexedDB' : 'Storage: localStorage fallback';
}

function renderLoading() {
  if (!els.stage) return;
  els.stage.innerHTML = '<div role="status"><span class="cl-sr-only">Loading admin data</span>' + skeletonCards(2) + '</div>';
}

/* ---------------- Tab 1：数据概览 ---------------- */
function renderOverview(data) {
  if (!els.stage || !data) return;
  var s = data.stats || {};
  var kpis = [
    { label: 'Students', val: s.users || 0, hint: 'Excludes the administrator account', ic: 'users', tone: 'primary' },
    { label: 'Active in last 7 days', val: s.activeUsers || 0, hint: 'Visited or interacted recently', ic: 'sparkles', tone: 'success' },
    { label: 'Currently banned', val: s.bannedUsers || 0, hint: 'Expired temporary bans are excluded', ic: 'lock', tone: 'danger' },
    { label: 'Total check-ins', val: s.checkins || 0, hint: 'Valid check-ins by all students', ic: 'calendar', tone: 'gold' },
    { label: 'Live posts', val: s.posts || 0, hint: 'Posts currently visible', ic: 'flame', tone: 'primary' },
    { label: 'Posted today', val: s.todayPosts || 0, hint: 'Published since midnight', ic: 'plus', tone: 'success' },
    { label: 'Taken-down posts', val: s.hiddenPosts || 0, hint: 'Only administrators can review or restore', ic: 'shield', tone: 'danger' },
    { label: 'Public topics', val: s.topics || 0, hint: 'Deduplicated topics on live posts', ic: 'compass', tone: 'gold' },
    { label: 'Total comments', val: s.comments || 0, hint: 'Live posts only', ic: 'comment', tone: '' },
    { label: 'Total likes', val: s.likes || 0, hint: 'Live posts only', ic: 'heart', tone: 'primary' },
    { label: 'Total favorites', val: s.favorites || 0, hint: 'Live posts only', ic: 'bookmark', tone: 'gold' },
    { label: 'Total reposts', val: s.reposts || 0, hint: 'Live posts only', ic: 'repost', tone: '' }
  ];

  var kpiHtml = '<section class="admin-kpi-grid" aria-label="Platform key statistics">' + kpis.map(function (k) {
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
            '<div class="admin-snap-meta">Student ID ' + esc(u.studentId) + ' · Registered ' + esc(timeAgo(u.createdAt)) + '</div>' +
          '</div>' +
          (banned ? '<span class="cl-chip cl-chip--danger">Banned</span>' : '<span class="cl-chip cl-chip--success">Active</span>') +
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-jump-user="' + esc(u.studentId) + '">Manage</button>' +
        '</div>';
      }).join('') + '</div>'
    : '<div class="cl-muted" style="font-size:13px">No students registered yet</div>';

  var latestPosts = Array.isArray(data.latestPosts) ? data.latestPosts : [];
  var postsHtml = latestPosts.length
    ? '<div class="admin-snap-list">' + latestPosts.map(function (p) {
        var hidden = p.status === 'taken_down';
        var authorName = (p.author && p.author.nickname) || 'Unknown user';
        var snippet = String(p.content || '').trim() || ('[Image post · ' + ((p.images && p.images.length) || 0) + ' images]');
        return '<div class="admin-snap-row">' +
          '<div class="admin-snap-body">' +
            '<a class="admin-snap-title" href="post.html?id=' + encodeURIComponent(p.id) + '">' + esc(snippet) + '</a>' +
            '<div class="admin-snap-meta">' + esc(authorName) + ' · ' + esc(timeAgo(p.createdAt)) + ' · ' + p.likes.length + ' likes / ' + p.comments.length + ' comments</div>' +
          '</div>' +
          (hidden ? '<span class="cl-chip cl-chip--danger">Taken down</span>' : '<span class="cl-chip cl-chip--success">Live</span>') +
          (hidden
            ? '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-restore-post="' + esc(p.id) + '">Restore</button>'
            : '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-takedown-post="' + esc(p.id) + '">Take down</button>') +
        '</div>';
      }).join('') + '</div>'
    : '<div class="cl-muted" style="font-size:13px">No posts yet</div>';

  var snapHtml = '<section class="admin-snap-grid" aria-label="Recent activity and user snapshots">' +
    '<div class="cl-card admin-snap-card">' +
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('users') + '<span>Newest students</span></span>' +
        '<button type="button" class="cl-card-more" data-admin-switch="users">All users →</button>' +
      '</div>' +
      usersHtml +
    '</div>' +
    '<div class="cl-card admin-snap-card">' +
      '<div class="cl-card-title">' +
        '<span class="cl-card-title-main">' + icon('flame') + '<span>Latest posts</span></span>' +
        '<button type="button" class="cl-card-more" data-admin-switch="posts">All posts →</button>' +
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
          '<input type="search" id="admin-user-search" placeholder="Search by nickname, student ID or user ID…" aria-label="Search users" value="' + esc(state.userKeyword) + '" autocomplete="off">' +
        '</div>' +
        '<select class="cl-select admin-filter-select" id="admin-user-status" aria-label="Filter by account status">' +
          '<option value="all"' + (state.userStatus === 'all' ? ' selected' : '') + '>All statuses</option>' +
          '<option value="normal"' + (state.userStatus === 'normal' ? ' selected' : '') + '>Active accounts</option>' +
          '<option value="banned"' + (state.userStatus === 'banned' ? ' selected' : '') + '>Banned</option>' +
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
    countEl.textContent = 'Showing ' + filtered.length + ' (Total matches: ' + (res.total || 0) + ', students: ' + (res.studentTotal || 0) + ')';
  }

  if (!filtered.length) {
    bodyEl.innerHTML = emptyState({
      title: 'No matching users',
      desc: 'Try a different keyword or status filter',
      actionHtml: (state.userKeyword || state.userStatus !== 'all')
        ? '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-admin-user-reset>Clear filters</button>'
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
      var untilText = u.banned.until === 0 ? 'Banned permanently' : 'Banned until ' + formatDateTime(u.banned.until);
      statusHtml = '<div class="admin-status-stack">' +
        '<span class="cl-chip cl-chip--danger">Banned</span>' +
        '<span class="admin-ban-detail">' + esc(untilText) + ' · ' + esc(u.banned.reason || 'Violation of community guidelines') + '</span>' +
      '</div>';
    } else {
      statusHtml = '<span class="cl-chip cl-chip--success">Active</span>';
    }

    var actionsHtml = isAdmin
      ? '<span class="cl-chip cl-chip--primary">Protected administrator</span>'
      : (banned
          ? '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-unban-user="' + esc(u.id) + '">Unban</button>'
          : '<button type="button" class="cl-btn cl-btn--danger cl-btn--sm" data-ban-user="' + esc(u.id) + '">Ban</button>') +
        '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-reset-profile="' + esc(u.id) + '">Reset profile</button>';

    return '<tr>' +
      '<td>' +
        '<div class="admin-user-cell">' +
          '<a href="' + href + '">' + avatar(u, 'sm') + '</a>' +
          '<div class="admin-user-meta">' +
            '<div class="admin-user-name-row">' +
              '<a class="admin-user-name" href="' + href + '">' + esc(u.nickname) + '</a>' +
              (isAdmin ? '<span class="cl-chip cl-chip--primary">Administrator</span>' : '') +
            '</div>' +
            '<div class="admin-user-sub">Student ID ' + esc(u.studentId) + ' · ID ' + esc(u.id) + '</div>' +
          '</div>' +
        '</div>' +
      '</td>' +
      '<td data-label="Profile summary">' +
        '<div class="admin-user-bio" title="' + esc(u.bio || '') + '">' + (u.bio ? esc(u.bio) : '<span class="cl-muted">No bio yet</span>') + '</div>' +
        '<div class="admin-user-sub">Tags: ' + ((u.tags && u.tags.length) || 0) + ' · Visits: ' + (u.visitCount || 0) + '</div>' +
      '</td>' +
      '<td data-label="Last active"><span class="admin-user-sub">' + esc(timeAgo(u.lastActiveAt)) + '</span></td>' +
      '<td data-label="Account status">' + statusHtml + '</td>' +
      '<td data-label="Actions"><div class="admin-actions-cell">' + actionsHtml + '</div></td>' +
    '</tr>';
  }).join('');

  bodyEl.innerHTML =
    '<table class="admin-table">' +
      '<thead><tr><th>User</th><th>Profile &amp; visits</th><th>Last active</th><th>Status</th><th style="text-align:right">Actions</th></tr></thead>' +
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
          '<input type="search" id="admin-post-search" placeholder="Search post text, topics or author nickname…" aria-label="Search posts" value="' + esc(state.postKeyword) + '" autocomplete="off">' +
        '</div>' +
        '<select class="cl-select admin-filter-select" id="admin-post-status" aria-label="Filter by post status">' +
          '<option value="all"' + (state.postStatus === 'all' ? ' selected' : '') + '>All posts</option>' +
          '<option value="normal"' + (state.postStatus === 'normal' ? ' selected' : '') + '>Live</option>' +
          '<option value="taken_down"' + (state.postStatus === 'taken_down' ? ' selected' : '') + '>Taken down</option>' +
        '</select>' +
        '<select class="cl-select admin-filter-select" id="admin-post-sort" aria-label="Post sort order">' +
          '<option value="latest"' + (state.postSort === 'latest' ? ' selected' : '') + '>Latest</option>' +
          '<option value="hot"' + (state.postSort === 'hot' ? ' selected' : '') + '>Hottest first</option>' +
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
    countEl.textContent = state.postTotal + ' posts in total';
  }

  if (!state.posts.length) {
    bodyEl.innerHTML = emptyState({
      title: 'No matching posts',
      desc: 'Adjust the keyword or status filter and try again',
      actionHtml: (state.postKeyword || state.postStatus !== 'all')
        ? '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-admin-post-reset>Clear filters</button>'
        : ''
    });
    return;
  }

  var cards = state.posts.map(function (p) {
    var hidden = p.status === 'taken_down';
    var author = p.author || { id: p.authorId, nickname: 'Unknown user', avatar: '' };
    var imgs = imageList(p);
    var visText = p.visibility === 'friends' ? 'Friends only' : p.visibility === 'private' ? 'Only me' : 'Public';
    var topics = Array.isArray(p.topics) ? p.topics : [];
    var excerpt = String(p.content || '').trim() || ('[Image post · ' + imgs.length + ' images]');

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
            ? '<span class="cl-chip cl-chip--danger">Taken down</span>'
            : '<span class="cl-chip cl-chip--success">Live</span>') +
        '</div>' +
      '</div>' +
      '<div class="admin-post-main">' +
        (imgs.length ? '<img class="admin-post-thumb" src="' + esc(imgs[0]) + '" alt="Post cover thumbnail" loading="lazy">' : '') +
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
        ? '<div class="admin-takedown-note">Take-down reason: ' + esc(p.takedownReason || 'Violation of community guidelines') + '</div>'
        : '') +
      '<div class="admin-post-foot">' +
        '<div class="admin-post-stats">' +
          '<span>Likes: ' + (p.likes ? p.likes.length : 0) + '</span>' +
          '<span>Comments: ' + (p.comments ? p.comments.length : 0) + '</span>' +
          '<span>Favorites: ' + (p.favorites ? p.favorites.length : 0) + '</span>' +
          '<span>Reposts: ' + (p.reposts ? p.reposts.length : 0) + '</span>' +
          (imgs.length ? '<span>' + imgs.length + ' images</span>' : '') +
        '</div>' +
        '<div class="admin-post-actions">' +
          '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="post.html?id=' + encodeURIComponent(p.id) + '">View details</a>' +
          (hidden
            ? '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-restore-post="' + esc(p.id) + '">Restore post</button>'
            : '<button type="button" class="cl-btn cl-btn--danger cl-btn--sm" data-takedown-post="' + esc(p.id) + '">Take down</button>') +
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-admin-del-post="' + esc(p.id) + '">Delete</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }).join('');

  var tail = state.postHasMore
    ? '<div class="admin-more-wrap"><button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-admin-post-more>Load more posts</button></div>'
    : '';

  bodyEl.innerHTML = cards + tail;
}

/* ---------------- 数据加载 ---------------- */
async function loadOverview(seq) {
  var res = await store.adminStats();
  if (seq !== state.requestSeq) return;
  if (!res || !res.ok) {
    els.stage.innerHTML = emptyState({
      title: 'Failed to load the overview',
      desc: (res && res.error) || 'Please try again later',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>Retry</button>'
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
      title: 'Failed to load the user list',
      desc: (res && res.error) || 'Please try again later',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>Retry</button>'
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
        title: 'Failed to load the post list',
        desc: (res && res.error) || 'Please try again later',
        actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>Retry</button>'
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
      title: 'Failed to load the post list',
      desc: (filteredRes && filteredRes.error) || 'Please try again later',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>Retry</button>'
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
    console.error('[admin] load failed', err);
    els.stage.innerHTML = emptyState({
      title: 'Something went wrong while loading',
      desc: 'Please try again later',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-admin-retry>Retry</button>'
    });
  }
}

/* ---------------- 管理操作弹窗 ---------------- */
function openBanModal(user) {
  if (!user) return;
  var selectedMode = '7';
  modal({
    title: 'Ban account',
    bodyHtml:
      '<form class="admin-modal-form" id="admin-ban-form" novalidate>' +
        '<div class="admin-modal-user">' +
          avatar(user, 'sm') +
          '<div><div style="font-weight:700">' + esc(user.nickname) + '</div><div class="admin-user-sub">Student ID ' + esc(user.studentId) + '</div></div>' +
        '</div>' +
        '<div class="cl-field">' +
          '<span class="cl-label">Ban duration</span>' +
          '<div class="admin-presets" id="admin-ban-presets">' +
            '<button type="button" class="admin-preset-btn" data-days="1">1 day</button>' +
            '<button type="button" class="admin-preset-btn is-active" data-days="7">7 days</button>' +
            '<button type="button" class="admin-preset-btn" data-days="30">30 days</button>' +
            '<button type="button" class="admin-preset-btn" data-days="custom">Custom</button>' +
            '<button type="button" class="admin-preset-btn" data-days="perm">Permanent</button>' +
          '</div>' +
        '</div>' +
        '<div class="cl-field" id="admin-ban-custom-wrap" hidden>' +
          '<label class="cl-label" for="admin-ban-custom-days">Custom days (integer 1–3650)</label>' +
          '<input class="cl-input" id="admin-ban-custom-days" type="number" min="1" max="3650" step="1" placeholder="Enter ban days, e.g. 14">' +
          '<p class="cl-field-error" id="admin-ban-days-err" hidden></p>' +
        '</div>' +
        '<div class="cl-field">' +
          '<label class="cl-label" for="admin-ban-reason">Ban reason (up to 60 characters)</label>' +
          '<input class="cl-input" id="admin-ban-reason" type="text" maxlength="60" placeholder="Violation of community guidelines (leave blank for the default reason)">' +
        '</div>' +
      '</form>',
    actionsHtml:
      '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-ban-cancel>Cancel</button>' +
      '<button type="submit" form="admin-ban-form" class="cl-btn cl-btn--danger cl-btn--sm">Review and confirm</button>',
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
        var label = 'a permanent ban';
        if (selectedMode === 'custom') {
          var raw = String(customInput.value || '').trim();
          var num = Number(raw);
          if (!raw || !Number.isInteger(num) || num < 1 || num > 3650) {
            daysErr.textContent = 'Enter a whole number of days between 1 and 3650';
            daysErr.hidden = false;
            customInput.focus();
            return;
          }
          days = num;
          label = 'a ' + num + '-day ban';
        } else if (selectedMode !== 'perm') {
          days = Number(selectedMode);
          label = 'a ' + days + '-day ban';
        }

        var reason = String(reasonInput.value || '').trim().slice(0, 60) || 'Violation of community guidelines';
        var confirmed = await confirmDialog({
          title: 'Ban this account?',
          message: '"' + user.nickname + '" will be given ' + label + ' (reason: ' + reason + '), and their current session will end immediately.',
          confirmText: 'Confirm ban',
          danger: true
        });
        if (!confirmed) return;

        var res = await store.banUser(user.id, reason, days);
        if (!res || !res.ok) {
          toast((res && res.error) || 'Failed to ban the user', 'error');
          return;
        }
        close();
        toast('Banned user "' + user.nickname + '"', 'success');
      });
    }
  });
}

function openTakeDownModal(postId) {
  if (!postId) return;
  modal({
    title: 'Take down post',
    bodyHtml:
      '<form class="admin-modal-form" id="admin-takedown-form" novalidate>' +
        '<p style="margin:0">After take-down, regular users and guests will no longer see this post on the home page, Discover or profiles. Administrators can still review or restore it.</p>' +
        '<div class="cl-field">' +
          '<label class="cl-label" for="admin-takedown-reason">Take-down reason (up to 60 characters)</label>' +
          '<input class="cl-input" id="admin-takedown-reason" type="text" maxlength="60" placeholder="Violation of community guidelines (leave blank for the default reason)">' +
        '</div>' +
      '</form>',
    actionsHtml:
      '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-td-cancel>Cancel</button>' +
      '<button type="submit" form="admin-takedown-form" class="cl-btn cl-btn--danger cl-btn--sm">Confirm take-down</button>',
    onMount: function (el, close) {
      el.querySelector('[data-td-cancel]').addEventListener('click', close);
      var form = el.querySelector('#admin-takedown-form');
      var reasonInput = el.querySelector('#admin-takedown-reason');
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var reason = String(reasonInput.value || '').trim().slice(0, 60) || 'Violation of community guidelines';
        var confirmed = await confirmDialog({
          title: 'Take down this post?',
          message: 'Take-down reason: ' + reason,
          confirmText: 'Confirm take-down',
          danger: true
        });
        if (!confirmed) return;

        var res = await store.takeDownPost(postId, reason);
        if (!res || !res.ok) {
          toast((res && res.error) || 'Failed to take down the post', 'error');
          return;
        }
        close();
        toast('Post taken down', 'success');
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
        title: 'Reset demo data?',
        message: 'This will restore 8 seed accounts, 18 posts and 19 follow relationships, and clear all check-in records and drafts.',
        confirmText: 'Confirm reset',
        danger: true
      });
      if (!ok) return;
      els.resetDemoBtn.dataset.busy = '1';
      els.resetDemoBtn.setAttribute('aria-disabled', 'true');
      try {
        var res = await store.resetDemo();
        if (!res || !res.ok) {
          toast((res && res.error) || 'Reset failed', 'error');
          return;
        }
        toast('Default demo data restored', 'success');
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
      moreBtn.textContent = 'Loading…';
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
        title: 'Unban this account?',
        message: 'Once unbanned, the user can log in again and publish and interact normally.',
        confirmText: 'Confirm unban'
      });
      if (!okUnban) return;
      unbanBtn.dataset.busy = '1';
      try {
        var ures = await store.unbanUser(unbanId);
        if (!ures || !ures.ok) toast((ures && ures.error) || 'Failed to unban', 'error');
        else toast('User unbanned', 'success');
      } finally {
        delete unbanBtn.dataset.busy;
      }
      return;
    }

    var resetBtn = target.closest('[data-reset-profile]');
    if (resetBtn && resetBtn.dataset.busy !== '1') {
      var resetId = resetBtn.getAttribute('data-reset-profile');
      var okReset = await confirmDialog({
        title: 'Reset this user\'s profile?',
        message: 'This will clear the user\'s avatar, bio and interest tags (the account and posts are kept). This cannot be undone.',
        confirmText: 'Confirm reset',
        danger: true
      });
      if (!okReset) return;
      resetBtn.dataset.busy = '1';
      try {
        var rres = await store.resetUserProfile(resetId);
        if (!rres || !rres.ok) toast((rres && rres.error) || 'Reset failed', 'error');
        else toast('User profile reset', 'success');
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
        title: 'Restore this post?',
        message: 'Once restored, the post will be shown again under its original visibility.',
        confirmText: 'Confirm restore'
      });
      if (!okRestore) return;
      restoreBtn.dataset.busy = '1';
      try {
        var pRes = await store.restorePost(restoreId);
        if (!pRes || !pRes.ok) toast((pRes && pRes.error) || 'Failed to restore', 'error');
        else toast('Post restored', 'success');
      } finally {
        delete restoreBtn.dataset.busy;
      }
      return;
    }

    var delBtn = target.closest('[data-admin-del-post]');
    if (delBtn && delBtn.dataset.busy !== '1') {
      var delId = delBtn.getAttribute('data-admin-del-post');
      var okDel = await confirmDialog({
        title: 'Permanently delete this post?',
        message: 'This cannot be undone. Its comments, likes and favorites will also be removed.',
        confirmText: 'Confirm delete',
        danger: true
      });
      if (!okDel) return;
      delBtn.dataset.busy = '1';
      try {
        var dRes = await store.deletePost(delId);
        if (!dRes || !dRes.ok) toast((dRes && dRes.error) || 'Failed to delete', 'error');
        else toast('Post permanently deleted', 'success');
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
    toast('Failed to save local data. Check your browser storage.', 'error');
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
  init().catch(function (e) { console.error('[admin] initialization failed', e); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
