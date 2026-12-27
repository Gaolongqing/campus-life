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
var WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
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
  if (state.q) parts.push('关键词 <strong>“' + esc(state.q) + '”</strong>');
  if (state.topic) parts.push('话题 <strong>#' + esc(state.topic) + '</strong>');
  if (!parts.length) {
    els.summary.innerHTML = '浏览全站校园动态（共 <strong>' + state.totalPosts + '</strong> 条）';
    return;
  }
  els.summary.innerHTML = parts.join(' · ') + ' · 共 <strong>' + state.totalPosts + '</strong> 条动态';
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
  els.stage.innerHTML = '<div class="cl-feed-list" role="status"><span class="cl-sr-only">正在加载发现内容</span>' + skeletonCards(3) + '</div>';
}

function renderTopicsBar(items) {
  if (!els.topics) return;
  var list = Array.isArray(items) ? items.slice() : [];
  if (state.topic && !list.some(function (t) { return String(t.topic).toLowerCase() === state.topic.toLowerCase(); })) {
    list.unshift({ topic: state.topic, count: state.totalPosts });
  }
  if (!list.length) {
    els.topics.innerHTML = '<span class="cl-muted" style="font-size:12px">暂无热门话题</span>';
    return;
  }
  var allSelected = !state.topic;
  var allBtn = '<button type="button" class="cl-chip disc-topic-chip' + (allSelected ? ' is-selected' : '') + '" data-topic-pick="">全部</button>';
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
    ? '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="profile.html">我自己</a>'
    : '<button type="button" class="cl-btn ' + (following ? 'cl-btn--ghost' : 'cl-btn--outline') + ' cl-btn--sm" data-follow-uid="' + esc(user.id) + '" aria-pressed="' + (following ? 'true' : 'false') + '">' +
        (following ? '已关注' : '+ 关注') +
      '</button>';
  return '' +
    '<article class="disc-user-card">' +
      '<a href="' + href + '" aria-label="查看 ' + esc(user.nickname) + ' 的主页">' + avatar(user, 'md') + '</a>' +
      '<div class="disc-user-body">' +
        '<a class="disc-user-name" href="' + href + '">' + highlightHtml(user.nickname, keyword) + '</a>' +
        '<p class="disc-user-bio">' + (user.bio ? highlightHtml(user.bio, keyword) : '<span class="cl-muted">暂无个人简介</span>') + '</p>' +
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
        '<section class="disc-section" aria-label="匹配话题">' +
          '<div class="disc-section-head">' +
            '<h2 class="disc-section-title">' + icon('sparkles') + '<span>相关话题</span></h2>' +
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
        '<section class="disc-section" aria-label="相关同学">' +
          '<div class="disc-section-head">' +
            '<h2 class="disc-section-title">' + icon('users') + '<span>相关同学</span></h2>' +
            '<span class="disc-section-sub">共 ' + state.users.length + ' 位匹配同学</span>' +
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
        title: '没有找到相关内容',
        desc: '换个关键词或清除话题筛选再试试看吧',
        actionHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-disc-reset>清空筛选</button>'
      });
    } else {
      postsHtml = emptyState({
        title: '暂无匹配动态',
        desc: '试试调整关键词或切换到全部话题',
        actionHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-disc-reset>查看全部动态</button>'
      });
    }

    var tailHtml = '';
    if (state.hasMore) {
      tailHtml = '<div class="disc-more-wrap"><button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-disc-more>' +
        (state.loadingMore ? '正在加载…' : '加载更多动态') + '</button></div>';
    } else if (state.posts.length) {
      tailHtml = '<div class="disc-list-end">已展示全部匹配动态</div>';
    }

    html.push(
      '<section class="disc-section" aria-label="动态搜索结果">' +
        '<div class="disc-section-head">' +
          '<h2 class="disc-section-title">' + icon('search') + '<span>相关动态</span></h2>' +
          '<span class="disc-section-sub">' + state.totalPosts + ' 条结果</span>' +
        '</div>' +
        postsHtml + tailHtml +
      '</section>'
    );
  } else {
    if (state.recPosts.length) {
      var me = store.currentUser();
      var recTitle = state.recMode === 'interest' ? '为你推荐 · 兴趣匹配' : '校园热议精选';
      var recSub = state.recMode === 'interest'
        ? '根据你的兴趣标签匹配'
        : (me ? '在个人主页设置兴趣标签可获得更精准推荐' : '登录后按你的兴趣标签个性化推荐');
      html.push(
        '<section class="disc-section" aria-label="兴趣推荐动态">' +
          '<div class="disc-section-head">' +
            '<h2 class="disc-section-title">' + icon('sparkles') + '<span>' + esc(recTitle) + '</span></h2>' +
            '<span class="disc-section-sub">' + esc(recSub) + '</span>' +
          '</div>' +
          '<div class="cl-feed-list" id="disc-rec-posts-list">' +
            state.recPosts.map(function (entry) {
              var reasonHtml = entry.matched && entry.matched.length
                ? '<div class="disc-rec-reason">' + icon('sparkles') + '<span>匹配兴趣：</span>' +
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
      : emptyState({ title: '还没有公开动态', desc: '去首页看看或发第一条校园动态吧', actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">发布动态</a>' });

    var allTailHtml = '';
    if (state.hasMore) {
      allTailHtml = '<div class="disc-more-wrap"><button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-disc-more>' +
        (state.loadingMore ? '正在加载…' : '加载更多动态') + '</button></div>';
    } else if (state.posts.length) {
      allTailHtml = '<div class="disc-list-end">已展示全部校园动态</div>';
    }

    html.push(
      '<section class="disc-section" aria-label="全部校园动态">' +
        '<div class="disc-section-head">' +
          '<h2 class="disc-section-title">' + icon('flame') + '<span>全部校园动态</span></h2>' +
          '<span class="disc-section-sub">' + (state.sort === 'hot' ? '按热度排序' : '按发布时间排序') + '</span>' +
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
      moreBtn.textContent = '正在加载…';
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
        title: '内容加载失败',
        desc: (postsRes && postsRes.error) || '请检查网络连接或稍后重试',
        actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-disc-retry>重试</button>'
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
    console.error('[discover] 加载失败', err);
    els.stage.innerHTML = emptyState({
      title: '加载出现异常',
      desc: '请点击下方按钮重试',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-disc-retry>重试</button>'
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
    var label = d.isToday ? '今' : String(d.day);
    var tip = d.date + ' 周' + wLabel + (d.checked ? ' 已签到' : ' 未签到');
    return '<div class="disc-cal-cell' + (d.checked ? ' is-checked' : '') + (d.isToday ? ' is-today' : '') + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' +
      '<span>' + esc(label) + '</span>' +
      '<span class="disc-cal-dot" aria-hidden="true"></span>' +
    '</div>';
  }).join('');

  var statusChip = res.checkedToday
    ? '<span class="cl-chip cl-chip--success">今日已签</span>'
    : '<span class="cl-chip cl-chip--gold">今日未签</span>';

  var btnHtml;
  if (!me) {
    btnHtml = '<button type="button" class="cl-btn cl-btn--ink cl-btn--sm disc-checkin-btn" data-disc-checkin>登录后签到打卡</button>';
  } else if (res.checkedToday) {
    btnHtml = '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm disc-checkin-btn" disabled>' + icon('check') + '今日已签到</button>';
  } else {
    btnHtml = '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm disc-checkin-btn" data-disc-checkin>' + icon('calendar') + '签到打卡</button>';
  }

  els.checkin.innerHTML =
    '<div class="disc-checkin-head">' +
      '<div class="disc-checkin-title">' + icon('calendar') + '<span>28 天签到日历</span></div>' +
      statusChip +
    '</div>' +
    '<div class="disc-checkin-stats">' +
      '<div class="disc-stat-pill"><span class="disc-stat-num">' + (res.streak || 0) + '</span><span class="disc-stat-label">连续签到</span></div>' +
      '<div class="disc-stat-pill"><span class="disc-stat-num">' + (res.longest || 0) + '</span><span class="disc-stat-label">最长连续</span></div>' +
      '<div class="disc-stat-pill"><span class="disc-stat-num">' + (res.total || 0) + '</span><span class="disc-stat-label">累计天数</span></div>' +
    '</div>' +
    '<div class="disc-cal-weekdays" aria-hidden="true">' +
      WEEKDAYS.map(function (w) { return '<span>' + w + '</span>'; }).join('') +
    '</div>' +
    '<div class="disc-cal-grid" role="grid" aria-label="近 28 天签到记录">' + spacers + cells + '</div>' +
    btnHtml +
    '<div class="disc-checkin-hint">' + (me ? '与首页右侧签到卡实时同步' : '登录后每日可签到 1 次') + '</div>';
}

async function renderRecommendedUsers(seq) {
  if (!els.recUsers) return;
  var res = await store.getRecommendedUsers(5);
  if (seq !== undefined && seq !== state.railSeq) return;
  var items = res && res.ok ? (res.items || []) : [];
  var body = items.length
    ? '<div class="disc-rec-user-list">' + items.map(function (u) {
        var metaText = u.reason || (u.followerCount ? u.followerCount + ' 位粉丝' : '校园活跃同学');
        return '<div class="disc-rec-user">' +
          '<a href="user.html?id=' + encodeURIComponent(u.id) + '" aria-label="查看 ' + esc(u.nickname) + ' 的主页">' + avatar(u, 'sm') + '</a>' +
          '<a class="disc-rec-user-info" href="user.html?id=' + encodeURIComponent(u.id) + '">' +
            '<span class="disc-rec-user-name">' + esc(u.nickname) + '</span>' +
            '<span class="disc-rec-user-meta">' + esc(metaText) + '</span>' +
          '</a>' +
          '<button type="button" class="cl-btn cl-btn--outline cl-btn--sm" data-follow-uid="' + esc(u.id) + '" aria-pressed="false">+ 关注</button>' +
        '</div>';
      }).join('') + '</div>'
    : '<div class="disc-rec-empty">已经关注了所有推荐的同学</div>';

  els.recUsers.innerHTML =
    '<div class="cl-card-title">' +
      '<span class="cl-card-title-main">' + icon('users') + '<span>可能感兴趣的同学</span></span>' +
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
  if (!requireLogin('登录后才能关注同学。')) return;
  var uid = btn.getAttribute('data-follow-uid');
  if (!uid) return;
  btn.dataset.busy = '1';
  btn.setAttribute('aria-disabled', 'true');
  try {
    var already = store.isFollowing(uid);
    var res = already ? await store.unfollow(uid) : await store.follow(uid);
    if (!res || !res.ok) {
      toast((res && res.error) || '操作失败', 'error');
      return;
    }
    toast(already ? '已取消关注' : '已关注该同学', already ? '' : 'success');
  } finally {
    delete btn.dataset.busy;
    btn.removeAttribute('aria-disabled');
  }
}

async function handleCheckinClick(btn) {
  if (btn.dataset.busy === '1') return;
  if (!store.currentUser()) {
    requireLogin('登录后即可每日签到打卡，累计连续签到天数。');
    return;
  }
  btn.dataset.busy = '1';
  btn.setAttribute('aria-disabled', 'true');
  try {
    var res = await store.checkin();
    if (!res || !res.ok) {
      toast((res && res.error) || '签到失败', 'error');
      return;
    }
    if (res.already) {
      await renderCheckin(state.railSeq);
      toast('今天已经签到过啦');
    } else {
      toast('签到成功！已连续签到 ' + res.streak + ' 天', 'success');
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
    toast('本地数据保存失败，请检查浏览器存储空间', 'error');
  });
}

function initStaticIcons() {
  var searchIconEl = $('disc-search-icon');
  if (searchIconEl) searchIconEl.innerHTML = icon('search');
  if (els.clearBtn) els.clearBtn.innerHTML = icon('close');
  var topicLabel = $('disc-topics-label');
  if (topicLabel) topicLabel.innerHTML = icon('sparkles') + '<span>热门话题</span>';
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
  init().catch(function (e) { console.error('[discover] 初始化失败', e); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
