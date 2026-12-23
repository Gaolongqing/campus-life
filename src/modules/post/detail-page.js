/* ============================================================
   荔园圈 · 动态详情：只读展示、互动与只读评论列表
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell, restoreLikeBumps } from '../../components/shell.js';
import { esc, avatar, validDate, formatDateTime, timeAgo, safeImageSrc } from '../../components/format.js';
import { icon } from '../../components/icons.js';
import { modal } from '../../components/overlay.js';
import { currentNext, loginHref } from '../../components/routing.js';
import { skeletonCards, emptyState } from '../../components/post-card.js';

  var DEFAULT_TITLE = '动态详情 · 荔园圈';
  var IGNORED_CHANGE_REASONS = ['active', 'visit', 'visit-user', 'checkin'];
  var state = {
    stage: null,
    postId: '',
    initialized: false,
    eventsBound: false,
    storeBound: false,
    hasContent: false,
    requestSeq: 0,
    inFlight: false,
    pendingReload: false,
    pendingSkeleton: false,
    activeLightbox: null,
    metaSignature: null,
    imageSignature: [],
    commentSignature: null,
    noticeSignature: null
  };

  function homeAction() {
    return '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">返回首页</a>';
  }

  function retryAction() {
    return '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-post-act="retry">重试</button>';
  }

  function resetDetail() {
    state.hasContent = false;
    state.metaSignature = null;
    state.imageSignature = [];
    state.commentSignature = null;
    state.noticeSignature = null;
  }

  function closeLightbox() {
    if (!state.activeLightbox) return;
    state.activeLightbox.close(false);
    state.activeLightbox = null;
  }

  function renderLoading() {
    closeLightbox();
    resetDetail();
    document.title = DEFAULT_TITLE;
    state.stage.innerHTML = '<div class="post-loading" role="status">' +
      '<span class="cl-sr-only">正在加载动态</span>' + skeletonCards(1) + '</div>';
  }

  function renderEmpty(opts) {
    closeLightbox();
    resetDetail();
    document.title = DEFAULT_TITLE;
    state.stage.innerHTML = emptyState(opts);
  }

  function renderInvalid() {
    renderEmpty({
      title: '动态链接无效',
      desc: '当前链接缺少有效动态编号，请返回首页重新选择。',
      actionHtml: '<div class="post-empty-actions">' + homeAction() + '</div>'
    });
  }

  function renderLoadFailure() {
    renderEmpty({
      title: '加载失败',
      desc: '暂时无法读取这条动态，请稍后重试。',
      actionHtml: '<div class="post-empty-actions">' + retryAction() + homeAction() + '</div>'
    });
  }

  function renderForbidden() {
    var actions = '';
    if (!store.currentUser()) {
      actions += '<a class="cl-btn cl-btn--primary cl-btn--sm" href="' + esc(loginHref(currentNext())) + '">去登录</a>';
    }
    actions += homeAction();
    renderEmpty({
      title: '无法查看这条动态',
      desc: '该动态可能已被下架，或仅对作者及互关好友可见。',
      actionHtml: '<div class="post-empty-actions">' + actions + '</div>'
    });
  }

  function validImages(images) {
    if (!Array.isArray(images)) return [];
    return images.map(function (image) {
      return safeImageSrc(typeof image === 'string' ? image : image && image.src);
    }).filter(Boolean);
  }

  function sameStrings(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function authorBlock(author, authorId, size, metaHtml, viewer) {
    if (!author) {
      return '<div class="cl-post-author post-author-missing">' +
        '<div class="cl-post-who"><span class="cl-post-name">未知用户</span>' +
        '<div class="cl-post-meta">' + metaHtml + '</div></div></div>';
    }
    var id = author.id || authorId || '';
    var name = String(author.nickname || '未知用户');
    var href = viewer && authorId && viewer.id === authorId
      ? 'profile.html'
      : id ? 'user.html?id=' + encodeURIComponent(id) : '';
    var avatarHtml = avatar(author, size);
    var avatarPart = href
      ? '<a class="cl-post-avatar-link" href="' + href + '" aria-label="查看 ' + esc(name) + ' 的主页">' + avatarHtml + '</a>'
      : avatarHtml;
    var namePart = href
      ? '<a class="cl-post-name" href="' + href + '">' + esc(name) + '</a>'
      : '<span class="cl-post-name">' + esc(name) + '</span>';
    return '<div class="cl-post-author">' + avatarPart +
      '<div class="cl-post-who">' + namePart +
      '<div class="cl-post-meta">' + metaHtml + '</div></div></div>';
  }

  function metaHtml(result, images) {
    var post = result.post;
    var created = validDate(post.createdAt);
    var updated = validDate(post.updatedAt);
    var time = '<time' + (created ? ' datetime="' + created.toISOString() + '"' : '') +
      ' title="' + esc(formatDateTime(post.createdAt)) + '">' + esc(formatDateTime(post.createdAt)) + '</time>';
    var visibility = post.visibility === 'friends' ? '仅好友可见' : post.visibility === 'private' ? '仅自己可见' : '';
    if (visibility) time += '<span class="cl-vis-chip">' + icon('lock') + visibility + '</span>';
    if (created && updated && updated.getTime() - created.getTime() > 5000) {
      time += '<span class="cl-dot">已编辑</span>';
    }
    var content = String(post.content || '');
    var body = content
      ? '<div class="cl-post-body post-detail-body' + (images.length ? '' : ' post-detail-body--text') + '">' + esc(content) + '</div>'
      : '';
    var topics = Array.isArray(post.topics) ? post.topics : [];
    var topicsHtml = topics.length
      ? '<div class="cl-post-topics post-detail-topics">' + topics.map(function (topic) {
          return '<a class="cl-chip cl-chip--topic" href="discover.html?topic=' + encodeURIComponent(topic) + '">' + esc(topic) + '</a>';
        }).join('') + '</div>'
      : '';
    return '<header class="cl-post-head post-detail-head">' +
      authorBlock(post.author || result.author, post.authorId, 'md', time, store.currentUser()) +
      '</header>' + body + topicsHtml;
  }

  function imagesHtml(images) {
    return '<div class="post-detail-images">' + images.map(function (src, index) {
      var number = index + 1;
      return '<button type="button" class="post-image-btn" data-post-act="preview-image" data-src="' + esc(src) + '" aria-label="放大查看第 ' + number + ' 张图片">' +
        '<img src="' + esc(src) + '" alt="动态配图 ' + number + '" loading="lazy"></button>';
    }).join('') + '</div>';
  }

  function commentHtml(comment, viewer) {
    var created = validDate(comment.createdAt);
    var time = '<time' + (created ? ' datetime="' + created.toISOString() + '"' : '') +
      ' title="' + esc(formatDateTime(comment.createdAt)) + '">' + esc(timeAgo(comment.createdAt)) + '</time>';
    var content = String(comment.content || '');
    var image = safeImageSrc(comment.image);
    return '<article class="post-comment">' +
      '<header class="cl-post-head post-comment-head">' +
        authorBlock(comment.author, comment.authorId, 'sm', time, viewer) +
      '</header>' +
      (content ? '<p class="post-comment-body">' + esc(content) + '</p>' : '') +
      (image
        ? '<button type="button" class="post-comment-image-btn" data-post-act="preview-image" data-src="' + esc(image) + '" aria-label="放大查看评论图片">' +
          '<img src="' + esc(image) + '" alt="评论图片" loading="lazy"></button>'
        : '') +
      '</article>';
  }

  function commentsHtml(post) {
    var comments = Array.isArray(post.comments) ? post.comments : [];
    if (!comments.length) return '<div class="post-comments-empty">还没有评论</div>';
    var viewer = store.currentUser();
    return comments.map(function (comment) { return commentHtml(comment, viewer); }).join('');
  }

  function mountDetail(result) {
    var id = esc(result.post.id || state.postId);
    state.stage.innerHTML =
      '<div data-slot="notice"></div>' +
      '<article class="post-detail-card" aria-label="动态正文">' +
        '<div data-slot="meta-body"></div>' +
        '<div data-slot="edit-entry"></div>' +
        '<div data-slot="images"></div>' +
        '<footer class="post-detail-actions" data-slot="actions">' +
          '<div class="post-action-group" data-action-group="interactive" hidden>' +
            '<button type="button" class="cl-action cl-action--like" data-action="like" data-id="' + id + '" aria-pressed="false" aria-label="点赞">' + icon('heart') + '<span data-like-count>0</span></button>' +
            '<button type="button" class="cl-action" data-post-act="jump-comments" aria-label="查看评论">' + icon('comment') + '<span data-comment-count>0</span></button>' +
            '<button type="button" class="cl-action cl-action--fav" data-action="favorite" data-id="' + id + '" aria-pressed="false" aria-label="收藏">' + icon('bookmark') + '<span data-fav-count>0</span></button>' +
            '<button type="button" class="cl-action post-action--repost" data-action="repost" data-id="' + id + '" aria-pressed="false" aria-label="转发">' + icon('repost') + '<span data-repost-count>0</span></button>' +
          '</div>' +
          '<div class="post-action-group" data-action-group="readonly" hidden>' +
            '<span class="post-readonly-stat">' + icon('heart') + '<span class="cl-sr-only">点赞</span><span data-like-count>0</span></span>' +
            '<button type="button" class="cl-action" data-post-act="jump-comments" aria-label="查看评论">' + icon('comment') + '<span data-comment-count>0</span></button>' +
            '<span class="post-readonly-stat">' + icon('bookmark') + '<span class="cl-sr-only">收藏</span><span data-fav-count>0</span></span>' +
            '<span class="post-readonly-stat">' + icon('repost') + '<span class="cl-sr-only">转发</span><span data-repost-count>0</span></span>' +
          '</div>' +
        '</footer>' +
      '</article>' +
      '<section class="post-comments-card" id="post-comments" aria-label="评论区">' +
        '<header class="post-comments-head"><h2>评论</h2><span class="post-comments-count" data-comment-total>0</span></header>' +
        '<div data-slot="comment-composer" hidden></div>' +
        '<div class="post-comment-list" data-slot="comment-list"></div>' +
      '</section>';
    state.hasContent = true;
    restoreLikeBumps(state.stage);
  }

  function setCounts(selector, value) {
    var nodes = state.stage.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = String(value);
  }

  function syncAction(button, selected, selectedClass, id) {
    if (!button) return;
    button.setAttribute('data-id', id);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    button.classList.toggle(selectedClass, !!selected);
  }

  function updateActions(result) {
    var post = result.post;
    var interactive = state.stage.querySelector('[data-action-group="interactive"]');
    var readonly = state.stage.querySelector('[data-action-group="readonly"]');
    var canInteract = result.canInteract === true;
    if (interactive) interactive.hidden = !canInteract;
    if (readonly) readonly.hidden = canInteract;
    var likes = Array.isArray(post.likes) ? post.likes.length : 0;
    var favorites = Array.isArray(post.favorites) ? post.favorites.length : 0;
    var reposts = Array.isArray(post.reposts) ? post.reposts.length : 0;
    var comments = Array.isArray(post.comments) ? post.comments.length : 0;
    setCounts('[data-like-count]', likes);
    setCounts('[data-fav-count]', favorites);
    setCounts('[data-repost-count]', reposts);
    setCounts('[data-comment-count]', comments);
    setCounts('[data-comment-total]', comments);
    var id = String(post.id || state.postId);
    syncAction(state.stage.querySelector('[data-action="like"]'), result.liked, 'is-liked', id);
    syncAction(state.stage.querySelector('[data-action="favorite"]'), result.favorited, 'is-active', id);
    syncAction(state.stage.querySelector('[data-action="repost"]'), result.reposted, 'is-active', id);
  }

  function takedownNotice(post) {
    if (post.status !== 'taken_down') return '';
    return '<div class="post-notice post-notice--takedown" role="status">' +
      '<strong>已下架</strong><span class="post-notice-message">下架原因：' + esc(post.takedownReason || '未填写') + '</span></div>';
  }

  function updateNotice(html) {
    if (html === state.noticeSignature) return;
    var slot = state.stage.querySelector('[data-slot="notice"]');
    if (slot) slot.innerHTML = html;
    state.noticeSignature = html;
  }

  function updateEditEntry(result) {
    var slot = state.stage.querySelector('[data-slot="edit-entry"]');
    if (!slot) return;
    var html = result.canEdit
      ? '<a class="cl-btn cl-btn--ghost cl-btn--sm post-detail-edit" href="publish.html?id=' + encodeURIComponent(result.post.id) + '">' + icon('edit') + '编辑</a>'
      : '';
    if (slot.innerHTML !== html) slot.innerHTML = html;
  }

  function renderDetail(result) {
    if (!state.hasContent) mountDetail(result);
    var post = result.post;
    var images = validImages(post.images);
    var nextMeta = metaHtml(result, images);
    if (nextMeta !== state.metaSignature) {
      state.stage.querySelector('[data-slot="meta-body"]').innerHTML = nextMeta;
      state.metaSignature = nextMeta;
    }
    if (!sameStrings(images, state.imageSignature)) {
      var imageSlot = state.stage.querySelector('[data-slot="images"]');
      imageSlot.innerHTML = images.length ? imagesHtml(images) : '';
      state.imageSignature = images.slice();
    }
    var nextComments = commentsHtml(post);
    if (nextComments !== state.commentSignature) {
      state.stage.querySelector('[data-slot="comment-list"]').innerHTML = nextComments;
      state.commentSignature = nextComments;
    }
    updateNotice(takedownNotice(post));
    updateEditEntry(result);
    updateActions(result);
    var author = post.author || result.author;
    document.title = String(author && author.nickname || '未知用户') + '的动态 · 荔园圈';
  }

  function renderRefreshFailure() {
    updateNotice('<div class="post-notice post-notice--error" role="alert">' +
      '<span class="post-notice-message">刷新失败，当前展示的是上次加载的内容。</span>' + retryAction() + '</div>');
  }

  function handleFailure(result) {
    var code = result && result.code;
    if (code === 'POST_NOT_FOUND') {
      renderEmpty({
        title: '动态不存在或已被删除',
        actionHtml: '<div class="post-empty-actions">' + homeAction() + '</div>'
      });
      return;
    }
    if (code === 'POST_FORBIDDEN' || code === 'POST_TAKEN_DOWN') {
      renderForbidden();
      return;
    }
    if (state.hasContent) renderRefreshFailure();
    else renderLoadFailure();
  }

  async function runLoad(showSkeleton) {
    state.inFlight = true;
    var seq = state.requestSeq;
    if (!state.hasContent && showSkeleton) renderLoading();
    var result = null;
    try {
      result = await store.getPost(state.postId);
    } catch {
      result = null;
    }
    if (seq === state.requestSeq) {
      if (result && result.ok && result.post) renderDetail(result);
      else handleFailure(result);
    }
    state.inFlight = false;
    if (state.pendingReload) {
      state.pendingReload = false;
      var pendingSkeleton = state.pendingSkeleton;
      state.pendingSkeleton = false;
      await runLoad(pendingSkeleton);
    }
  }

  function scheduleReload(showSkeleton) {
    if (!state.postId) {
      renderInvalid();
      return;
    }
    state.requestSeq++;
    if (state.inFlight) {
      state.pendingReload = true;
      state.pendingSkeleton = state.pendingSkeleton || !!showSkeleton;
      return;
    }
    void runLoad(!!showSkeleton);
  }

  function previewImage(button) {
    var src = safeImageSrc(button.getAttribute('data-src'));
    if (!src) return;
    var image = button.querySelector('img');
    var alt = image ? image.getAttribute('alt') || '图片预览' : '图片预览';
    var lightbox;
    lightbox = modal({
      title: '查看图片',
      bodyHtml: '<img class="post-lightbox-image" src="' + esc(src) + '" alt="' + esc(alt) + '">',
      onMount: function (el) { el.classList.add('post-lightbox'); },
      onClose: function () {
        if (state.activeLightbox === lightbox) state.activeLightbox = null;
      }
    });
    state.activeLightbox = lightbox;
  }

  function jumpToComments() {
    var comments = document.getElementById('post-comments');
    if (!comments) return;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    comments.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }

  function bindEvents() {
    if (state.eventsBound) return;
    state.eventsBound = true;
    state.stage.addEventListener('click', function (event) {
      var target = event.target;
      if (!(target instanceof Element)) return;
      var button = target.closest('[data-post-act]');
      if (!button || !state.stage.contains(button)) return;
      var action = button.getAttribute('data-post-act');
      if (action === 'retry') {
        if (state.initialized) scheduleReload(!state.hasContent);
        else void init().catch(renderLoadFailure);
      } else if (action === 'preview-image') {
        previewImage(button);
      } else if (action === 'jump-comments') {
        jumpToComments();
      }
    });
  }

  function onStoreChange(event) {
    var reason = event && event.reason;
    if (IGNORED_CHANGE_REASONS.indexOf(reason) > -1) return;
    scheduleReload(false);
  }

  function bindStore() {
    if (state.storeBound) return;
    state.storeBound = true;
    store.on('auth', function () { scheduleReload(false); });
    store.on('change', onStoreChange);
  }

  async function init() {
    state.stage = document.getElementById('post-stage');
    if (!state.stage) return;
    bindEvents();
    try {
      await store.ready();
    } catch {
      state.initialized = false;
      renderLoadFailure();
      return;
    }
    var shell = mountShell({ active: '' });
    if (!shell.canAccess) return;
    state.initialized = true;
    var ids = new URLSearchParams(location.search).getAll('id');
    state.postId = ids.length === 1 && ids[0].trim() ? ids[0].trim() : '';
    if (!state.postId) {
      renderInvalid();
      return;
    }
    bindStore();
    scheduleReload(true);
  }

  function boot() {
    init().catch(renderLoadFailure);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
