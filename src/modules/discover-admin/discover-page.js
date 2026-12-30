/* ============================================================
   荔园圈 · 发现页脚本（src/modules/discover-admin/discover-page.js）
   负责人：张逸（E）｜ discover.html（?q= 搜索 / ?topic= 话题）
   功能：
     - F27 全站搜索：读取/同步 ?q= 与 ?topic=、300ms 防抖、最新/最热排序、安全关键词高亮
     - F28 每日签到日历：近 28 天日历、连续/最长/累计天数、登录引导与跨区域同步
     - F29 兴趣推荐：可能感兴趣的同学（共同标签/理由/关注切换）与兴趣推荐动态
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell, restoreLikeBumps } from '../../components/shell.js';
import { esc, avatar } from '../../components/format.js';
import { icon } from '../../components/icons.js';
import { toast, requireLogin } from '../../components/overlay.js';
import { postCard, skeletonCards, emptyState } from '../../components/post-card.js';

var PAGE_SIZE = 8;
var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var IGNORED_CHANGE_REASONS = ['active', 'visit', 'visit-user'];

var state = {
  q: '',
  topic: '',
  sort: 'latest',
  page: 1,
  posts: [],
  totalPosts: 0,
  hasMore: false,
  users: [],
  topics: [],
  recPosts: [],
  recMode: 'hot',
  loading: false,
  loadingMore: false,
  requestSeq: 0,
  railSeq: 0,
  debounceTimer: null,
  changeTimer: null,
  lastStorageToastAt: 0,
  eventsBound: false,
  storeBound: false
};

var els = {};

function $(id) {
  return document.getElementById(id);
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* 先按原始关键词切分，再对每个片段调用 esc()，避免破坏实体字符且杜绝 XSS */
function highlightHtml(raw, keyword) {
  var text = String(raw == null ? '' : raw);
  var kw = String(keyword || '').trim();
  if (!kw) return esc(text);
  var re = new RegExp('(' + escapeRegExp(kw) + ')', 'gi');
  var parts = text.split(re);
  if (parts.length <= 1) return esc(text);
  var lower = kw.toLowerCase();
  return parts.map(function (part) {
    if (!part) return '';
    return part.toLowerCase() === lower
      ? '<mark class="disc-hl">' + esc(part) + '</mark>'
      : esc(part);
  }).join('');
}

/* 在已渲染的 postCard DOM 内对文本节点安全高亮，不改写链接/属性 */
function highlightCardTextNodes(root, keyword) {
  var kw = String(keyword || '').trim();
  if (!root || !kw) return;
  var lower = kw.toLowerCase();
  var re = new RegExp('(' + escapeRegExp(kw) + ')', 'gi');
  var targets = root.querySelectorAll('.cl-post-body, .cl-post-topics .cl-chip--topic');
  for (var i = 0; i < targets.length; i++) {
    var walker = document.createTreeWalker(targets[i], NodeFilter.SHOW_TEXT);
    var nodes = [];
    var cur;
    while ((cur = walker.nextNode())) {
      if (cur.nodeValue && cur.nodeValue.toLowerCase().indexOf(lower) > -1) nodes.push(cur);
    }
    for (var j = 0; j < nodes.length; j++) {
      var textNode = nodes[j];
      var parts = textNode.nodeValue.split(re);
      if (parts.length <= 1) continue;
      var frag = document.createDocumentFragment();
      for (var k = 0; k < parts.length; k++) {
        if (!parts[k]) continue;
        if (parts[k].toLowerCase() === lower) {
          var mark = document.createElement('mark');
          mark.className = 'disc-hl';
          mark.textContent = parts[k];
          frag.appendChild(mark);
        } else {
          frag.appendChild(document.createTextNode(parts[k]));
        }
      }
      if (textNode.parentNode) textNode.parentNode.replaceChild(frag, textNode);
    }
  }
}

function readParams() {
  var params = new URLSearchParams(location.search);
  state.q = String(params.get('q') || '').trim();
  state.topic = String(params.get('topic') || '').trim();
  state.sort = params.get('sort') === 'hot' ? 'hot' : 'latest';
}

function syncUrl() {
  var params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.topic) params.set('topic', state.topic);
  if (state.sort === 'hot') params.set('sort', 'hot');
  var query = params.toString();
  var nextUrl = 'discover.html' + (query ? '?' + query : '');
  try {
    history.replaceState(null, '', nextUrl);
  } catch { /* ignore */ }
}

function syncSearchInputs() {
  if (els.input && els.input.value !== state.q) els.input.value = state.q;
  if (els.clearBtn) els.clearBtn.hidden = !state.q;
  if (els.clearAll) els.clearAll.hidden = !(state.q || state.topic);
  var topbarInput = document.querySelector('#cl-topbar .cl-search input');
  if (topbarInput && topbarInput.value !== state.q) topbarInput.value = state.q;
}

function syncSortTabs() {
  if (!els.sort) return;
  var tabs = els.sort.querySelectorAll('.cl-tab');
  for (var i = 0; i < tabs.length; i++) {
    var active = tabs[i].getAttribute('data-sort') === state.sort;
    tabs[i].classList.toggle('is-active', active);
    tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
  }
}

function renderSummary() {
  if (!els.summary) return;
  var parts = [];
  if (state.q) parts.push('Keyword <strong>“' + esc(state.q) + '”</strong>');
  if (state.topic) parts.push('Topic <strong>#' + esc(state.topic) + '</strong>');
  if (!parts.length) {
    els.summary.innerHTML = 'Browsing all campus posts (<strong>' + state.totalPosts + '</strong> in total)';
    return;
  }
  els.summary.innerHTML = parts.join(' · ') + ' · <strong>' + state.totalPosts + '</strong> posts in total';
}

function computeInterestRecommendations(allPosts, me) {
  var items = Array.isArray(allPosts) ? allPosts.slice() : [];
  if (!items.length) return { mode: 'hot', items: [] };
  if (me && Array.isArray(me.tags) && me.tags.length) {
    var userTags = me.tags.map(function (t) { return String(t || '').trim(); }).filter(Boolean);
    var scored = items.map(function (post) {
      var matched = [];
      var topics = Array.isArray(post.topics) ? post.topics : [];
      var contentLower = String(post.content || '').toLowerCase();
      userTags.forEach(function (tag) {
        var lower = tag.toLowerCase();
        var hitTopic = topics.some(function (tp) { return String(tp).toLowerCase() === lower; });
        var hitContent = contentLower.indexOf(lower) > -1;
        if ((hitTopic || hitContent) && matched.indexOf(tag) === -1) matched.push(tag);
      });
      return { post: post, matched: matched, score: matched.length * 100 + (post.hotScore || 0) };
    }).filter(function (entry) { return entry.matched.length > 0; });

    scored.sort(function (a, b) {
      return b.score - a.score || b.post.createdAt - a.post.createdAt;
    });
    if (scored.length) {
      return {
        mode: 'interest',
        items: scored.slice(0, 3).map(function (entry) {
          return { post: entry.post, matched: entry.matched };
        })
      };
    }
  }
  items.sort(function (a, b) {
    return (b.hotScore || 0) - (a.hotScore || 0) || b.createdAt - a.createdAt;
  });
  return {
    mode: 'hot',
    items: items.slice(0, 3).map(function (post) { return { post: post, matched: [] }; })
  };
}

function renderLoading() {
  if (!els.stage) return;
  els.stage.innerHTML = '<div class="cl-feed-list" role="status"><span class="cl-sr-only">Loading Discover content</span>' + skeletonCards(3) + '</div>';
}

function renderTopicsBar(items) {
  if (!els.topics) return;
  var list = Array.isArray(items) ? items.slice() : [];
  if (state.topic && !list.some(function (t) { return String(t.topic).toLowerCase() === state.topic.toLowerCase(); })) {
    list.unshift({ topic: state.topic, count: state.totalPosts });
  }
  if (!list.length) {
    els.topics.innerHTML = '<span class="cl-muted" style="font-size:12px">No hot topics yet</span>';
    return;
  }
  var allSelected = !state.topic;
  var allBtn = '<button type="button" class="cl-chip disc-topic-chip' + (allSelected ? ' is-selected' : '') + '" data-topic-pick="">All</button>';
  var chips = list.map(function (item) {
    var selected = state.topic && String(item.topic).toLowerCase() === state.topic.toLowerCase();
    return '<button type="button" class="cl-chip cl-chip--topic disc-topic-chip' + (selected ? ' is-selected' : '') + '" data-topic-pick="' + esc(item.topic) + '">' +
      '<span>' + esc(item.topic) + '</span>' +
      '<span class="disc-topic-count">' + (item.count || 0) + '</span>' +
    '</button>';
  }).join('');
  els.topics.innerHTML = allBtn + chips;
}

function renderUserSearchCard(user, keyword) {
  var me = store.currentUser();
  var isSelf = !!(me && me.id === user.id);
  var following = !isSelf && store.isFollowing(user.id);
  var href = isSelf ? 'profile.html' : 'user.html?id=' + encodeURIComponent(user.id);
  var tags = Array.isArray(user.tags) ? user.tags.slice(0, 3) : [];
  var tagsHtml = tags.length
    ? '<div class="disc-user-tags">' + tags.map(function (tag) {
        return '<span class="disc-mini-tag">' + highlightHtml(tag, keyword) + '</span>';
      }).join('') + '</div>'
    : '';
  var actionHtml = isSelf
    ? '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="profile.html">Me</a>'
    : '<button type="button" class="cl-btn ' + (following ? 'cl-btn--ghost' : 'cl-btn--outline') + ' cl-btn--sm" data-follow-uid="' + esc(user.id) + '" aria-pressed="' + (following ? 'true' : 'false') + '">' +
        (following ? 'Following' : '+ Follow') +
      '</button>';
  return '' +
    '<article class="disc-user-card">' +
      '<a href="' + href + '" aria-label="View the profile of ' + esc(user.nickname) + '">' + avatar(user, 'md') + '</a>' +
      '<div class="disc-user-body">' +
        '<a class="disc-user-name" href="' + href + '">' + highlightHtml(user.nickname, keyword) + '</a>' +
        '<p class="disc-user-bio">' + (user.bio ? highlightHtml(user.bio, keyword) : '<span class="cl-muted">No bio yet</span>') + '</p>' +
        tagsHtml +
      '</div>' +
      actionHtml +
    '</article>';
}

function renderStage() {
  if (!els.stage) return;
  var hasFilter = !!(state.q || state.topic);
  var html = [];

  if (hasFilter) {
    if (state.topics.length) {
      html.push(
        '<section class="disc-section" aria-label="Matching topics">' +
          '<div class="disc-section-head">' +
            '<h2 class="disc-section-title">' + icon('sparkles') + '<span>Related topics</span></h2>' +
          '</div>' +
          '<div class="disc-match-topics">' +
            state.topics.map(function (item) {
              var selected = state.topic && String(item.topic).toLowerCase() === state.topic.toLowerCase();
              return '<button type="button" class="cl-chip cl-chip--topic disc-topic-chip' + (selected ? ' is-selected' : '') + '" data-topic-pick="' + esc(item.topic) + '">' +
                '<span>' + highlightHtml(item.topic, state.q) + '</span>' +
                '<span class="disc-topic-count">' + item.count + '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</section>'
      );
    }

    if (state.users.length) {
      html.push(
        '<section class="disc-section" aria-label="Related classmates">' +
          '<div class="disc-section-head">' +
            '<h2 class="disc-section-title">' + icon('users') + '<span>Related classmates</span></h2>' +
            '<span class="disc-section-sub">' + state.users.length + ' matching classmates</span>' +
          '</div>' +
          '<div class="disc-user-grid">' +
            state.users.map(function (u) { return renderUserSearchCard(u, state.q); }).join('') +
          '</div>' +
        '</section>'
      );
    }

    var postsHtml;
    if (state.posts.length) {
      postsHtml = '<div class="cl-feed-list" id="disc-posts-list">' +
        state.posts.map(function (p) { return postCard(p); }).join('') +
      '</div>';
    } else if (!state.users.length && !state.topics.length) {
      postsHtml = emptyState({
        title: 'No matching content found',
        desc: 'Try another keyword or clear the topic filter.',
        actionHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-disc-reset>Clear filters</button>'
      });
    } else {
      postsHtml = emptyState({
        title: 'No matching posts',
        desc: 'Try adjusting the keyword or switching to all topics.',
        actionHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-disc-reset>View all posts</button>'
      });
    }

    var tailHtml = '';
    if (state.hasMore) {
      tailHtml = '<div class="disc-more-wrap"><button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-disc-more>' +
        (state.loadingMore ? 'Loading…' : 'Load more posts') + '</button></div>';
    } else if (state.posts.length) {
      tailHtml = '<div class="disc-list-end">All matching posts are shown</div>';
    }

    html.push(
      '<section class="disc-section" aria-label="Post search results">' +
        '<div class="disc-section-head">' +
          '<h2 class="disc-section-title">' + icon('search') + '<span>Related posts</span></h2>' +
          '<span class="disc-section-sub">' + state.totalPosts + ' results</span>' +
        '</div>' +
        postsHtml + tailHtml +
      '</section>'
    );
  } else {
    if (state.recPosts.length) {
      var me = store.currentUser();
      var recTitle = state.recMode === 'interest' ? 'Recommended for you · Interest match' : 'Campus highlights';
      var recSub = state.recMode === 'interest'
        ? 'Matched to your interest tags'
        : (me ? 'Add interest tags on your profile for better recommendations' : 'Log in for recommendations based on your interest tags');
      html.push(
        '<section class="disc-section" aria-label="Recommended posts">' +
          '<div class="disc-section-head">' +
            '<h2 class="disc-section-title">' + icon('sparkles') + '<span>' + esc(recTitle) + '</span></h2>' +
            '<span class="disc-section-sub">' + esc(recSub) + '</span>' +
          '</div>' +
          '<div class="cl-feed-list" id="disc-rec-posts-list">' +
            state.recPosts.map(function (entry) {
              var reasonHtml = entry.matched && entry.matched.length
                ? '<div class="disc-rec-reason">' + icon('sparkles') + '<span>Matched interests:</span>' +
                    entry.matched.map(function (t) { return '<span class="cl-chip cl-chip--gold">' + esc(t) + '</span>'; }).join('') +
                  '</div>'
                : '';
              return '<div class="disc-rec-wrap">' + reasonHtml + postCard(entry.post) + '</div>';
            }).join('') +
          '</div>' +
        '</section>'
      );
    }

    var allPostsHtml = state.posts.length
      ? '<div class="cl-feed-list" id="disc-posts-list">' + state.posts.map(function (p) { return postCard(p); }).join('') + '</div>'
      : emptyState({ title: 'No public posts yet', desc: 'Visit the home page or publish the first campus post.', actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">Publish a post</a>' });

    var allTailHtml = '';
    if (state.hasMore) {
      allTailHtml = '<div class="disc-more-wrap"><button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-disc-more>' +
        (state.loadingMore ? 'Loading…' : 'Load more posts') + '</button></div>';
    } else if (state.posts.length) {
      allTailHtml = '<div class="disc-list-end">All campus posts are shown</div>';
    }

    html.push(
      '<section class="disc-section" aria-label="All campus posts">' +
        '<div class="disc-section-head">' +
          '<h2 class="disc-section-title">' + icon('flame') + '<span>All campus posts</span></h2>' +
          '<span class="disc-section-sub">' + (state.sort === 'hot' ? 'Sorted by heat' : 'Sorted by publish time') + '</span>' +
        '</div>' +
        allPostsHtml + allTailHtml +
      '</section>'
    );
  }

  els.stage.innerHTML = html.join('');
  if (state.q) highlightCardTextNodes(els.stage, state.q);
  restoreLikeBumps(els.stage);
}

async function loadData(page, append) {
  var seq = ++state.requestSeq;
  if (append) {
    state.loadingMore = true;
    var moreBtn = els.stage && els.stage.querySelector('[data-disc-more]');
    if (moreBtn) {
      moreBtn.textContent = 'Loading…';
      moreBtn.setAttribute('aria-disabled', 'true');
    }
  } else {
    state.loading = true;
    if (!state.posts.length) renderLoading();
  }

  try {
    var hotTopicsPromise = !append ? store.getHotTopics(12) : Promise.resolve(null);
    var recCandidatesPromise = !append && !state.q && !state.topic
      ? store.listPosts({ scope: 'all', sort: 'hot', page: 1, size: 50 })
      : Promise.resolve(null);

    var postsRes = null;
    var users = [];
    var topics = [];

    if (state.topic) {
      var listRes = await store.listPosts({
        scope: 'all',
        keyword: state.q,
        topic: state.topic,
        sort: state.sort,
        page: page,
        size: PAGE_SIZE
      });
      postsRes = listRes;
      if (state.q && !append) {
        var extra = await store.search(state.q, { sort: state.sort, page: 1, size: 1 });
        if (extra && extra.ok) {
          users = extra.users || [];
          topics = extra.topics || [];
        }
      }
    } else if (state.q) {
      var searchRes = await store.search(state.q, {
        sort: state.sort,
        page: page,
        size: PAGE_SIZE
      });
      if (searchRes && searchRes.ok) {
        postsRes = searchRes.posts;
        users = searchRes.users || [];
        topics = searchRes.topics || [];
      }
    } else {
      postsRes = await store.listPosts({
        scope: 'all',
        sort: state.sort,
        page: page,
        size: PAGE_SIZE
      });
    }

    var hotRes = await hotTopicsPromise;
    var recRes = await recCandidatesPromise;
    if (seq !== state.requestSeq) return;

    if (!postsRes || postsRes.ok === false) {
      els.stage.innerHTML = emptyState({
        title: 'Failed to load content',
        desc: (postsRes && postsRes.error) || 'Check your network connection or try again later',
        actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-disc-retry>Retry</button>'
      });
      return;
    }

    var incoming = postsRes.items || [];
    state.page = postsRes.page || page;
    state.totalPosts = postsRes.total || 0;
    state.hasMore = !!postsRes.hasMore;
    state.posts = append ? state.posts.concat(incoming) : incoming;
    if (!append) {
      state.users = users;
      state.topics = topics;
      if (hotRes && hotRes.ok) renderTopicsBar(hotRes.items);
      if (recRes && recRes.ok) {
        var recComputed = computeInterestRecommendations(recRes.items, store.currentUser());
        state.recMode = recComputed.mode;
        state.recPosts = recComputed.items;
      } else {
        state.recPosts = [];
      }
    }
    renderSummary();
    renderStage();
  } catch (err) {
    if (seq !== state.requestSeq) return;
    console.error('[discover] load failed', err);
    els.stage.innerHTML = emptyState({
      title: 'Something went wrong while loading',
      desc: 'Click the button below to retry',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-disc-retry>Retry</button>'
    });
  } finally {
    if (seq === state.requestSeq) {
      state.loading = false;
      state.loadingMore = false;
    }
  }
}

async function renderCheckin(seq) {
  if (!els.checkin) return;
  var me = store.currentUser();
  var res = await store.getCheckin();
  if (seq !== undefined && seq !== state.railSeq) return;
  if (!res || !res.ok) return;

  var calendar = Array.isArray(res.calendar) ? res.calendar : [];
  var leading = 0;
  if (calendar.length) {
    var parts = String(calendar[0].date).split('-');
    var firstDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    leading = Number.isFinite(firstDate.getDay()) ? firstDate.getDay() : 0;
  }

  var spacers = '';
  for (var s = 0; s < leading; s++) spacers += '<div class="disc-cal-spacer" aria-hidden="true"></div>';

  var cells = calendar.map(function (d) {
    var dateParts = String(d.date).split('-');
    var dt = new Date(Number(dateParts[0]), Number(dateParts[1]) - 1, Number(dateParts[2]));
    var wLabel = WEEKDAYS[dt.getDay()] || '';
    var label = String(d.day);
    var tip = d.date + ' (' + wLabel + ')' + (d.checked ? ' checked in' : ' not checked in');
    return '<div class="disc-cal-cell' + (d.checked ? ' is-checked' : '') + (d.isToday ? ' is-today' : '') + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' +
      '<span>' + esc(label) + '</span>' +
      '<span class="disc-cal-dot" aria-hidden="true"></span>' +
    '</div>';
  }).join('');

  var statusChip = res.checkedToday
    ? '<span class="cl-chip cl-chip--success">Checked in today</span>'
    : '<span class="cl-chip cl-chip--gold">Not checked in</span>';

  var btnHtml;
  if (!me) {
    btnHtml = '<button type="button" class="cl-btn cl-btn--ink cl-btn--sm disc-checkin-btn" data-disc-checkin>Log in to check in</button>';
  } else if (res.checkedToday) {
    btnHtml = '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm disc-checkin-btn" disabled>' + icon('check') + 'Checked in today</button>';
  } else {
    btnHtml = '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm disc-checkin-btn" data-disc-checkin>' + icon('calendar') + 'Check in</button>';
  }

  els.checkin.innerHTML =
    '<div class="disc-checkin-head">' +
      '<div class="disc-checkin-title">' + icon('calendar') + '<span>28-day check-in calendar</span></div>' +
      statusChip +
    '</div>' +
    '<div class="disc-checkin-stats">' +
      '<div class="disc-stat-pill"><span class="disc-stat-num">' + (res.streak || 0) + '</span><span class="disc-stat-label">Current streak</span></div>' +
      '<div class="disc-stat-pill"><span class="disc-stat-num">' + (res.longest || 0) + '</span><span class="disc-stat-label">Longest streak</span></div>' +
      '<div class="disc-stat-pill"><span class="disc-stat-num">' + (res.total || 0) + '</span><span class="disc-stat-label">Total days</span></div>' +
    '</div>' +
    '<div class="disc-cal-weekdays" aria-hidden="true">' +
      WEEKDAYS.map(function (w) { return '<span>' + w + '</span>'; }).join('') +
    '</div>' +
    '<div class="disc-cal-grid" role="grid" aria-label="Check-in records for the last 28 days">' + spacers + cells + '</div>' +
    btnHtml +
    '<div class="disc-checkin-hint">' + (me ? 'Synced in real time with the check-in card on the home page' : 'Log in to check in once a day') + '</div>';
}

async function renderRecommendedUsers(seq) {
  if (!els.recUsers) return;
  var res = await store.getRecommendedUsers(5);
  if (seq !== undefined && seq !== state.railSeq) return;
  var items = res && res.ok ? (res.items || []) : [];
  var body = items.length
    ? '<div class="disc-rec-user-list">' + items.map(function (u) {
        var metaText = u.reason || (u.followerCount ? u.followerCount + ' followers' : 'Active campus student');
        return '<div class="disc-rec-user">' +
          '<a href="user.html?id=' + encodeURIComponent(u.id) + '" aria-label="View the profile of ' + esc(u.nickname) + '">' + avatar(u, 'sm') + '</a>' +
          '<a class="disc-rec-user-info" href="user.html?id=' + encodeURIComponent(u.id) + '">' +
            '<span class="disc-rec-user-name">' + esc(u.nickname) + '</span>' +
            '<span class="disc-rec-user-meta">' + esc(metaText) + '</span>' +
          '</a>' +
          '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-follow-uid="' + esc(u.id) + '" aria-pressed="false">+ Follow</button>' +
        '</div>';
      }).join('') + '</div>'
    : '<div class="disc-rec-empty">You already follow all suggested classmates</div>';

  els.recUsers.innerHTML =
    '<div class="cl-card-title">' +
      '<span class="cl-card-title-main">' + icon('users') + '<span>Classmates you may like</span></span>' +
    '</div>' + body;
}

async function refreshRail() {
  var seq = ++state.railSeq;
  await Promise.all([renderCheckin(seq), renderRecommendedUsers(seq)]);
}

function applyQueryChange(nextQ, nextTopic, immediate) {
  state.q = String(nextQ || '').trim();
  state.topic = String(nextTopic || '').trim();
  syncSearchInputs();
  syncUrl();
  clearTimeout(state.debounceTimer);
  if (immediate) {
    loadData(1, false);
  } else {
    state.debounceTimer = setTimeout(function () {
      loadData(1, false);
    }, 300);
  }
}

async function handleFollowToggle(btn) {
  if (btn.dataset.busy === '1') return;
  if (!requireLogin('Log in to follow classmates.')) return;
  var uid = btn.getAttribute('data-follow-uid');
  if (!uid) return;
  btn.dataset.busy = '1';
  btn.setAttribute('aria-disabled', 'true');
  try {
    var already = store.isFollowing(uid);
    var res = already ? await store.unfollow(uid) : await store.follow(uid);
    if (!res || !res.ok) {
      toast((res && res.error) || 'Something went wrong', 'error');
      return;
    }
    toast(already ? 'Unfollowed' : 'Followed', already ? '' : 'success');
  } finally {
    delete btn.dataset.busy;
    btn.removeAttribute('aria-disabled');
  }
}

async function handleCheckinClick(btn) {
  if (btn.dataset.busy === '1') return;
  if (!store.currentUser()) {
    requireLogin('Log in to check in daily and build your streak.');
    return;
  }
  btn.dataset.busy = '1';
  btn.setAttribute('aria-disabled', 'true');
  try {
    var res = await store.checkin();
    if (!res || !res.ok) {
      toast((res && res.error) || 'Check-in failed', 'error');
      return;
    }
    if (res.already) {
      await renderCheckin(state.railSeq);
      toast('You have already checked in today');
    } else {
      toast('Checked in! Your streak is now ' + res.streak + (res.streak === 1 ? ' day' : ' days'), 'success');
    }
  } finally {
    delete btn.dataset.busy;
    btn.removeAttribute('aria-disabled');
  }
}

function bindEvents() {
  if (state.eventsBound) return;
  state.eventsBound = true;

  if (els.input) {
    els.input.addEventListener('input', function () {
      applyQueryChange(els.input.value, state.topic, false);
    });
  }

  if (els.form) {
    els.form.addEventListener('submit', function (e) {
      e.preventDefault();
      applyQueryChange(els.input ? els.input.value : '', state.topic, true);
    });
  }

  if (els.clearBtn) {
    els.clearBtn.addEventListener('click', function () {
      applyQueryChange('', state.topic, true);
      if (els.input) els.input.focus();
    });
  }

  if (els.clearAll) {
    els.clearAll.addEventListener('click', function () {
      applyQueryChange('', '', true);
    });
  }

  /* 同步顶栏搜索框，避免当前页提交触发整页刷新 */
  var topbar = document.getElementById('cl-topbar');
  if (topbar) {
    topbar.addEventListener('submit', function (e) {
      var searchForm = e.target && e.target.closest && e.target.closest('.cl-search');
      if (!searchForm) return;
      e.preventDefault();
      var input = searchForm.querySelector('input[name="q"]');
      applyQueryChange(input ? input.value : '', state.topic, true);
    });
    topbar.addEventListener('input', function (e) {
      var input = e.target && e.target.closest && e.target.closest('.cl-search input[name="q"]');
      if (!input) return;
      applyQueryChange(input.value, state.topic, false);
    });
  }

  if (els.sort) {
    els.sort.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-sort]');
      if (!tab) return;
      var nextSort = tab.getAttribute('data-sort') === 'hot' ? 'hot' : 'latest';
      if (nextSort === state.sort) return;
      state.sort = nextSort;
      syncSortTabs();
      syncUrl();
      loadData(1, false);
    });
    els.sort.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      var tabs = Array.from(els.sort.querySelectorAll('.cl-tab'));
      var idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      e.preventDefault();
      var targetIdx = idx;
      if (e.key === 'ArrowRight') targetIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') targetIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') targetIdx = 0;
      else targetIdx = tabs.length - 1;
      tabs[targetIdx].focus();
      tabs[targetIdx].click();
    });
  }

  var main = document.getElementById('cl-main');
  if (main) {
    main.addEventListener('click', function (e) {
      var topicBtn = e.target.closest('[data-topic-pick]');
      if (topicBtn) {
        var picked = topicBtn.getAttribute('data-topic-pick') || '';
        var nextTopic = picked && state.topic && picked.toLowerCase() === state.topic.toLowerCase() ? '' : picked;
        applyQueryChange(state.q, nextTopic, true);
        return;
      }

      var resetBtn = e.target.closest('[data-disc-reset]');
      if (resetBtn) {
        applyQueryChange('', '', true);
        return;
      }

      var retryBtn = e.target.closest('[data-disc-retry]');
      if (retryBtn) {
        loadData(1, false);
        return;
      }

      var moreBtn = e.target.closest('[data-disc-more]');
      if (moreBtn && !state.loadingMore && state.hasMore) {
        loadData(state.page + 1, true);
        return;
      }

      var followBtn = e.target.closest('[data-follow-uid]');
      if (followBtn) {
        handleFollowToggle(followBtn);
        return;
      }

      var checkinBtn = e.target.closest('[data-disc-checkin]');
      if (checkinBtn) {
        handleCheckinClick(checkinBtn);
      }
    });
  }
}

function scheduleStoreRefresh(onlyCheckin) {
  clearTimeout(state.changeTimer);
  state.changeTimer = setTimeout(async function () {
    if (onlyCheckin) {
      await renderCheckin(++state.railSeq);
      return;
    }
    var targetCount = Math.max(PAGE_SIZE, state.page * PAGE_SIZE);
    var savedPage = state.page;
    var seq = ++state.requestSeq;
    try {
      var hotPromise = store.getHotTopics(12);
      var recPromise = !state.q && !state.topic
        ? store.listPosts({ scope: 'all', sort: 'hot', page: 1, size: 50 })
        : Promise.resolve(null);
      var postsRes = null;
      var users = [];
      var topics = [];
      if (state.topic) {
        postsRes = await store.listPosts({
          scope: 'all', keyword: state.q, topic: state.topic, sort: state.sort, page: 1, size: targetCount
        });
        if (state.q) {
          var extra = await store.search(state.q, { sort: state.sort, page: 1, size: 1 });
          if (extra && extra.ok) {
            users = extra.users || [];
            topics = extra.topics || [];
          }
        }
      } else if (state.q) {
        var searchRes = await store.search(state.q, { sort: state.sort, page: 1, size: targetCount });
        if (searchRes && searchRes.ok) {
          postsRes = searchRes.posts;
          users = searchRes.users || [];
          topics = searchRes.topics || [];
        }
      } else {
        postsRes = await store.listPosts({ scope: 'all', sort: state.sort, page: 1, size: targetCount });
      }
      var hotRes = await hotPromise;
      var recRes = await recPromise;
      if (seq !== state.requestSeq) return;
      if (postsRes && postsRes.ok) {
        state.posts = postsRes.items || [];
        state.totalPosts = postsRes.total || 0;
        state.hasMore = !!postsRes.hasMore;
        state.page = savedPage;
        state.users = users;
        state.topics = topics;
        if (hotRes && hotRes.ok) renderTopicsBar(hotRes.items);
        if (recRes && recRes.ok) {
          var recComputed = computeInterestRecommendations(recRes.items, store.currentUser());
          state.recMode = recComputed.mode;
          state.recPosts = recComputed.items;
        }
        renderSummary();
        renderStage();
      }
    } catch { /* ignore */ }
    refreshRail();
  }, 80);
}

function bindStore() {
  if (state.storeBound) return;
  state.storeBound = true;
  store.on('auth', function () {
    scheduleStoreRefresh(false);
  });
  store.on('change', function (event) {
    var reason = event && event.reason;
    if (IGNORED_CHANGE_REASONS.indexOf(reason) > -1) return;
    scheduleStoreRefresh(reason === 'checkin');
  });
  store.on('storage-error', function () {
    var now = Date.now();
    if (now - state.lastStorageToastAt < 3000) return;
    state.lastStorageToastAt = now;
    toast('Failed to save local data. Check your browser storage.', 'error');
  });
}

function initStaticIcons() {
  var searchIconEl = $('disc-search-icon');
  if (searchIconEl) searchIconEl.innerHTML = icon('search');
  if (els.clearBtn) els.clearBtn.innerHTML = icon('close');
  var topicLabel = $('disc-topics-label');
  if (topicLabel) topicLabel.innerHTML = icon('sparkles') + '<span>Hot topics</span>';
}

async function init() {
  await store.ready();
  var shell = mountShell({ active: 'discover' });
  if (!shell.canAccess) return;

  els.form = $('disc-search-form');
  els.input = $('disc-search-input');
  els.clearBtn = $('disc-search-clear');
  els.clearAll = $('disc-clear-all');
  els.topics = $('disc-topics');
  els.summary = $('disc-summary');
  els.sort = $('disc-sort');
  els.stage = $('disc-stage');
  els.checkin = $('disc-checkin');
  els.recUsers = $('disc-rec-users');

  initStaticIcons();
  readParams();
  syncSearchInputs();
  syncSortTabs();
  bindEvents();
  bindStore();

  await Promise.all([loadData(1, false), refreshRail()]);
}

function boot() {
  init().catch(function (e) { console.error('[discover] initialization failed', e); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
