/* ============================================================
   荔园圈 · 动态详情：正文、互动、评论与内容管理
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell, restoreLikeBumps } from '../../components/shell.js';
import { esc, avatar, validDate, formatDateTime, timeAgo, safeImageSrc } from '../../components/format.js';
import { icon } from '../../components/icons.js';
import { toast, modal, confirmDialog, requireLogin } from '../../components/overlay.js';
import { compressImage } from '../../components/image.js';
import { currentNext, loginHref } from '../../components/routing.js';
import { skeletonCards, emptyState } from '../../components/post-card.js';

  var DEFAULT_TITLE = '动态详情 · 荔园圈';
  var MAX_COMMENT_IMAGE_LENGTH = 1.5 * 1024 * 1024;
  var EMOJIS = [
    { value: '😀', label: '笑脸' }, { value: '😂', label: '笑哭' },
    { value: '🥰', label: '喜爱' }, { value: '😍', label: '花痴' },
    { value: '🤔', label: '思考' }, { value: '😭', label: '大哭' },
    { value: '👍', label: '点赞' }, { value: '👏', label: '鼓掌' },
    { value: '🎉', label: '庆祝' }, { value: '❤️', label: '爱心' },
    { value: '🌟', label: '星星' }, { value: '🐱', label: '猫咪' }
  ];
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
    latestResult: null,
    composerOwnerId: '',
    commentImage: null,
    commentImageSeq: 0,
    commentSubmitting: false,
    commentSubmitSeq: 0,
    deletingComments: Object.create(null),
    moderating: false,
    metaSignature: null,
    imageSignature: [],
    commentSignature: null,
    noticeSignature: null,
    manageSignature: null
  };

  function homeAction() {
    return '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">返回首页</a>';
  }

  function retryAction() {
    return '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-post-act="retry">重试</button>';
  }

  function resetDetail() {
    state.hasContent = false;
    state.latestResult = null;
    state.composerOwnerId = '';
    state.commentImage = null;
    state.commentImageSeq++;
    state.commentSubmitting = false;
    state.commentSubmitSeq++;
    state.deletingComments = Object.create(null);
    state.metaSignature = null;
    state.imageSignature = [];
    state.commentSignature = null;
    state.noticeSignature = null;
    state.manageSignature = null;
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

  function renderTakenDown() {
    renderEmpty({
      title: '动态已下架',
      desc: '该动态已被管理员下架，当前无法查看。',
      actionHtml: '<div class="post-empty-actions">' + homeAction() + '</div>'
    });
  }

  function renderForbidden() {
    var actions = '';
    if (!store.currentUser()) {
      actions += '<a class="cl-btn cl-btn--primary cl-btn--sm" href="' + esc(loginHref(currentNext())) + '">去登录</a>';
    }
    actions += homeAction();
    renderEmpty({
      title: '没有查看权限',
      desc: '这条动态仅对作者本人或互关好友可见。',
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
    var modifier = images.length === 1 ? 'cl-imgrid--1'
      : images.length === 2 ? 'cl-imgrid--2'
      : images.length === 4 ? 'cl-imgrid--4'
      : 'cl-imgrid--multi';
    return '<div class="post-detail-images cl-imgrid ' + modifier + '">' + images.map(function (src, index) {
      var number = index + 1;
      return '<button type="button" class="post-image-btn" data-post-act="preview-image" data-src="' + esc(src) + '" aria-label="放大查看第 ' + number + ' 张图片">' +
        '<img src="' + esc(src) + '" alt="动态配图 ' + number + '" loading="lazy"></button>';
    }).join('') + '</div>';
  }

  function canDeleteComment(post, comment, viewer) {
    if (!viewer) return false;
    if (viewer.role === 'admin') return true;
    return post.status === 'normal' &&
      (comment.authorId === viewer.id || post.authorId === viewer.id);
  }

  function commentHtml(post, comment, index, viewer) {
    var created = validDate(comment.createdAt);
    var time = '<time' + (created ? ' datetime="' + created.toISOString() + '"' : '') +
      ' title="' + esc(formatDateTime(comment.createdAt)) + '">' + esc(timeAgo(comment.createdAt)) + '</time>';
    var content = String(comment.content || '');
    var image = safeImageSrc(comment.image);
    var name = String(comment.author && comment.author.nickname || '第 ' + (index + 1) + ' 条评论');
    var deleting = !!state.deletingComments[comment.id];
    var remove = canDeleteComment(post, comment, viewer)
      ? '<button type="button" class="cl-icon-btn cl-action--danger post-comment-delete" data-post-act="delete-comment" data-comment-id="' + esc(comment.id) + '" aria-label="删除 ' + esc(name) + ' 的评论" title="删除评论"' + (deleting ? ' disabled aria-busy="true"' : '') + '>' + icon('trash') + '</button>'
      : '';
    return '<article class="post-comment" data-comment-id="' + esc(comment.id) + '">' +
      '<header class="cl-post-head post-comment-head">' +
        authorBlock(comment.author, comment.authorId, 'sm', time, viewer) + remove +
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
    return comments.map(function (comment, index) {
      return commentHtml(post, comment, index, viewer);
    }).join('');
  }

  function emojiPanelHtml() {
    return EMOJIS.map(function (emoji) {
      return '<button type="button" class="post-emoji-option" data-emoji="' + emoji.value + '" aria-label="插入' + emoji.label + '">' + emoji.value + '</button>';
    }).join('');
  }

  function composerHtml() {
    return '<div class="post-comment-login" data-comment-login hidden>' +
        '<p>登录后参与讨论，分享你的想法。</p>' +
        '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="login-comment">登录后评论</button>' +
      '</div>' +
      '<form class="post-comment-composer" data-comment-form novalidate hidden>' +
        '<label class="cl-sr-only" for="post-comment-input">发表评论</label>' +
        '<textarea class="cl-textarea post-comment-input" id="post-comment-input" rows="3" placeholder="友善评论，分享想法…" aria-describedby="post-comment-hint post-comment-error"></textarea>' +
        '<div class="post-comment-image" data-comment-image></div>' +
        '<p class="post-comment-error" id="post-comment-error" data-comment-error role="alert" hidden></p>' +
        '<div class="post-comment-toolbar">' +
          '<div class="post-comment-tools">' +
            '<div class="post-emoji-wrap">' +
              '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="toggle-emoji" aria-label="表情" aria-expanded="false" aria-controls="post-emoji-panel">☺ 表情</button>' +
              '<div class="post-emoji-panel" id="post-emoji-panel" data-emoji-panel aria-label="选择表情" hidden>' + emojiPanelHtml() + '</div>' +
            '</div>' +
            '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="choose-comment-image">' + icon('image') + '图片</button>' +
            '<input class="cl-sr-only" data-comment-file type="file" accept="image/*" tabindex="-1" aria-label="选择评论图片">' +
          '</div>' +
          '<span class="post-comment-count" data-comment-count-input>0/300</span>' +
          '<button type="submit" class="cl-btn cl-btn--primary cl-btn--sm" data-comment-submit disabled>发表评论</button>' +
        '</div>' +
        '<p class="post-comment-hint" id="post-comment-hint" data-comment-hint>Enter 换行，Ctrl/Cmd + Enter 发表；无图最多 300 字，带图最多 150 字。</p>' +
      '</form>';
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
      '<section class="post-comments-card" id="post-comments" aria-labelledby="post-comments-title">' +
        '<header class="post-comments-head"><h2 id="post-comments-title" tabindex="-1">评论</h2><span class="post-comments-count" data-comment-total>0</span></header>' +
        '<div data-slot="comment-composer">' + composerHtml() + '</div>' +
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

  function updateManagement(result) {
    var slot = state.stage.querySelector('[data-slot="edit-entry"]');
    if (!slot) return;
    var viewer = store.currentUser();
    var admin = !!(viewer && viewer.role === 'admin');
    var id = String(result.post.id || state.postId);
    var html = '';
    if (result.canEdit) {
      html += '<a class="cl-btn cl-btn--ghost cl-btn--sm post-detail-edit" href="publish.html?id=' + encodeURIComponent(id) + '">' + icon('edit') + '编辑</a>';
    }
    if (result.canDelete) {
      html += '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm cl-action--danger" data-action="delete-post" data-id="' + esc(id) + '" aria-label="删除动态">' + icon('trash') + '删除</button>';
    }
    if (admin && result.post.status === 'normal') {
      html += '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="take-down" data-id="' + esc(id) + '"' + (state.moderating ? ' disabled' : '') + '>下架</button>';
    } else if (admin && result.post.status === 'taken_down') {
      html += '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="restore-post" data-id="' + esc(id) + '"' + (state.moderating ? ' disabled' : '') + '>恢复</button>';
    }
    if (html) html = '<div class="post-detail-manage" aria-label="动态管理">' + html + '</div>';
    if (html === state.manageSignature) return;
    slot.innerHTML = html;
    state.manageSignature = html;
  }

  function commentPart(selector) {
    return state.stage ? state.stage.querySelector(selector) : null;
  }

  function setCommentError(message, kind) {
    var node = commentPart('[data-comment-error]');
    if (!node) return;
    node.textContent = message || '';
    node.hidden = !message;
    node.dataset.kind = message ? (kind || 'operation') : '';
  }

  function closeEmojiPanel(restoreFocus) {
    var panel = commentPart('[data-emoji-panel]');
    var toggle = commentPart('[data-post-act="toggle-emoji"]');
    if (!panel || !toggle) return;
    var wasOpen = !panel.hidden;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus && wasOpen && !toggle.disabled) toggle.focus();
  }

  function syncCommentImage() {
    var slot = commentPart('[data-comment-image]');
    if (!slot) return;
    var image = state.commentImage;
    if (!image) {
      slot.innerHTML = '';
      return;
    }
    var html = '<div class="post-comment-image-item" data-status="' + image.status + '">';
    if (image.status === 'ready' && safeImageSrc(image.src)) {
      html += '<img class="post-comment-image-preview" src="' + esc(safeImageSrc(image.src)) + '" alt="待发表评论图片">';
    }
    var status = image.status === 'compressing' ? '正在压缩图片…'
      : image.status === 'error' ? (image.error || '图片处理失败，请重试')
      : '图片已就绪';
    html += '<span class="post-comment-image-status" role="status">' + esc(status) + '</span>' +
      '<div class="post-comment-image-actions">' +
        (image.status === 'error' && image.file
          ? '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="retry-comment-image">重试</button>'
          : '') +
        '<button type="button" class="cl-icon-btn cl-action--danger" data-post-act="remove-comment-image" aria-label="移除评论图片">' + icon('close') + '</button>' +
      '</div></div>';
    slot.innerHTML = html;
  }

  function commentLimit() {
    return state.commentImage ? 150 : 300;
  }

  function syncComposerControls() {
    var result = state.latestResult;
    var form = commentPart('[data-comment-form]');
    var login = commentPart('[data-comment-login]');
    if (!result || !form || !login) return;
    var viewer = store.currentUser();
    var canComment = !!(viewer && result.canInteract);
    login.hidden = !!viewer || !result.canInteract;
    form.hidden = !canComment;
    var input = form.querySelector('#post-comment-input');
    var length = input.value.length;
    var limit = commentLimit();
    var over = length > limit;
    var readyImage = !!(state.commentImage && state.commentImage.status === 'ready' && state.commentImage.src);
    var pendingImage = !!(state.commentImage && !readyImage);
    var blank = !input.value.trim() && !readyImage;
    var locked = state.commentSubmitting;
    input.disabled = locked;
    form.setAttribute('aria-busy', locked ? 'true' : 'false');
    form.querySelectorAll('[data-post-act="toggle-emoji"], [data-post-act="choose-comment-image"], [data-emoji], [data-post-act="remove-comment-image"], [data-post-act="retry-comment-image"]').forEach(function (button) {
      button.disabled = locked;
    });
    var submit = form.querySelector('[data-comment-submit]');
    submit.disabled = locked || over || blank || pendingImage;
    submit.textContent = locked ? '发表中…' : '发表评论';
    var count = form.querySelector('[data-comment-count-input]');
    count.textContent = length + '/' + limit;
    count.classList.toggle('is-over', over);
    if (over) setCommentError('带图评论最多 150 字，无图评论最多 300 字，请删减后再发表。', 'limit');
    else {
      var error = form.querySelector('[data-comment-error]');
      if (error && error.dataset.kind === 'limit') setCommentError('');
    }
  }

  function clearComposerInput() {
    state.commentImageSeq++;
    state.commentImage = null;
    var input = commentPart('#post-comment-input');
    if (input) input.value = '';
    var file = commentPart('[data-comment-file]');
    if (file) file.value = '';
    closeEmojiPanel(false);
    setCommentError('');
    syncCommentImage();
    syncComposerControls();
  }

  function focusCommentsFallback() {
    var form = commentPart('[data-comment-form]');
    var input = commentPart('#post-comment-input');
    var target = form && !form.hidden && input && !input.disabled
      ? input
      : commentPart('#post-comments-title');
    if (target && target.isConnected) target.focus();
  }

  function handleAuthChange() {
    var viewer = store.currentUser();
    var nextId = viewer ? viewer.id : '';
    if (nextId === state.composerOwnerId) return;
    state.composerOwnerId = nextId;
    state.commentSubmitSeq++;
    state.commentSubmitting = false;
    state.deletingComments = Object.create(null);
    clearComposerInput();
    toast('登录状态已变化，未提交的评论已清空', 'error', 4000);
  }

  async function processCommentImage(file) {
    if (!file || state.commentSubmitting) return;
    var seq = ++state.commentImageSeq;
    state.commentImage = { status: 'compressing', src: '', file: file, error: '' };
    setCommentError('');
    syncCommentImage();
    syncComposerControls();
    try {
      var output = await compressImage(file, { maxSide: 1080, quality: 0.78 });
      if (seq !== state.commentImageSeq || !state.commentImage) return;
      if (output.src.length > MAX_COMMENT_IMAGE_LENGTH) {
        state.commentImage.status = 'error';
        state.commentImage.error = '压缩后的图片仍超过 1.5MB，请更换一张';
      } else {
        state.commentImage.status = 'ready';
        state.commentImage.src = output.src;
        state.commentImage.file = null;
      }
    } catch (error) {
      if (seq !== state.commentImageSeq || !state.commentImage) return;
      state.commentImage.status = 'error';
      state.commentImage.error = error && error.message || '图片压缩失败，请重试';
    }
    syncCommentImage();
    syncComposerControls();
  }

  function removeCommentImage() {
    if (state.commentSubmitting) return;
    state.commentImageSeq++;
    state.commentImage = null;
    setCommentError('');
    syncCommentImage();
    syncComposerControls();
    var choose = commentPart('[data-post-act="choose-comment-image"]');
    if (choose) choose.focus();
  }

  function insertEmoji(value) {
    var input = commentPart('#post-comment-input');
    if (!input || input.disabled) return;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    input.setRangeText(value, start, end, 'end');
    setCommentError('');
    syncComposerControls();
    input.focus();
  }

  async function submitComment() {
    if (state.commentSubmitting || !state.latestResult) return;
    var viewer = store.currentUser();
    if (!viewer) {
      requireLogin('登录后即可发表评论。', { next: currentNext() });
      return;
    }
    if (viewer.id !== state.composerOwnerId || !state.latestResult.canInteract) {
      handleAuthChange();
      scheduleReload(false);
      toast('页面状态已变化，请重新填写评论', 'error');
      return;
    }
    var input = commentPart('#post-comment-input');
    if (!input || !input.isConnected) return;
    var text = input.value;
    var limit = commentLimit();
    if (text.length > limit) {
      syncComposerControls();
      input.focus();
      return;
    }
    var readyImage = !!(state.commentImage && state.commentImage.status === 'ready' && state.commentImage.src);
    if (state.commentImage && !readyImage) {
      setCommentError('请等待图片处理完成，或重试、移除失败图片。');
      return;
    }
    if (!text.trim() && !readyImage) {
      setCommentError('请输入评论内容或选择一张图片。');
      input.focus();
      return;
    }

    var form = commentPart('[data-comment-form]');
    var focusInComposer = !!(form && form.contains(document.activeElement));
    var seq = ++state.commentSubmitSeq;
    var postId = state.postId;
    var image = readyImage ? state.commentImage.src : '';
    state.commentSubmitting = true;
    setCommentError('');
    syncComposerControls();
    var result = null;
    try {
      result = await store.addComment(postId, text, image, viewer.id);
    } catch {
      result = { ok: false, error: '评论失败，请稍后重试' };
    }
    if (seq !== state.commentSubmitSeq || !state.stage || !state.stage.isConnected) return;
    state.commentSubmitting = false;
    if (!result || !result.ok) {
      var current = store.currentUser();
      if (!current || current.id !== viewer.id || (result && result.error === '账号已变化，请重新提交')) {
        handleAuthChange();
        scheduleReload(false);
      } else {
        setCommentError(result && result.error || '评论失败，请稍后重试');
        syncComposerControls();
        toast(result && result.error || '评论失败，请稍后重试', 'error');
        if (focusInComposer || document.activeElement === document.body) focusCommentsFallback();
      }
      return;
    }
    clearComposerInput();
    toast('评论已发表', 'success');
    focusCommentsFallback();
  }

  function syncCommentDeleteButtons() {
    if (!state.stage) return;
    state.stage.querySelectorAll('[data-post-act="delete-comment"]').forEach(function (button) {
      var deleting = !!state.deletingComments[button.getAttribute('data-comment-id')];
      button.disabled = deleting;
      if (deleting) button.setAttribute('aria-busy', 'true');
      else button.removeAttribute('aria-busy');
    });
  }

  async function deleteComment(commentId) {
    if (!commentId || state.deletingComments[commentId]) return;
    var yes = await confirmDialog({
      title: '删除这条评论？',
      message: '删除后无法恢复。',
      confirmText: '删除',
      danger: true
    });
    if (!yes || state.deletingComments[commentId]) return;
    var postId = state.postId;
    state.deletingComments[commentId] = true;
    syncCommentDeleteButtons();
    var result = null;
    try {
      result = await store.deleteComment(postId, commentId);
    } catch {
      result = { ok: false, error: '删除失败，请稍后重试' };
    }
    delete state.deletingComments[commentId];
    if (!state.stage || !state.stage.isConnected) return;
    syncCommentDeleteButtons();
    if (!result || !result.ok) {
      toast(result && result.error || '删除失败，请稍后重试', 'error');
      if (document.activeElement === document.body) focusCommentsFallback();
      return;
    }
    toast('评论已删除', 'success');
    focusCommentsFallback();
  }

  function openTakeDown(id) {
    var viewer = store.currentUser();
    if (state.moderating || !viewer || viewer.role !== 'admin') return;
    modal({
      title: '下架这条动态？',
      bodyHtml: '<div class="cl-field"><label class="cl-label" for="post-takedown-reason">下架原因（必填，最多 60 字）</label>' +
        '<textarea class="cl-textarea" id="post-takedown-reason" rows="3" maxlength="60" required aria-describedby="post-takedown-error" placeholder="请说明下架原因"></textarea>' +
        '<p class="cl-field-error" id="post-takedown-error" role="alert" hidden></p></div>',
      actionsHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-act="cancel">取消</button>' +
        '<button type="button" class="cl-btn cl-btn--danger cl-btn--sm" data-act="confirm" disabled>确认下架</button>',
      onMount: function (el, close) {
        var input = el.querySelector('#post-takedown-reason');
        var error = el.querySelector('#post-takedown-error');
        var confirm = el.querySelector('[data-act="confirm"]');
        var cancel = el.querySelector('[data-act="cancel"]');
        function syncReason() {
          var empty = !input.value.trim();
          confirm.disabled = state.moderating || empty;
          error.hidden = !empty || !input.value;
          error.textContent = error.hidden ? '' : '请填写下架原因，不能只输入空白。';
        }
        input.addEventListener('input', syncReason);
        input.addEventListener('keydown', function (event) {
          if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.isComposing) return;
          event.preventDefault();
          if (!confirm.disabled) confirm.click();
        });
        cancel.addEventListener('click', function () { if (!state.moderating) close(); });
        confirm.addEventListener('click', async function () {
          var reason = input.value.trim();
          if (!reason || state.moderating) {
            syncReason();
            input.focus();
            return;
          }
          state.moderating = true;
          syncReason();
          input.disabled = true;
          cancel.disabled = true;
          confirm.textContent = '下架中…';
          var result = null;
          try {
            result = await store.takeDownPost(id, reason);
          } catch {
            result = { ok: false, error: '下架失败，请稍后重试' };
          }
          state.moderating = false;
          if (!result || !result.ok) {
            if (!el.isConnected) return;
            input.disabled = false;
            cancel.disabled = false;
            confirm.textContent = '确认下架';
            syncReason();
            error.textContent = result && result.error || '下架失败，请稍后重试';
            error.hidden = false;
            return;
          }
          if (el.isConnected) close(false);
          toast('动态已下架', 'success');
          scheduleReload(false);
          focusCommentsFallback();
        });
        syncReason();
      }
    });
  }

  async function restorePost(id) {
    var viewer = store.currentUser();
    if (state.moderating || !viewer || viewer.role !== 'admin') return;
    var yes = await confirmDialog({
      title: '恢复这条动态？',
      message: '恢复后动态将按原可见范围重新展示。',
      confirmText: '恢复'
    });
    if (!yes || state.moderating) return;
    state.moderating = true;
    var result = null;
    try {
      result = await store.restorePost(id);
    } catch {
      result = { ok: false, error: '恢复失败，请稍后重试' };
    }
    state.moderating = false;
    if (!result || !result.ok) {
      toast(result && result.error || '恢复失败，请稍后重试', 'error');
      return;
    }
    toast('动态已恢复', 'success');
    scheduleReload(false);
  }

  function renderDetail(result) {
    var wasMounted = state.hasContent;
    var active = wasMounted && state.stage.contains(document.activeElement) ? document.activeElement : null;
    if (!wasMounted) mountDetail(result);
    state.latestResult = result;
    var viewer = store.currentUser();
    var ownerId = viewer ? viewer.id : '';
    if (!wasMounted) state.composerOwnerId = ownerId;
    else if (ownerId !== state.composerOwnerId) handleAuthChange();
    var post = result.post;
    var images = validImages(post.images);
    var nextMeta = metaHtml(result, images);
    if (nextMeta !== state.metaSignature) {
      state.stage.querySelector('[data-slot="meta-body"]').innerHTML = nextMeta;
      state.metaSignature = nextMeta;
    }
    var lightboxWasOpen = false;
    if (!sameStrings(images, state.imageSignature)) {
      lightboxWasOpen = !!state.activeLightbox;
      if (lightboxWasOpen) closeLightbox();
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
    updateManagement(result);
    updateActions(result);
    syncComposerControls();
    syncCommentDeleteButtons();
    if (lightboxWasOpen || (active && (!active.isConnected || active.closest('[hidden]')))) focusCommentsFallback();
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
    if (code === 'POST_TAKEN_DOWN') {
      renderTakenDown();
      return;
    }
    if (code === 'POST_FORBIDDEN') {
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
      var emoji = target.closest('[data-emoji]');
      if (emoji && state.stage.contains(emoji)) {
        insertEmoji(emoji.getAttribute('data-emoji'));
        return;
      }
      var button = target.closest('[data-post-act]');
      if (!button || !state.stage.contains(button)) {
        if (!target.closest('.post-emoji-wrap')) closeEmojiPanel(false);
        return;
      }
      var action = button.getAttribute('data-post-act');
      if (action !== 'toggle-emoji' && !target.closest('.post-emoji-wrap')) closeEmojiPanel(false);
      if (action === 'retry') {
        if (state.initialized) scheduleReload(!state.hasContent);
        else void init().catch(renderLoadFailure);
      } else if (action === 'preview-image') {
        previewImage(button);
      } else if (action === 'jump-comments') {
        jumpToComments();
      } else if (action === 'login-comment') {
        requireLogin('登录后即可发表评论。', { next: currentNext() });
      } else if (action === 'toggle-emoji') {
        var panel = commentPart('[data-emoji-panel]');
        var open = panel.hidden;
        panel.hidden = !open;
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
      } else if (action === 'choose-comment-image') {
        var file = commentPart('[data-comment-file]');
        if (file) file.click();
      } else if (action === 'remove-comment-image') {
        removeCommentImage();
      } else if (action === 'retry-comment-image') {
        if (state.commentImage && state.commentImage.file) void processCommentImage(state.commentImage.file);
      } else if (action === 'delete-comment') {
        void deleteComment(button.getAttribute('data-comment-id'));
      } else if (action === 'take-down') {
        openTakeDown(button.getAttribute('data-id'));
      } else if (action === 'restore-post') {
        void restorePost(button.getAttribute('data-id'));
      }
    });

    state.stage.addEventListener('submit', function (event) {
      if (!event.target.matches('[data-comment-form]')) return;
      event.preventDefault();
      void submitComment();
    });

    state.stage.addEventListener('input', function (event) {
      if (!event.target.matches('#post-comment-input')) return;
      setCommentError('');
      syncComposerControls();
    });

    state.stage.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        var panel = commentPart('[data-emoji-panel]');
        if (panel && !panel.hidden) {
          event.preventDefault();
          closeEmojiPanel(true);
        }
        return;
      }
      if (!event.target.matches('#post-comment-input') || event.key !== 'Enter') return;
      if (event.isComposing || event.keyCode === 229 || (!event.ctrlKey && !event.metaKey)) return;
      event.preventDefault();
      void submitComment();
    });

    state.stage.addEventListener('change', function (event) {
      if (!event.target.matches('[data-comment-file]')) return;
      var file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (file) void processCommentImage(file);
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
    store.on('auth', function () {
      handleAuthChange();
      scheduleReload(false);
    });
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
