/* ============================================================
   荔园圈 · 个人主页 / 他人主页（src/modules/social/page.js）
   负责人：邓文锐（D）｜ profile.html 与 user.html?id= 共用
   功能：
     - profile.html：登录守卫（mountShell）、资料卡（关注/粉丝数、访问量、最近活跃）、
       编辑资料弹窗（updateProfile）、修改密码（changePassword）、
       Tab：我的动态（scope:'self'）/ 我的收藏（scope:'favorites'，?tab=favorites）/
            我的相册（汇总自己动态配图）
     - user.html?id=：getUser(id) + getFollowStats(id) + listPosts({scope:'user'})；
       进入调用 visitUser(id) 累计访问量；关注 / 已关注 / 互相关注三态按钮
       （乐观更新计数、失败回滚、游客 requireLogin）；关注 / 粉丝列表弹窗；
       本人访问自己的链接跳 profile.html
     - 监听 store 的 change / auth 事件重新查询渲染（忽略 active / visit / visit-user /
       checkin / password 等不改内容的原因）
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell, restoreLikeBumps } from '../../components/shell.js';
import { esc, avatar, timeAgo, formatDateTime, validDate } from '../../components/format.js';
import { icon } from '../../components/icons.js';
import { toast, modal, confirmDialog, requireLogin } from '../../components/overlay.js';
import { currentNext } from '../../components/routing.js';
import { postCard, skeletonCards, emptyState, imageList } from '../../components/post-card.js';

var PAGE_SIZE = 6;
var MAX_ALBUM_IMAGES = 120;
var IGNORED_REASONS = ['active', 'visit', 'visit-user', 'checkin', 'password'];

/* ============================================================
   通用工具（两个页面共用）
   ============================================================ */
function $(id) {
  return document.getElementById(id);
}

function tagList(user) {
  if (!user || !Array.isArray(user.tags)) return [];
  return user.tags.filter(function (t) { return typeof t === 'string' && t.trim(); }).map(function (t) {
    return t.trim();
  });
}

function skeletonBlock() {
  return '<div class="prof-loading" role="status"><span class="cl-sr-only">正在加载</span>' + skeletonCards(2) + '</div>';
}

function albumSkeletonBlock() {
  var cells = '';
  for (var i = 0; i < 8; i++) cells += '<div class="cl-skeleton prof-album-skel" aria-hidden="true"></div>';
  return '<div class="prof-album-grid" role="status"><span class="cl-sr-only">正在加载相册</span>' + cells + '</div>';
}

function renderFatalError(error) {
  var main = document.getElementById('cl-main');
  if (!main) return;
  main.innerHTML = '<div class="cl-page-head"><div><h1 class="cl-page-title">页面加载失败</h1>' +
    '<p class="cl-page-sub">本地数据暂时无法读取</p></div></div>' +
    emptyState({
      title: '无法加载页面数据',
      desc: error && error.code === 'DB_CORRUPT'
        ? '浏览器里的本地数据可能已损坏，可在管理后台重置演示数据或清除站点数据后重试。'
        : '请刷新页面重试；若仍失败，可清除站点数据后重新进入。',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-prof-reload>刷新页面</button>'
    });
  var btn = main.querySelector('[data-prof-reload]');
  if (btn) btn.addEventListener('click', function () { location.reload(); });
}

function openImageViewer(src, alt) {
  var clean = String(src || '');
  if (!clean) return;
  modal({
    title: '查看图片',
    bodyHtml: '<img class="prof-lightbox-img" src="' + esc(clean) + '" alt="' + esc(alt || '图片预览') + '">'
  });
}

/* 把选中的图片居中裁剪为 1:1 的 256×256 JPEG 头像 */
function makeSquareAvatar(file) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onerror = function () { reject(new Error('读取图片失败，请重试')); };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () { reject(new Error('图片解析失败，请更换一张图片')); };
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var side = Math.min(w, h);
          if (!side) { reject(new Error('图片解析失败，请更换一张图片')); return; }
          var sx = Math.round((w - side) / 2);
          var sy = Math.round((h - side) / 2);
          var out = document.createElement('canvas');
          out.width = 256;
          out.height = 256;
          var ctx = out.getContext('2d');
          if (!ctx) { reject(new Error('头像处理失败，请重试')); return; }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, out.width, out.height);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, out.width, out.height);
          resolve(out.toDataURL('image/jpeg', 0.86));
        } catch {
          reject(new Error('头像处理失败，请重试'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function passwordRuleError(value) {
  var v = String(value || '');
  if (!v) return '请输入新密码';
  if (v.length < 6 || v.length > 32) return '密码长度需为 6–32 位';
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) return '密码需同时包含字母和数字';
  return '';
}

/* ---------------- 关注 / 粉丝列表弹窗（两个页面共用） ---------------- */
function followListSkeletonHtml() {
  var row = '<div class="prof-follow-skel" aria-hidden="true">' +
    '<div class="cl-skeleton" style="width:40px;height:40px;border-radius:50%"></div>' +
    '<div style="flex:1"><div class="cl-skeleton" style="width:42%;height:12px"></div>' +
    '<div class="cl-skeleton" style="width:68%;height:10px;margin-top:8px"></div></div></div>';
  return '<div class="prof-follow-loading" aria-hidden="true">' + row + row + row + '</div>';
}

/* 列表行徽标：stats 为 store.getFollowStats(user.id) 的结果（isFollowing / isMutual 相对当前登录用户）；
   ctx.kind === 'followers' 且 ctx.ownerId === 当前登录用户时，未回关的粉丝显示「关注了你」 */
function followBadgeHtml(user, viewerId, stats, ctx) {
  if (!viewerId || !user || !user.id) return '';
  var isFollowing = !!(stats && stats.ok && stats.isFollowing);
  var isMutual = !!(stats && stats.ok && stats.isMutual);
  if (isMutual) return '<span class="cl-chip cl-chip--primary prof-follow-badge">互相关注</span>';
  if (isFollowing) return '<span class="cl-chip prof-follow-badge">已关注</span>';
  var isOwnFollowers = !!(ctx && ctx.kind === 'followers' && ctx.ownerId === viewerId);
  if (isOwnFollowers) return '<span class="cl-chip prof-follow-badge">关注了你</span>';
  return '';
}

function followRowHtml(user, viewerId, stats, ctx) {
  var name = String(user.nickname || '同学');
  var bio = String(user.bio || '').trim();
  return '<a class="prof-follow-row" role="listitem" href="user.html?id=' + encodeURIComponent(user.id) + '">' +
    avatar(user, 'md') +
    '<span class="prof-follow-info"><span class="prof-follow-name">' + esc(name) + '</span>' +
    '<span class="prof-follow-bio">' + esc(bio || '还没有填写个性签名') + '</span></span>' +
    followBadgeHtml(user, viewerId, stats, ctx) +
    '</a>';
}

function openFollowListDialog(opts) {
  var handle = modal({
    title: opts.title,
    bodyHtml: '<div class="prof-follow-list" data-follow-holder role="status">' + followListSkeletonHtml() + '</div>'
  });
  var holder = handle.el.querySelector('[data-follow-holder]');
  function fail() {
    if (!holder || !handle.el.isConnected) return;
    holder.removeAttribute('role');
    holder.innerHTML = '<p class="prof-follow-empty" role="alert">加载失败，请稍后重试。</p>';
  }
  Promise.resolve().then(function () { return opts.fetch(); }).then(function (res) {
    if (!handle.el.isConnected || !holder) return;
    if (!res || !res.ok) { fail(); return; }
    var items = Array.isArray(res.items) ? res.items : [];
    if (!items.length) {
      holder.removeAttribute('role');
      holder.innerHTML = '<p class="prof-follow-empty">' + esc(opts.emptyText) + '</p>';
      return;
    }
    var viewer = store.currentUser();
    var viewerId = viewer ? viewer.id : '';
    var ctx = { kind: opts.kind || '', ownerId: opts.ownerId || '' };
    /* 关注徽标以当前登录会话为准：逐人查询 getFollowStats（isFollowing / isMutual） */
    var statsPromise = viewerId
      ? Promise.all(items.map(function (u) {
          return Promise.resolve(store.getFollowStats(u.id)).catch(function () { return null; });
        }))
      : Promise.resolve([]);
    return statsPromise.then(function (list) {
      if (!handle.el.isConnected || !holder) return;
      var byUser = Object.create(null);
      (list || []).forEach(function (st, i) { if (st && st.ok && items[i]) byUser[items[i].id] = st; });
      holder.setAttribute('role', 'list');
      holder.innerHTML = items.map(function (u) { return followRowHtml(u, viewerId, byUser[u.id] || null, ctx); }).join('');
    });
  }).catch(fail);
  return handle;
}

/* ---------------- 私信抽屉（F25 · 仅界面展示，不写数据层） ----------------
   会话列表与初始消息由当前用户的关注 / 粉丝关系 + 固定演示文案拼出；发送只在本地追加
   一条标注「演示预览 · 未发送」的气泡，不调用 store 写接口、不落库、不持久化。 */
var DM_HINT_DEFAULT = '演示版本，暂未接入真实发送，输入内容不会保存。';
var DM_DEMO_THREADS = [
  { preview: '周末一起去图书馆自习吗？', reply: '好呀，周六下午三点老地方见～' },
  { preview: '看到你发的那条动态啦，拍得真好看！', reply: '谢谢夸奖，下次拍照叫上你！' },
  { preview: '明天的小组讨论记得带上电脑～', reply: '收到，我把上次的文档也整理一下。' },
  { preview: '下课一起去食堂吗？', reply: '走呀，等我收拾完书包就下去。' },
  { preview: '上次你推荐的那家店我去打卡了。', reply: '怎么样？是不是很好吃哈哈。' },
  { preview: '今晚操场夜跑一起吗？', reply: '好呀，八点看台下面集合！' },
  { preview: '实验报告的数据你整理好了吗？', reply: '刚弄完，我一会儿发你参考一下。' },
  { preview: '图书馆三楼还有空位吗？', reply: '靠窗还有两个，我先帮你占一个。' }
];
var DM_DEMO_TIMES = ['刚刚', '12 分钟前', '昨天', '2 天前'];
var _dmOpen = null;

function dmSeed(id) {
  var s = String(id || '');
  var sum = 0;
  for (var i = 0; i < s.length; i++) sum = (sum + s.charCodeAt(i)) % 997;
  return sum;
}

function dmDemoOf(user) {
  return DM_DEMO_THREADS[dmSeed(user && user.id) % DM_DEMO_THREADS.length];
}

function dmSkeletonHtml() {
  var row = '<div class="prof-dm-conv-skel" aria-hidden="true">' +
    '<span class="cl-skeleton prof-dm-skel-avatar"></span>' +
    '<span class="prof-dm-skel-lines"><span class="cl-skeleton prof-dm-skel-line"></span>' +
    '<span class="cl-skeleton prof-dm-skel-line prof-dm-skel-line--short"></span></span></div>';
  return row + row + row;
}

function openDmDrawer(opts) {
  opts = opts || {};
  var me = store.currentUser();
  if (!me) return false;
  if (_dmOpen) _dmOpen.close(false);
  var triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  var layer = document.createElement('div');
  layer.className = 'prof-dm-layer';
  layer.innerHTML =
    '<div class="prof-dm-backdrop" data-dm-close></div>' +
    '<aside class="prof-dm-drawer" role="dialog" aria-modal="true" aria-labelledby="prof-dm-title" tabindex="-1">' +
      '<header class="prof-dm-head">' +
        '<div><h2 class="prof-dm-title" id="prof-dm-title">私信</h2>' +
        '<p class="prof-dm-sub">和同学聊两句（界面演示）</p></div>' +
        '<button type="button" class="cl-icon-btn" data-dm-close aria-label="关闭私信">' + icon('close') + '</button>' +
      '</header>' +
      '<p class="prof-dm-notice" role="note">' + icon('sparkles') +
        '<span>演示版本，暂未接入真实发送，不会写入数据。</span></p>' +
      '<div class="prof-dm-body">' +
        '<nav class="prof-dm-conv-list" data-dm-convs aria-label="会话列表" aria-busy="true">' + dmSkeletonHtml() + '</nav>' +
        '<section class="prof-dm-thread" data-dm-thread aria-label="消息预览"></section>' +
      '</div>' +
      '<form class="prof-dm-compose" data-dm-form novalidate>' +
        '<label class="cl-sr-only" for="prof-dm-input">输入私信内容</label>' +
        '<input class="cl-input prof-dm-input" id="prof-dm-input" data-dm-input type="text" maxlength="200" ' +
          'autocomplete="off" placeholder="输入消息（仅演示，不会发送）" disabled>' +
        '<button type="submit" class="cl-btn cl-btn--primary cl-btn--sm prof-dm-send" data-dm-send disabled>发送</button>' +
      '</form>' +
      '<p class="prof-dm-hint" id="prof-dm-hint" data-dm-hint role="note">' + esc(DM_HINT_DEFAULT) + '</p>' +
    '</aside>';
  (document.getElementById('cl-overlays') || document.body).appendChild(layer);

  var drawer = layer.querySelector('.prof-dm-drawer');
  var convsEl = layer.querySelector('[data-dm-convs]');
  var threadEl = layer.querySelector('[data-dm-thread]');
  var formEl = layer.querySelector('[data-dm-form]');
  var inputEl = layer.querySelector('[data-dm-input]');
  var sendEl = layer.querySelector('[data-dm-send]');
  var hintEl = layer.querySelector('[data-dm-hint]');
  var appEl = document.querySelector('.cl-app');
  var prevOverflow = document.body.style.overflow;
  var D = { closed: false, contacts: [], activeId: '', threads: Object.create(null) };
  var offAuth = null;

  document.body.style.overflow = 'hidden';
  if (appEl) appEl.inert = true;

  function setHint(text, isError) {
    hintEl.textContent = text;
    hintEl.classList.toggle('is-error', !!isError);
  }

  function activeUser() {
    for (var i = 0; i < D.contacts.length; i++) {
      if (D.contacts[i].id === D.activeId) return D.contacts[i];
    }
    return null;
  }

  function threadFor(user) {
    if (!D.threads[user.id]) {
      var demo = dmDemoOf(user);
      D.threads[user.id] = [
        { from: 'them', text: demo.preview },
        { from: 'me', text: demo.reply }
      ];
    }
    return D.threads[user.id];
  }

  function renderConvs() {
    if (!D.contacts.length) {
      convsEl.innerHTML = '<p class="prof-dm-conv-empty">还没有可以私信的同学，先去关注或发布动态认识新朋友吧。</p>';
      return;
    }
    convsEl.innerHTML = D.contacts.map(function (u) {
      var name = String(u.nickname || '同学');
      var active = u.id === D.activeId;
      return '<button type="button" class="prof-dm-conv' + (active ? ' is-active' : '') + '" data-dm-peer="' + esc(u.id) + '"' +
          (active ? ' aria-current="true"' : '') + '>' +
        avatar(u, 'sm') +
        '<span class="prof-dm-conv-text">' +
          '<span class="prof-dm-conv-name">' + esc(name) + '</span>' +
          '<span class="prof-dm-conv-preview">' + esc(dmDemoOf(u).preview) + '</span>' +
        '</span>' +
        '<span class="prof-dm-conv-time">' + esc(DM_DEMO_TIMES[dmSeed(u.id) % DM_DEMO_TIMES.length]) + '</span>' +
      '</button>';
    }).join('');
  }

  function renderThread() {
    var u = activeUser();
    if (!u) {
      threadEl.innerHTML = '<div class="prof-dm-placeholder">' + icon('comment') +
        '<p>选择一位同学，查看演示会话</p></div>';
      inputEl.disabled = true;
      sendEl.disabled = true;
      return;
    }
    var name = String(u.nickname || '同学');
    var msgs = threadFor(u);
    threadEl.innerHTML =
      '<div class="prof-dm-thread-head">' + avatar(u, 'sm') +
        '<span class="prof-dm-thread-name">' + esc(name) + '</span>' +
        '<a class="prof-dm-visit" href="user.html?id=' + encodeURIComponent(u.id) + '">查看主页</a>' +
      '</div>' +
      '<div class="prof-dm-messages" data-dm-messages role="log" aria-live="polite" aria-label="与 ' + esc(name) + ' 的演示会话">' +
        msgs.map(function (m) {
          var mine = m.from === 'me';
          return '<div class="prof-dm-msg ' + (mine ? 'is-me' : 'is-them') + (m.demo ? ' is-demo' : '') + '">' +
            '<div class="prof-dm-bubble">' + esc(m.text) + '</div>' +
            (m.demo ? '<span class="prof-dm-demo-tag">演示预览 · 未发送</span>' : '') +
          '</div>';
        }).join('') +
      '</div>';
    inputEl.disabled = false;
    sendEl.disabled = false;
    var box = threadEl.querySelector('[data-dm-messages]');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function selectPeer(id, initial) {
    var exists = D.contacts.some(function (u) { return u.id === id; });
    if (!exists) return;
    D.activeId = id;
    renderConvs();
    renderThread();
    setHint(DM_HINT_DEFAULT, false);
    if (initial) {
      try { inputEl.focus(); } catch { /* ignore */ }
      return;
    }
    var btns = convsEl.querySelectorAll('[data-dm-peer]');
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].getAttribute('data-dm-peer') === id) {
        try { btns[i].focus(); } catch { /* ignore */ }
        break;
      }
    }
  }

  function loadContacts() {
    var list = [];
    var seen = Object.create(null);
    function push(u) {
      if (!u || !u.id || u.id === me.id || seen[u.id]) return;
      seen[u.id] = true;
      list.push(u);
    }
    if (opts.initialPeerId) {
      try { push(store.getUser(String(opts.initialPeerId))); } catch { /* ignore */ }
    }
    return Promise.resolve()
      .then(function () { return store.getFollowing(me.id); })
      .catch(function () { return null; })
      .then(function (res) {
        if (res && res.ok) (res.items || []).forEach(push);
        return Promise.resolve().then(function () { return store.getFollowers(me.id); }).catch(function () { return null; });
      })
      .then(function (res) {
        if (res && res.ok) (res.items || []).forEach(push);
        return list;
      });
  }

  function onKeydown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    var focusable = Array.prototype.filter.call(
      drawer.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'),
      function (el) { return !el.hidden && el.getClientRects().length > 0; }
    );
    if (!focusable.length) {
      e.preventDefault();
      drawer.focus();
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    var active = document.activeElement;
    if (e.shiftKey && (active === first || !drawer.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !drawer.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  function close(restoreFocus) {
    if (D.closed) return;
    D.closed = true;
    document.removeEventListener('keydown', onKeydown, true);
    if (offAuth) { offAuth(); offAuth = null; }
    if (layer.parentNode) layer.parentNode.removeChild(layer);
    if (appEl) appEl.inert = false;
    document.body.style.overflow = prevOverflow;
    if (_dmOpen === handle) _dmOpen = null;
    if (restoreFocus === false) return;
    var target = triggerEl && triggerEl.isConnected ? triggerEl : document.querySelector('[data-prof-act="open-dm"]');
    if (target && typeof target.focus === 'function') {
      try { target.focus(); } catch { /* ignore */ }
    }
  }

  var handle = { el: layer, close: close };
  _dmOpen = handle;

  layer.addEventListener('click', function (e) {
    var closer = e.target instanceof Element ? e.target.closest('[data-dm-close]') : null;
    if (closer) close();
  });
  convsEl.addEventListener('click', function (e) {
    var btn = e.target instanceof Element ? e.target.closest('[data-dm-peer]') : null;
    if (!btn || !convsEl.contains(btn)) return;
    var id = btn.getAttribute('data-dm-peer');
    if (id && id !== D.activeId) selectPeer(id, false);
  });
  formEl.addEventListener('submit', function (e) {
    e.preventDefault();
    var u = activeUser();
    if (!u) return;
    var text = String(inputEl.value || '').trim();
    if (!text) {
      setHint('请输入消息内容后再演示发送。', true);
      try { inputEl.focus(); } catch { /* ignore */ }
      return;
    }
    threadFor(u).push({ from: 'me', text: text, demo: true });
    inputEl.value = '';
    setHint(DM_HINT_DEFAULT, false);
    renderThread();
    try { inputEl.focus(); } catch { /* ignore */ }
    toast('演示版本，暂未接入真实发送');
  });
  inputEl.addEventListener('input', function () {
    if (hintEl.classList.contains('is-error')) setHint(DM_HINT_DEFAULT, false);
  });
  document.addEventListener('keydown', onKeydown, true);
  offAuth = store.on('auth', function () { close(false); });

  renderThread();
  loadContacts().then(function (list) {
    if (D.closed) return;
    D.contacts = list;
    convsEl.setAttribute('aria-busy', 'false');
    if (!list.length) {
      renderConvs();
      renderThread();
      try { drawer.focus(); } catch { /* ignore */ }
      return;
    }
    var initial = '';
    if (opts.initialPeerId) {
      var want = String(opts.initialPeerId);
      if (list.some(function (u) { return u.id === want; })) initial = want;
    }
    if (!initial) initial = list[0].id;
    selectPeer(initial, true);
  }).catch(function () {
    if (D.closed) return;
    convsEl.setAttribute('aria-busy', 'false');
    convsEl.innerHTML = '<p class="prof-dm-conv-empty" role="alert">会话加载失败，请稍后重试。</p>';
    renderThread();
    try { drawer.focus(); } catch { /* ignore */ }
  });

  return handle;
}

/* 资料 / 用户资料卡共用：重绘前记住焦点所在的 data-prof-act 按钮，重绘后还回焦点 */
function makeCardPainter(card, state) {
  return function paintCard(html) {
    if (!html || html === state.lastCardHtml) return;
    var active = document.activeElement;
    var focusAct = active && card.contains(active) ? active.getAttribute('data-prof-act') : null;
    card.innerHTML = html;
    card.setAttribute('aria-busy', 'false');
    state.lastCardHtml = html;
    if (focusAct) {
      var next = card.querySelector('[data-prof-act="' + focusAct + '"]');
      if (next && typeof next.focus === 'function') next.focus();
    }
  };
}

/* ============================================================
   我的主页 profile.html
   ============================================================ */
async function initProfilePage() {
  var els = {
    card: $('prof-card'),
    panel: $('prof-panel'),
    list: $('prof-list'),
    more: $('prof-more'),
    tabs: $('prof-tabs'),
    hint: $('prof-tab-hint')
  };
  if (!els.card || !els.list || !els.tabs || !els.panel) return;

  var TAB_HINTS = {
    posts: '你发布的公开、仅好友与仅自己可见动态都会出现在这里',
    favorites: '收藏的动态会随可见范围同步展示',
    album: '相册汇总了你所有动态中的配图'
  };
  var IGNORED = IGNORED_REASONS;

  var state = {
    tab: 'posts',
    stats: { following: 0, followers: 0 },
    lastCardHtml: '',
    list: { seq: 0, page: 1, hasMore: false, loading: false },
    refreshTimer: 0,
    refreshing: false,
    refreshAgain: false
  };
  var paintCard = makeCardPainter(els.card, state);

  function normalizeTab(tab) {
    return tab === 'favorites' || tab === 'album' ? tab : 'posts';
  }

  function initialTab() {
    var raw = '';
    try { raw = new URLSearchParams(location.search).get('tab') || ''; } catch { raw = ''; }
    return normalizeTab(raw);
  }

  function syncTabUi() {
    var tabBtns = els.tabs.querySelectorAll('[data-prof-tab]');
    for (var i = 0; i < tabBtns.length; i++) {
      var tab = tabBtns[i].getAttribute('data-prof-tab');
      var active = tab === state.tab;
      tabBtns[i].classList.toggle('is-active', active);
      tabBtns[i].setAttribute('aria-selected', active ? 'true' : 'false');
      tabBtns[i].setAttribute('tabindex', active ? '0' : '-1');
      if (active) els.panel.setAttribute('aria-labelledby', tabBtns[i].id);
    }
    els.hint.textContent = TAB_HINTS[state.tab] || '';
  }

  function syncUrl() {
    try {
      var url = new URL(location.href);
      if (state.tab === 'posts') url.searchParams.delete('tab');
      else url.searchParams.set('tab', state.tab);
      if (url.href !== location.href) history.replaceState(null, '', url.href);
    } catch { /* ignore */ }
  }

  /* 侧栏「我的主页 / 我的收藏」高亮随当前 Tab 同步（底栏「我的」始终保持高亮） */
  function syncSidebarNav() {
    var sidebar = $('cl-sidebar');
    if (!sidebar) return;
    var favActive = state.tab === 'favorites';
    var mine = sidebar.querySelector('.cl-nav-item[title="我的主页"]');
    var fav = sidebar.querySelector('.cl-nav-item[title="我的收藏"]');
    if (mine) {
      mine.classList.toggle('is-active', !favActive);
      if (favActive) mine.removeAttribute('aria-current');
      else mine.setAttribute('aria-current', 'page');
    }
    if (fav) {
      fav.classList.toggle('is-active', favActive);
      if (favActive) fav.setAttribute('aria-current', 'page');
      else fav.removeAttribute('aria-current');
    }
  }

  function profileCardHtml(me, stats) {
    var nickname = String(me.nickname || '同学');
    var bio = String(me.bio || '').trim();
    var tags = tagList(me);
    var roleText = me.role === 'admin' ? '管理员' : '学生';
    var roleClass = me.role === 'admin' ? 'cl-chip--gold' : 'cl-chip--primary';
    var visitRaw = Number(me.visitCount);
    var visitCount = Number.isFinite(visitRaw) && visitRaw > 0 ? visitRaw : 0;
    var lastActive = validDate(me.lastActiveAt);
    var tagsHtml = tags.length
      ? tags.map(function (t) { return '<span class="cl-chip cl-chip--primary">' + esc(t) + '</span>'; }).join('')
      : '<span class="prof-tag-empty">还没有添加兴趣标签</span>';
    return '' +
      '<div class="prof-cover" aria-hidden="true"></div>' +
      '<div class="prof-card-body">' +
        '<div class="prof-avatar-wrap">' + avatar(me, 'xl') + '</div>' +
        '<div class="prof-info">' +
          '<div class="prof-headline">' +
            '<h2 class="prof-name">' + esc(nickname) + '</h2>' +
            '<span class="cl-chip ' + roleClass + '">' + roleText + '</span>' +
            (me.studentId ? '<span class="prof-student">学号 ' + esc(me.studentId) + '</span>' : '') +
          '</div>' +
          '<p class="prof-bio' + (bio ? '' : ' prof-bio--empty') + '">' + esc(bio || '还没有填写个性签名，点击「编辑资料」介绍一下自己吧。') + '</p>' +
          '<div class="prof-tags">' + tagsHtml + '</div>' +
          '<div class="prof-stats">' +
            '<button type="button" class="prof-stat" data-prof-act="open-following" aria-label="查看我的关注列表"><b data-prof-following>' + stats.following + '</b><span>关注</span></button>' +
            '<button type="button" class="prof-stat" data-prof-act="open-followers" aria-label="查看我的粉丝列表"><b data-prof-followers>' + stats.followers + '</b><span>粉丝</span></button>' +
            '<span class="prof-stat prof-stat--static"><b data-prof-visits>' + visitCount + '</b><span>访问量</span></span>' +
            '<span class="prof-stat prof-stat--static" title="' + esc(lastActive ? formatDateTime(me.lastActiveAt) : '暂无活跃记录') + '"><b>' + (lastActive ? esc(timeAgo(me.lastActiveAt)) : '—') + '</b><span>最近活跃</span></span>' +
          '</div>' +
        '</div>' +
        '<div class="prof-actions">' +
          '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-prof-act="edit-profile">' + icon('edit') + '<span>编辑资料</span></button>' +
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-prof-act="open-dm" aria-haspopup="dialog">' + icon('comment') + '<span>私信</span></button>' +
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-prof-act="change-password">' + icon('lock') + '<span>修改密码</span></button>' +
        '</div>' +
      '</div>';
  }

  async function refreshCard() {
    var me = store.currentUser();
    if (!me) return;
    var stats = null;
    try { stats = await store.getFollowStats(me.id); } catch { stats = null; }
    var cur = store.currentUser() || me;
    if (stats && stats.ok) {
      state.stats.following = Number(stats.following) || 0;
      state.stats.followers = Number(stats.followers) || 0;
    }
    paintCard(profileCardHtml(cur, state.stats));
  }

  function emptyConfig(tab) {
    if (tab === 'favorites') {
      return {
        title: '还没有收藏动态',
        desc: '遇到喜欢的动态，点一下卡片上的收藏按钮，就会出现在这里。',
        actionHtml: '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">去首页逛逛</a>'
      };
    }
    if (tab === 'album') {
      return {
        title: '相册还是空的',
        desc: '发布带图片的动态后，图片会自动汇聚到这里。',
        actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">发布图文动态</a>'
      };
    }
    return {
      title: '还没有发布动态',
      desc: '记录校园里的第一条动态，让同学认识你吧。',
      actionHtml: '<a class="cl-btn cl-btn--primary cl-btn--sm" href="publish.html">发布动态</a>'
    };
  }

  function renderEmptyPanel(tab) {
    els.list.innerHTML = emptyState(emptyConfig(tab));
    els.more.innerHTML = '';
  }

  function renderPanelError() {
    els.list.innerHTML = emptyState({
      title: '内容加载失败',
      desc: '暂时无法读取内容，请稍后重试。',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-prof-act="retry-panel">重试</button>'
    });
    els.more.innerHTML = '';
  }

  function renderMore() {
    if (state.tab === 'album' || state.list.loading || !state.list.hasMore) {
      els.more.innerHTML = '';
      return;
    }
    els.more.innerHTML = '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-prof-more>加载更多</button>';
  }

  function albumGridHtml(items) {
    return '<div class="prof-album-grid">' + items.map(function (img) {
      return '<button type="button" class="prof-album-item" data-prof-act="preview-image" data-src="' + esc(img.src) + '" aria-label="放大查看相册图片">' +
        '<img src="' + esc(img.src) + '" alt="' + esc(img.alt) + '" loading="lazy"></button>';
    }).join('') + '</div>';
  }

  async function loadAlbum(seq) {
    var images = [];
    var seen = Object.create(null);
    var page = 1;
    try {
      while (page <= 10 && images.length < MAX_ALBUM_IMAGES) {
        var res = await store.listPosts({ scope: 'self', page: page, size: 50 });
        if (seq !== state.list.seq) return { ok: false, stale: true };
        if (!res || !res.ok) return { ok: false };
        var items = res.items || [];
        items.forEach(function (post) {
          imageList(post).forEach(function (src) {
            if (images.length >= MAX_ALBUM_IMAGES || seen[src]) return;
            seen[src] = true;
            images.push({ src: src, alt: '我的相册图片' });
          });
        });
        if (!res.hasMore || !items.length) break;
        page++;
      }
      return { ok: true, items: images };
    } catch {
      return { ok: false };
    }
  }

  async function loadFirst(showSkeleton) {
    var seq = ++state.list.seq;
    var tab = state.tab;
    state.list.loading = true;
    state.list.page = 1;
    state.list.hasMore = false;
    els.more.innerHTML = '';
    if (showSkeleton) els.list.innerHTML = tab === 'album' ? albumSkeletonBlock() : skeletonBlock();

    if (tab === 'album') {
      var album = await loadAlbum(seq);
      if (seq !== state.list.seq) return;
      state.list.loading = false;
      if (!album.ok) { renderPanelError(); return; }
      if (!album.items.length) { renderEmptyPanel('album'); return; }
      els.list.innerHTML = albumGridHtml(album.items);
      return;
    }

    var scope = tab === 'favorites' ? 'favorites' : 'self';
    var res = null;
    try { res = await store.listPosts({ scope: scope, page: 1, size: PAGE_SIZE }); } catch { res = null; }
    if (seq !== state.list.seq) return;
    state.list.loading = false;
    if (!res || !res.ok) { renderPanelError(); return; }
    state.list.hasMore = !!res.hasMore;
    var items = res.items || [];
    if (!items.length) { renderEmptyPanel(tab); return; }
    els.list.innerHTML = items.map(function (post) { return postCard(post); }).join('');
    restoreLikeBumps(els.list);
    renderMore();
  }

  async function loadMore() {
    if (state.list.loading || !state.list.hasMore || state.tab === 'album') return;
    var seq = state.list.seq;
    var tab = state.tab;
    var oldBtn = els.more.querySelector('[data-prof-more]');
    var hadFocus = !!oldBtn && document.activeElement === oldBtn;
    var nextPage = state.list.page + 1;
    state.list.loading = true;
    if (oldBtn) {
      oldBtn.dataset.busy = '1';
      oldBtn.setAttribute('aria-disabled', 'true');
      oldBtn.textContent = '加载中…';
    }
    var scope = tab === 'favorites' ? 'favorites' : 'self';
    var res = null;
    try { res = await store.listPosts({ scope: scope, page: nextPage, size: PAGE_SIZE }); } catch { res = null; }
    if (seq !== state.list.seq) return;
    if (!res || !res.ok) {
      state.list.loading = false;
      renderMore();
      if (hadFocus) {
        var retryBtn = els.more.querySelector('[data-prof-more]');
        if (retryBtn) retryBtn.focus();
      }
      toast((res && res.error) || '加载更多失败，请稍后重试', 'error');
      return;
    }
    state.list.loading = false;
    state.list.page = nextPage;
    state.list.hasMore = !!res.hasMore;
    var html = (res.items || []).map(function (post) { return postCard(post); }).join('');
    if (html) {
      els.list.insertAdjacentHTML('beforeend', html);
      restoreLikeBumps(els.list);
    }
    renderMore();
    if (hadFocus) {
      var nextBtn = els.more.querySelector('[data-prof-more]');
      if (nextBtn) nextBtn.focus();
    }
  }

  function setTab(tab) {
    var next = normalizeTab(tab);
    if (next === state.tab) return;
    state.tab = next;
    syncTabUi();
    syncUrl();
    syncSidebarNav();
    loadFirst(true);
  }

  function onStoreChange(evt) {
    var reason = evt && evt.reason;
    if (IGNORED.indexOf(reason) > -1) return;
    scheduleRefresh();
  }

  function onStoreAuth() {
    scheduleRefresh();
  }

  function scheduleRefresh() {
    if (state.refreshTimer) return;
    state.refreshTimer = setTimeout(function () {
      state.refreshTimer = 0;
      runRefresh();
    }, 80);
  }

  async function runRefresh() {
    if (state.refreshing) { state.refreshAgain = true; return; }
    state.refreshing = true;
    try {
      if (store.currentUser()) {
        await refreshCard();
        if (store.currentUser()) await loadFirst(false);
      }
    } finally {
      state.refreshing = false;
      if (state.refreshAgain) {
        state.refreshAgain = false;
        scheduleRefresh();
      }
    }
  }

  function setFieldError(fieldEl, errEl, msg) {
    if (errEl) {
      errEl.textContent = msg || '';
      errEl.hidden = !msg;
    }
    if (fieldEl) fieldEl.classList.toggle('is-invalid', !!msg);
  }

  /* ---------------- 编辑资料弹窗 ---------------- */
  function openEditProfile() {
    var me = store.currentUser();
    if (!me) return;
    var draft = {
      avatar: String(me.avatar || ''),
      tags: tagList(me).slice(0, 5)
    };
    var nickStart = String(me.nickname || '');
    var bioStart = String(me.bio || '');
    var bodyHtml = '' +
      '<form class="prof-form" data-edit-form novalidate>' +
        '<div class="prof-edit-avatar-row">' +
          '<span class="prof-edit-avatar-preview" data-edit-avatar aria-hidden="true">' + avatar({ nickname: nickStart, avatar: draft.avatar }, 'xl') + '</span>' +
          '<div class="prof-edit-avatar-side">' +
            '<div class="prof-edit-avatar-actions">' +
              '<label class="cl-btn cl-btn--ghost cl-btn--sm" for="prof-edit-avatar-file">' + icon('image') + '<span>选择图片</span></label>' +
              '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-edit-avatar-remove' + (draft.avatar ? '' : ' hidden') + '>移除头像</button>' +
            '</div>' +
            '<input class="cl-sr-only" id="prof-edit-avatar-file" type="file" accept="image/png,image/jpeg,image/webp">' +
            '<p class="prof-edit-hint">支持 JPG / PNG / WebP，自动居中裁剪为 1:1 方形（256×256）</p>' +
          '</div>' +
        '</div>' +
        '<p class="cl-field-error" data-edit-avatar-error hidden></p>' +
        '<div class="cl-field" data-field="nickname">' +
          '<div class="prof-edit-label-row"><label class="cl-label" for="prof-edit-nickname">昵称</label><span class="prof-edit-counter" data-edit-nick-count>' + Array.from(nickStart).length + '/16</span></div>' +
          '<input class="cl-input" id="prof-edit-nickname" name="nickname" type="text" maxlength="16" autocomplete="nickname" value="' + esc(nickStart) + '" aria-describedby="prof-edit-nick-error">' +
          '<p class="cl-field-error" id="prof-edit-nick-error" data-edit-nick-error hidden></p>' +
        '</div>' +
        '<div class="cl-field" data-field="bio">' +
          '<div class="prof-edit-label-row"><label class="cl-label" for="prof-edit-bio">个性签名</label><span class="prof-edit-counter" data-edit-bio-count>' + bioStart.length + '/120</span></div>' +
          '<textarea class="cl-textarea prof-edit-bio" id="prof-edit-bio" name="bio" rows="3" maxlength="120" placeholder="介绍一下你自己，比如学院、社团、爱好…">' + esc(bioStart) + '</textarea>' +
          '<p class="cl-field-error" id="prof-edit-bio-error" data-edit-bio-error hidden></p>' +
        '</div>' +
        '<div class="cl-field" data-field="tags">' +
          '<div class="prof-edit-label-row"><span class="cl-label">兴趣标签</span><span class="prof-edit-counter" data-edit-tag-count>' + draft.tags.length + '/5</span></div>' +
          '<div class="prof-edit-tags" data-edit-tags role="list" aria-label="已选兴趣标签"></div>' +
          '<div class="prof-edit-tag-row">' +
            '<input class="cl-input" id="prof-edit-tag-input" type="text" maxlength="24" placeholder="输入标签，回车或点添加" aria-label="新兴趣标签">' +
            '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-edit-tag-add>添加</button>' +
          '</div>' +
          '<p class="cl-field-error" id="prof-edit-tags-error" data-edit-tags-error hidden></p>' +
          '<p class="prof-edit-hint">最多 5 个，每个不超过 12 个字符；可用空格、逗号或 # 分隔一次添加多个</p>' +
        '</div>' +
      '</form>';

    modal({
      title: '编辑资料',
      bodyHtml: bodyHtml,
      actionsHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-edit-cancel>取消</button>' +
        '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-edit-save>保存修改</button>',
      onMount: function (wrap, close) {
        bindEditDialog(wrap, close, me, draft);
      }
    });
  }

  function bindEditDialog(el, close, me, draft) {
    var form = el.querySelector('[data-edit-form]');
    var nickInput = el.querySelector('#prof-edit-nickname');
    var bioInput = el.querySelector('#prof-edit-bio');
    var tagInput = el.querySelector('#prof-edit-tag-input');
    var tagsEl = el.querySelector('[data-edit-tags]');
    var previewEl = el.querySelector('[data-edit-avatar]');
    var removeBtn = el.querySelector('[data-edit-avatar-remove]');
    var fileInput = el.querySelector('#prof-edit-avatar-file');
    var saveBtn = el.querySelector('[data-edit-save]');
    var cancelBtn = el.querySelector('[data-edit-cancel]');
    var addTagBtn = el.querySelector('[data-edit-tag-add]');
    var nickCount = el.querySelector('[data-edit-nick-count]');
    var bioCount = el.querySelector('[data-edit-bio-count]');
    var tagCount = el.querySelector('[data-edit-tag-count]');
    var nickErr = el.querySelector('[data-edit-nick-error]');
    var bioErr = el.querySelector('[data-edit-bio-error]');
    var tagErr = el.querySelector('[data-edit-tags-error]');
    var avatarErr = el.querySelector('[data-edit-avatar-error]');
    var nickField = el.querySelector('.cl-field[data-field="nickname"]');
    var bioField = el.querySelector('.cl-field[data-field="bio"]');
    var tagField = el.querySelector('.cl-field[data-field="tags"]');

    function setAvatarError(msg) {
      if (!avatarErr) return;
      avatarErr.textContent = msg || '';
      avatarErr.hidden = !msg;
    }

    function clearErrors() {
      setFieldError(nickField, nickErr, '');
      setFieldError(bioField, bioErr, '');
      setFieldError(tagField, tagErr, '');
      setAvatarError('');
    }

    function paintPreview() {
      if (!previewEl) return;
      var nickname = String(nickInput.value || '').trim() || String(me.nickname || '同学');
      previewEl.innerHTML = avatar({ nickname: nickname, avatar: draft.avatar }, 'xl');
      if (removeBtn) removeBtn.hidden = !draft.avatar;
    }

    function paintTags() {
      if (tagsEl) {
        tagsEl.innerHTML = draft.tags.length
          ? draft.tags.map(function (t, i) {
              return '<span class="cl-chip prof-tag" role="listitem">' + esc(t) +
                '<button type="button" class="prof-tag-x" data-edit-tag-remove="' + i + '" aria-label="移除标签 ' + esc(t) + '" title="移除标签">×</button></span>';
            }).join('')
          : '<span class="prof-edit-tag-empty">还没有添加标签</span>';
      }
      if (tagCount) tagCount.textContent = draft.tags.length + '/5';
    }

    function addTags() {
      var raw = String(tagInput.value || '');
      if (!raw.trim()) {
        setFieldError(tagField, tagErr, '请输入标签内容');
        tagInput.focus();
        return;
      }
      var parts = raw.split(/[\s,，、;；#＃]+/).map(function (p) { return p.trim(); }).filter(Boolean);
      if (!parts.length) {
        setFieldError(tagField, tagErr, '请输入标签内容');
        tagInput.focus();
        return;
      }
      var error = '';
      parts.forEach(function (part) {
        if (Array.from(part).length > 12) {
          if (!error) error = '单个标签不超过 12 个字符';
          return;
        }
        var key = part.toLowerCase();
        if (draft.tags.some(function (t) { return String(t).toLowerCase() === key; })) {
          if (!error) error = '该标签已添加：' + part;
          return;
        }
        if (draft.tags.length >= 5) {
          if (!error) error = '最多选择 5 个兴趣标签';
          return;
        }
        draft.tags.push(part);
      });
      paintTags();
      if (error) {
        setFieldError(tagField, tagErr, error);
        tagInput.focus();
      } else {
        setFieldError(tagField, tagErr, '');
        tagInput.value = '';
      }
    }

    if (tagsEl) {
      tagsEl.addEventListener('click', function (e) {
        var btn = e.target instanceof Element ? e.target.closest('[data-edit-tag-remove]') : null;
        if (!btn || !tagsEl.contains(btn)) return;
        var idx = Number(btn.getAttribute('data-edit-tag-remove'));
        if (!Number.isInteger(idx) || idx < 0 || idx >= draft.tags.length) return;
        draft.tags.splice(idx, 1);
        setFieldError(tagField, tagErr, '');
        paintTags();
      });
    }
    if (addTagBtn) addTagBtn.addEventListener('click', addTags);
    if (tagInput) {
      tagInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); addTags(); }
      });
      tagInput.addEventListener('input', function () { setFieldError(tagField, tagErr, ''); });
    }

    if (nickInput) {
      nickInput.addEventListener('input', function () {
        setFieldError(nickField, nickErr, '');
        if (nickCount) nickCount.textContent = Array.from(String(nickInput.value || '').trim()).length + '/16';
        if (!draft.avatar) paintPreview();
      });
    }
    if (bioInput) {
      bioInput.addEventListener('input', function () {
        setFieldError(bioField, bioErr, '');
        if (bioCount) bioCount.textContent = String(bioInput.value || '').length + '/120';
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', async function () {
        var file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file) return;
        if (!/^image\//.test(file.type || '')) { setAvatarError('请选择图片文件'); return; }
        if (file.size > 8 * 1024 * 1024) { setAvatarError('图片过大，请选择 8MB 以内的图片'); return; }
        setAvatarError('');
        try {
          draft.avatar = await makeSquareAvatar(file);
          paintPreview();
          toast('头像已更新，点击「保存修改」后生效', 'success');
        } catch (err) {
          setAvatarError((err && err.message) || '头像处理失败，请重试');
        }
      });
    }
    if (removeBtn) {
      removeBtn.addEventListener('click', function () {
        draft.avatar = '';
        setAvatarError('');
        paintPreview();
      });
    }

    async function onSave() {
      if (!saveBtn || saveBtn.dataset.busy === '1') return;
      clearErrors();
      var nickname = String(nickInput.value || '').trim();
      var nickLen = Array.from(nickname).length;
      if (!nickname) { setFieldError(nickField, nickErr, '请输入昵称'); nickInput.focus(); return; }
      if (nickLen < 2 || nickLen > 16) { setFieldError(nickField, nickErr, '昵称长度需为 2–16 个字符'); nickInput.focus(); return; }
      var bio = String(bioInput.value || '').trim();
      if (bio.length > 120) { setFieldError(bioField, bioErr, '个性签名最多 120 字'); bioInput.focus(); return; }
      for (var i = 0; i < draft.tags.length; i++) {
        if (Array.from(draft.tags[i]).length > 12) { setFieldError(tagField, tagErr, '单个标签不超过 12 个字符'); tagInput.focus(); return; }
      }
      saveBtn.dataset.busy = '1';
      saveBtn.setAttribute('aria-disabled', 'true');
      saveBtn.textContent = '保存中…';
      var res = null;
      try {
        res = await store.updateProfile({ nickname: nickname, avatar: draft.avatar, bio: bio, tags: draft.tags.slice() });
      } catch { res = null; }
      var stillOpen = el.isConnected;
      if (stillOpen) {
        delete saveBtn.dataset.busy;
        saveBtn.removeAttribute('aria-disabled');
        saveBtn.textContent = '保存修改';
      }
      if (res && res.ok) {
        if (stillOpen) close();
        toast('资料已保存', 'success');
        scheduleRefresh();
        return;
      }
      if (!stillOpen) return;
      var msg = (res && res.error) || '保存失败，请稍后重试';
      if (msg.indexOf('昵称') > -1) { setFieldError(nickField, nickErr, msg); nickInput.focus(); }
      else if (msg.indexOf('头像') > -1) setAvatarError(msg);
      else if (msg.indexOf('签名') > -1) { setFieldError(bioField, bioErr, msg); bioInput.focus(); }
      else if (msg.indexOf('标签') > -1) { setFieldError(tagField, tagErr, msg); tagInput.focus(); }
      toast(msg, 'error');
    }

    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); onSave(); });
    if (saveBtn) saveBtn.addEventListener('click', onSave);
    if (cancelBtn) cancelBtn.addEventListener('click', function () { close(); });

    paintTags();
    paintPreview();
    if (nickCount) nickCount.textContent = Array.from(nickInput.value || '').length + '/16';
    if (bioCount) bioCount.textContent = String(bioInput.value || '').length + '/120';
    if (nickInput) nickInput.focus();
  }

  /* ---------------- 修改密码弹窗 ---------------- */
  function openChangePassword() {
    if (!store.currentUser()) return;
    var bodyHtml = '' +
      '<form class="prof-form" data-pw-form novalidate>' +
        '<div class="cl-field" data-field="oldPassword">' +
          '<label class="cl-label" for="prof-pw-old">当前密码</label>' +
          '<input class="cl-input" id="prof-pw-old" type="password" autocomplete="current-password" maxlength="32" placeholder="请输入当前密码" aria-describedby="prof-pw-old-error">' +
          '<p class="cl-field-error" id="prof-pw-old-error" data-pw-error="oldPassword" hidden></p>' +
        '</div>' +
        '<div class="cl-field" data-field="newPassword">' +
          '<label class="cl-label" for="prof-pw-new">新密码</label>' +
          '<input class="cl-input" id="prof-pw-new" type="password" autocomplete="new-password" maxlength="32" placeholder="6–32 位，需同时包含字母和数字" aria-describedby="prof-pw-new-error">' +
          '<p class="cl-field-error" id="prof-pw-new-error" data-pw-error="newPassword" hidden></p>' +
        '</div>' +
        '<div class="cl-field" data-field="confirmPassword">' +
          '<label class="cl-label" for="prof-pw-confirm">确认新密码</label>' +
          '<input class="cl-input" id="prof-pw-confirm" type="password" autocomplete="new-password" maxlength="32" placeholder="请再次输入新密码" aria-describedby="prof-pw-confirm-error">' +
          '<p class="cl-field-error" id="prof-pw-confirm-error" data-pw-error="confirmPassword" hidden></p>' +
        '</div>' +
        '<label class="prof-check"><input type="checkbox" data-pw-show><span>显示密码</span></label>' +
        '<p class="prof-edit-hint">修改成功后，其他浏览器标签页的旧登录会话将失效，当前页面会保持登录。</p>' +
      '</form>';

    modal({
      title: '修改密码',
      bodyHtml: bodyHtml,
      actionsHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-pw-cancel>取消</button>' +
        '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-pw-save>确认修改</button>',
      onMount: function (wrap, close) {
        bindPasswordDialog(wrap, close);
      }
    });
  }

  function bindPasswordDialog(el, close) {
    var form = el.querySelector('[data-pw-form]');
    var oldInput = el.querySelector('#prof-pw-old');
    var newInput = el.querySelector('#prof-pw-new');
    var confirmInput = el.querySelector('#prof-pw-confirm');
    var showBox = el.querySelector('[data-pw-show]');
    var saveBtn = el.querySelector('[data-pw-save]');
    var cancelBtn = el.querySelector('[data-pw-cancel]');
    var inputs = [oldInput, newInput, confirmInput];

    function inputOf(name) {
      if (name === 'oldPassword') return oldInput;
      if (name === 'newPassword') return newInput;
      return confirmInput;
    }

    function setPwError(name, msg) {
      var field = el.querySelector('.cl-field[data-field="' + name + '"]');
      var err = el.querySelector('[data-pw-error="' + name + '"]');
      var input = inputOf(name);
      if (field) field.classList.toggle('is-invalid', !!msg);
      if (err) {
        err.textContent = msg || '';
        err.hidden = !msg;
      }
      if (input) {
        if (msg) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
    }

    function clearErrors() {
      setPwError('oldPassword', '');
      setPwError('newPassword', '');
      setPwError('confirmPassword', '');
    }

    inputs.forEach(function (input) {
      if (!input) return;
      input.addEventListener('input', function () {
        if (input === oldInput) setPwError('oldPassword', '');
        else if (input === newInput) setPwError('newPassword', '');
        else setPwError('confirmPassword', '');
      });
    });

    if (showBox) {
      showBox.addEventListener('change', function () {
        var type = showBox.checked ? 'text' : 'password';
        inputs.forEach(function (input) { if (input) input.type = type; });
      });
    }

    async function submit() {
      if (!saveBtn || saveBtn.dataset.busy === '1') return;
      clearErrors();
      var oldPw = String(oldInput.value || '');
      var newPw = String(newInput.value || '');
      var confirmPw = String(confirmInput.value || '');
      if (!oldPw) { setPwError('oldPassword', '请输入当前密码'); oldInput.focus(); return; }
      var ruleError = passwordRuleError(newPw);
      if (ruleError) { setPwError('newPassword', ruleError); newInput.focus(); return; }
      if (confirmPw !== newPw) { setPwError('confirmPassword', '两次输入的新密码不一致'); confirmInput.focus(); return; }
      saveBtn.dataset.busy = '1';
      saveBtn.setAttribute('aria-disabled', 'true');
      saveBtn.textContent = '提交中…';
      var res = null;
      try { res = await store.changePassword(oldPw, newPw); } catch { res = null; }
      if (!el.isConnected) return;
      delete saveBtn.dataset.busy;
      saveBtn.removeAttribute('aria-disabled');
      saveBtn.textContent = '确认修改';
      if (res && res.ok) {
        close();
        toast('密码修改成功，当前登录保持有效', 'success');
        return;
      }
      var msg = (res && res.error) || '修改失败，请稍后重试';
      if (msg.indexOf('当前密码') > -1) { setPwError('oldPassword', msg); oldInput.focus(); }
      else if (msg.indexOf('密码') > -1) { setPwError('newPassword', msg); newInput.focus(); }
      toast(msg, 'error');
    }

    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    if (saveBtn) saveBtn.addEventListener('click', submit);
    if (cancelBtn) cancelBtn.addEventListener('click', function () { close(); });
    if (oldInput) oldInput.focus();
  }

  function openProfileFollowList(kind) {
    var me = store.currentUser();
    if (!me) return;
    var isFollowing = kind === 'following';
    openFollowListDialog({
      title: isFollowing ? '我的关注' : '我的粉丝',
      kind: kind,
      ownerId: me.id,
      emptyText: isFollowing ? '还没有关注任何人，去发现页认识新同学吧。' : '还没有粉丝，多发布动态让同学认识你吧。',
      fetch: function () { return isFollowing ? store.getFollowing(me.id) : store.getFollowers(me.id); }
    });
  }

  function bindEvents() {
    els.card.addEventListener('click', function (e) {
      var target = e.target instanceof Element ? e.target.closest('[data-prof-act]') : null;
      if (!target || !els.card.contains(target)) return;
      var act = target.getAttribute('data-prof-act');
      if (act === 'edit-profile') openEditProfile();
      else if (act === 'change-password') openChangePassword();
      else if (act === 'open-dm') openDmDrawer({});
      else if (act === 'open-following') openProfileFollowList('following');
      else if (act === 'open-followers') openProfileFollowList('followers');
    });
    els.list.addEventListener('click', function (e) {
      var target = e.target instanceof Element ? e.target.closest('[data-prof-act]') : null;
      if (!target || !els.list.contains(target)) return;
      var act = target.getAttribute('data-prof-act');
      if (act === 'preview-image') openImageViewer(target.getAttribute('data-src'), '我的相册图片');
      else if (act === 'retry-panel') loadFirst(true);
    });
    els.more.addEventListener('click', function (e) {
      var btn = e.target instanceof Element ? e.target.closest('[data-prof-more]') : null;
      if (btn) loadMore();
    });
    els.tabs.addEventListener('click', function (e) {
      var tabBtn = e.target instanceof Element ? e.target.closest('[data-prof-tab]') : null;
      if (!tabBtn) return;
      setTab(tabBtn.getAttribute('data-prof-tab'));
    });
    els.tabs.addEventListener('keydown', function (e) {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(e.key) === -1) return;
      var tabBtns = Array.prototype.slice.call(els.tabs.querySelectorAll('[data-prof-tab]'));
      var current = tabBtns.indexOf(document.activeElement);
      if (current === -1 || !tabBtns.length) return;
      e.preventDefault();
      var next = current;
      if (e.key === 'ArrowRight') next = (current + 1) % tabBtns.length;
      else if (e.key === 'ArrowLeft') next = (current - 1 + tabBtns.length) % tabBtns.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabBtns.length - 1;
      tabBtns[next].focus();
      setTab(tabBtns[next].getAttribute('data-prof-tab'));
    });
  }

  try {
    await store.ready();
  } catch (error) {
    renderFatalError(error);
    return;
  }
  var shell = mountShell({ active: 'profile' });
  if (!shell || !shell.canAccess) return;
  if (!store.currentUser()) return;

  state.tab = initialTab();
  syncTabUi();
  syncUrl();
  syncSidebarNav();
  try { store.touchVisit(); } catch { /* ignore */ }
  els.list.innerHTML = skeletonBlock();
  bindEvents();
  store.on('change', onStoreChange);
  store.on('auth', onStoreAuth);
  await refreshCard();
  await loadFirst(false);
}

/* ============================================================
   他人主页 user.html?id=
   ============================================================ */
async function initUserPage() {
  var els = {
    card: $('prof-card'),
    panel: $('prof-panel'),
    list: $('prof-list'),
    more: $('prof-more'),
    title: $('user-page-title')
  };
  if (!els.card || !els.list || !els.panel) return;

  var state = {
    id: '',
    target: null,
    isFollowing: false,
    isMutual: false,
    followsMe: false,
    following: 0,
    followers: 0,
    visits: 0,
    lastCardHtml: '',
    followBusy: false,
    visitRequested: false,
    list: { seq: 0, page: 1, hasMore: false, loading: false },
    refreshTimer: 0,
    refreshing: false,
    refreshAgain: false
  };
  var paintCard = makeCardPainter(els.card, state);

  function readUserId() {
    try {
      var values = new URLSearchParams(location.search).getAll('id');
      if (values.length !== 1) return '';
      return String(values[0] || '').trim();
    } catch {
      return '';
    }
  }

  function setCardText(selector, value) {
    var node = els.card.querySelector(selector);
    if (node) node.textContent = String(value);
  }

  function showPageEmpty(title, desc, actionsHtml) {
    document.title = title + ' · 荔园圈';
    if (els.title) els.title.textContent = '同学主页';
    els.card.innerHTML = emptyState({ title: title, desc: desc, actionHtml: '<div class="prof-empty-actions">' + actionsHtml + '</div>' });
    els.card.setAttribute('aria-busy', 'false');
    els.panel.hidden = true;
    els.more.innerHTML = '';
  }

  function showInvalidId() {
    showPageEmpty(
      '主页链接无效',
      '当前链接缺少有效的用户编号（?id=），请从首页或发现页重新进入同学主页。',
      '<a class="cl-btn cl-btn--primary cl-btn--sm" href="index.html">返回首页</a>' +
      '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="discover.html">去发现页</a>'
    );
  }

  function showMissing() {
    showPageEmpty(
      '用户不存在',
      '这个主页可能已失效，或链接里的用户编号不正确。',
      '<a class="cl-btn cl-btn--primary cl-btn--sm" href="index.html">返回首页</a>' +
      '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="discover.html">去发现页逛逛</a>'
    );
  }

  function userCardHtml() {
    var target = store.getUser(state.id) || state.target;
    if (!target) return '';
    var nickname = String(target.nickname || '同学');
    var bio = String(target.bio || '').trim();
    var tags = tagList(target);
    var lastActive = validDate(target.lastActiveAt);
    var roleText = target.role === 'admin' ? '管理员' : '学生';
    var roleClass = target.role === 'admin' ? 'cl-chip--gold' : 'cl-chip--primary';
    var following = state.isFollowing;
    var mutual = following && state.isMutual;
    var followState = !following ? 'none' : mutual ? 'mutual' : 'following';
    var followLabel = !following ? '关注' : mutual ? '互相关注' : '已关注';
    var followTitle = following ? '点击取消关注 ' + nickname : '关注 ' + nickname;
    var tagsHtml = tags.length
      ? tags.map(function (t) { return '<span class="cl-chip cl-chip--primary">' + esc(t) + '</span>'; }).join('')
      : '<span class="prof-tag-empty">TA 还没有添加兴趣标签</span>';
    return '' +
      '<div class="prof-cover" aria-hidden="true"></div>' +
      '<div class="prof-card-body">' +
        '<div class="prof-avatar-wrap">' + avatar(target, 'xl') + '</div>' +
        '<div class="prof-info">' +
          '<div class="prof-headline">' +
            '<h2 class="prof-name">' + esc(nickname) + '</h2>' +
            '<span class="cl-chip ' + roleClass + '">' + roleText + '</span>' +
          '</div>' +
          '<p class="prof-bio' + (bio ? '' : ' prof-bio--empty') + '">' + esc(bio || '这位同学还没有填写个性签名。') + '</p>' +
          '<div class="prof-tags">' + tagsHtml + '</div>' +
          '<div class="prof-stats">' +
            '<button type="button" class="prof-stat" data-prof-act="open-following" aria-label="查看 ' + esc(nickname) + ' 的关注列表"><b data-user-following>' + state.following + '</b><span>关注</span></button>' +
            '<button type="button" class="prof-stat" data-prof-act="open-followers" aria-label="查看 ' + esc(nickname) + ' 的粉丝列表"><b data-user-followers>' + state.followers + '</b><span>粉丝</span></button>' +
            '<span class="prof-stat prof-stat--static"><b data-user-visits>' + state.visits + '</b><span>访问量</span></span>' +
            '<span class="prof-stat prof-stat--static" title="' + esc(lastActive ? formatDateTime(target.lastActiveAt) : '暂无活跃记录') + '"><b>' + (lastActive ? esc(timeAgo(target.lastActiveAt)) : '—') + '</b><span>最近活跃</span></span>' +
          '</div>' +
        '</div>' +
        '<div class="prof-actions">' +
          '<button type="button" class="prof-follow-btn cl-btn ' + (following ? 'cl-btn--ghost' : 'cl-btn--primary') + ' cl-btn--sm" data-prof-act="toggle-follow" data-follow-state="' + followState + '" aria-pressed="' + (following ? 'true' : 'false') + '" aria-label="' + esc(followTitle) + '" title="' + esc(followTitle) + '">' + icon(following ? 'check' : 'plus') + '<span data-follow-label>' + followLabel + '</span></button>' +
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm prof-dm-btn" data-prof-act="open-dm" aria-haspopup="dialog" aria-label="私信 ' + esc(nickname) + '">' + icon('comment') + '<span>私信</span></button>' +
        '</div>' +
      '</div>';
  }

  function applyFollowUi() {
    var target = store.getUser(state.id) || state.target;
    if (!target) return;
    var nickname = String(target.nickname || '同学');
    var following = state.isFollowing;
    var mutual = following && state.isMutual;
    var followState = !following ? 'none' : mutual ? 'mutual' : 'following';
    var followLabel = !following ? '关注' : mutual ? '互相关注' : '已关注';
    var followTitle = following ? '点击取消关注 ' + nickname : '关注 ' + nickname;
    var btn = els.card.querySelector('[data-prof-act="toggle-follow"]');
    if (btn) {
      btn.className = 'prof-follow-btn cl-btn cl-btn--sm ' + (following ? 'cl-btn--ghost' : 'cl-btn--primary');
      btn.setAttribute('data-follow-state', followState);
      btn.setAttribute('aria-pressed', following ? 'true' : 'false');
      btn.setAttribute('aria-label', followTitle);
      btn.setAttribute('title', followTitle);
      btn.innerHTML = icon(following ? 'check' : 'plus') + '<span data-follow-label>' + followLabel + '</span>';
    }
    setCardText('[data-user-following]', state.following);
    setCardText('[data-user-followers]', state.followers);
    setCardText('[data-user-visits]', state.visits);
  }

  async function refreshUserCard() {
    var target = null;
    try { target = store.getUser(state.id); } catch { target = null; }
    if (!target) { showMissing(); return false; }
    state.target = target;
    state.visits = Number.isFinite(Number(target.visitCount)) ? Number(target.visitCount) : state.visits;
    var stats = null;
    try { stats = await store.getFollowStats(state.id); } catch { stats = null; }
    if (stats && stats.ok) {
      state.following = Number(stats.following) || 0;
      state.followers = Number(stats.followers) || 0;
      state.isFollowing = !!stats.isFollowing;
      state.isMutual = !!stats.isMutual;
    }
    /* 「TA 是否关注我」= TA 的关注列表里是否有我（isFollowing 的显式 viewerId 只能是当前会话，不能拿来查别人） */
    var me = store.currentUser();
    state.followsMe = false;
    if (me) {
      try {
        var followingRes = await store.getFollowing(state.id);
        if (followingRes && followingRes.ok) {
          state.followsMe = (followingRes.items || []).some(function (u) { return u && u.id === me.id; });
        }
      } catch { state.followsMe = false; }
    }
    paintCard(userCardHtml());
    return true;
  }

  function restoreFollowState(prev) {
    state.isFollowing = prev.isFollowing;
    state.isMutual = prev.isMutual;
    state.followers = prev.followers;
    applyFollowUi();
  }

  async function onToggleFollow() {
    if (state.followBusy) return;
    var me = store.currentUser();
    if (!me) {
      requireLogin('登录后才能关注 TA。', { next: currentNext() });
      return;
    }
    var target = store.getUser(state.id) || state.target;
    if (!target) return;
    if (me.id === state.id) {
      location.replace('profile.html');
      return;
    }
    var prev = { isFollowing: state.isFollowing, isMutual: state.isMutual, followers: state.followers };

    if (state.isFollowing) {
      state.followBusy = true;
      var okToUnfollow = false;
      try {
        okToUnfollow = await confirmDialog({
          title: '取消关注 ' + String(target.nickname || 'TA') + '？',
          message: '取消后，TA 的动态不会再出现在你的关注动态里。',
          confirmText: '取消关注',
          cancelText: '再想想',
          danger: true
        });
      } finally {
        if (!okToUnfollow) state.followBusy = false;
      }
      if (!okToUnfollow) return;
      /* 乐观更新：先减粉丝数并切换按钮，失败时回滚 */
      state.isFollowing = false;
      state.isMutual = false;
      state.followers = Math.max(0, state.followers - 1);
      applyFollowUi();
      var res = null;
      try { res = await store.unfollow(state.id); } catch { res = null; }
      state.followBusy = false;
      if (!res || !res.ok) {
        restoreFollowState(prev);
        toast((res && res.error) || '取消关注失败，请稍后重试', 'error');
        return;
      }
      toast('已取消关注', 'success');
    } else {
      state.followBusy = true;
      /* 乐观更新：先加粉丝数并切换按钮，失败时回滚 */
      state.isFollowing = true;
      state.isMutual = !!state.followsMe;
      state.followers = state.followers + 1;
      applyFollowUi();
      var res2 = null;
      try { res2 = await store.follow(state.id); } catch { res2 = null; }
      state.followBusy = false;
      if (!res2 || !res2.ok) {
        restoreFollowState(prev);
        toast((res2 && res2.error) || '关注失败，请稍后重试', 'error');
        return;
      }
      toast('已关注 ' + String(target.nickname || 'TA'), 'success');
    }
    scheduleRefresh();
  }

  function requestVisit() {
    if (state.visitRequested) return;
    state.visitRequested = true;
    Promise.resolve().then(function () { return store.visitUser(state.id); }).then(function (res) {
      if (!res || !res.ok) return;
      var count = Number(res.visitCount);
      if (!Number.isFinite(count)) return;
      state.visits = count;
      setCardText('[data-user-visits]', count);
    }).catch(function () { /* ignore */ });
  }

  function openUserFollowList(kind) {
    var isFollowing = kind === 'following';
    var target = store.getUser(state.id) || state.target;
    var nickname = target ? String(target.nickname || '同学') : 'TA';
    openFollowListDialog({
      title: isFollowing ? nickname + ' 的关注' : nickname + ' 的粉丝',
      kind: kind,
      ownerId: state.id,
      emptyText: isFollowing ? nickname + ' 还没有关注任何人。' : nickname + ' 还没有粉丝。',
      fetch: function () { return isFollowing ? store.getFollowing(state.id) : store.getFollowers(state.id); }
    });
  }

  function renderListError() {
    els.list.innerHTML = emptyState({
      title: '动态加载失败',
      desc: '暂时无法读取 TA 的动态，请稍后重试。',
      actionHtml: '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-prof-act="retry-list">重试</button>'
    });
    els.more.innerHTML = '';
  }

  function renderMore() {
    if (state.list.loading || !state.list.hasMore) {
      els.more.innerHTML = '';
      return;
    }
    els.more.innerHTML = '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-prof-more>加载更多</button>';
  }

  async function loadFirst(showSkeleton) {
    if (!state.id) return;
    var seq = ++state.list.seq;
    state.list.loading = true;
    state.list.page = 1;
    state.list.hasMore = false;
    els.more.innerHTML = '';
    if (showSkeleton) els.list.innerHTML = skeletonBlock();
    var res = null;
    try {
      res = await store.listPosts({ scope: 'user', userId: state.id, page: 1, size: PAGE_SIZE });
    } catch { res = null; }
    if (seq !== state.list.seq) return;
    state.list.loading = false;
    if (!res || !res.ok) { renderListError(); return; }
    state.list.hasMore = !!res.hasMore;
    var items = res.items || [];
    if (!items.length) {
      els.list.innerHTML = emptyState({
        title: '还没有可展示的动态',
        desc: 'TA 还没有发布公开动态，或这些动态仅对好友 / 本人可见。',
        actionHtml: '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">返回首页</a>'
      });
      return;
    }
    els.list.innerHTML = items.map(function (post) { return postCard(post); }).join('');
    restoreLikeBumps(els.list);
    renderMore();
  }

  async function loadMore() {
    if (state.list.loading || !state.list.hasMore || !state.id) return;
    var seq = state.list.seq;
    var oldBtn = els.more.querySelector('[data-prof-more]');
    var hadFocus = !!oldBtn && document.activeElement === oldBtn;
    var nextPage = state.list.page + 1;
    state.list.loading = true;
    if (oldBtn) {
      oldBtn.dataset.busy = '1';
      oldBtn.setAttribute('aria-disabled', 'true');
      oldBtn.textContent = '加载中…';
    }
    var res = null;
    try {
      res = await store.listPosts({ scope: 'user', userId: state.id, page: nextPage, size: PAGE_SIZE });
    } catch { res = null; }
    if (seq !== state.list.seq) return;
    if (!res || !res.ok) {
      state.list.loading = false;
      renderMore();
      if (hadFocus) {
        var retryBtn = els.more.querySelector('[data-prof-more]');
        if (retryBtn) retryBtn.focus();
      }
      toast((res && res.error) || '加载更多失败，请稍后重试', 'error');
      return;
    }
    state.list.loading = false;
    state.list.page = nextPage;
    state.list.hasMore = !!res.hasMore;
    var html = (res.items || []).map(function (post) { return postCard(post); }).join('');
    if (html) {
      els.list.insertAdjacentHTML('beforeend', html);
      restoreLikeBumps(els.list);
    }
    renderMore();
    if (hadFocus) {
      var nextBtn = els.more.querySelector('[data-prof-more]');
      if (nextBtn) nextBtn.focus();
    }
  }

  function onStoreChange(evt) {
    var reason = evt && evt.reason;
    if (IGNORED_REASONS.indexOf(reason) > -1) return;
    scheduleRefresh();
  }

  function onStoreAuth() {
    scheduleRefresh();
  }

  function scheduleRefresh() {
    if (state.refreshTimer) return;
    state.refreshTimer = setTimeout(function () {
      state.refreshTimer = 0;
      runRefresh();
    }, 80);
  }

  async function runRefresh() {
    if (state.refreshing) { state.refreshAgain = true; return; }
    state.refreshing = true;
    try {
      var ok = await refreshUserCard();
      if (ok) await loadFirst(false);
    } finally {
      state.refreshing = false;
      if (state.refreshAgain) {
        state.refreshAgain = false;
        scheduleRefresh();
      }
    }
  }

  function bindEvents() {
    els.card.addEventListener('click', function (e) {
      var target = e.target instanceof Element ? e.target.closest('[data-prof-act]') : null;
      if (!target || !els.card.contains(target)) return;
      var act = target.getAttribute('data-prof-act');
      if (act === 'toggle-follow') onToggleFollow();
      else if (act === 'open-dm') {
        if (!store.currentUser()) requireLogin('登录后才能私信 TA。', { next: currentNext() });
        else openDmDrawer({ initialPeerId: state.id });
      }
      else if (act === 'open-following') openUserFollowList('following');
      else if (act === 'open-followers') openUserFollowList('followers');
    });
    els.list.addEventListener('click', function (e) {
      var target = e.target instanceof Element ? e.target.closest('[data-prof-act]') : null;
      if (!target || !els.list.contains(target)) return;
      if (target.getAttribute('data-prof-act') === 'retry-list') loadFirst(true);
    });
    els.more.addEventListener('click', function (e) {
      var btn = e.target instanceof Element ? e.target.closest('[data-prof-more]') : null;
      if (btn) loadMore();
    });
  }

  try {
    await store.ready();
  } catch (error) {
    renderFatalError(error);
    return;
  }
  mountShell({ active: '' });

  var id = readUserId();
  if (!id) { showInvalidId(); return; }
  var me = store.currentUser();
  if (me && me.id === id) {
    location.replace('profile.html');
    return;
  }
  var target = null;
  try { target = store.getUser(id); } catch { target = null; }
  if (!target) { showMissing(); return; }

  state.id = id;
  state.target = target;
  state.visits = Number.isFinite(Number(target.visitCount)) ? Number(target.visitCount) : 0;
  document.title = String(target.nickname || '同学') + ' 的主页 · 荔园圈';
  els.list.innerHTML = skeletonBlock();
  bindEvents();
  store.on('change', onStoreChange);
  store.on('auth', onStoreAuth);
  var alive = await refreshUserCard();
  if (!alive) return;
  requestVisit();
  await loadFirst(false);
}

/* ============================================================
   入口
   ============================================================ */
async function boot() {
  var page = (document.body && document.body.getAttribute('data-page')) || '';
  try {
    if (page === 'profile') await initProfilePage();
    else if (page === 'user') await initUserPage();
  } catch (error) {
    console.error('[social] 页面初始化失败', error);
    renderFatalError(error);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
