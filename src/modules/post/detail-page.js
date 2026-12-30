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

  var DEFAULT_TITLE = 'Post details · Liyuan Circle';
  var MAX_COMMENT_IMAGE_LENGTH = 1.5 * 1024 * 1024;
  var EMOJIS = [
    { value: '😀', label: 'Grin' }, { value: '😂', label: 'Laugh' },
    { value: '🥰', label: 'Love' }, { value: '😍', label: 'Adore' },
    { value: '🤔', label: 'Thinking' }, { value: '😭', label: 'Cry' },
    { value: '👍', label: 'Thumbs up' }, { value: '👏', label: 'Clap' },
    { value: '🎉', label: 'Celebrate' }, { value: '❤️', label: 'Heart' },
    { value: '🌟', label: 'Star' }, { value: '🐱', label: 'Cat' }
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
    return '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">Back to home</a>';
  }

  function retryAction() {
    return '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" data-post-act="retry">Retry</button>';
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
      '<span class="cl-sr-only">Loading post</span>' + skeletonCards(1) + '</div>';
  }

  function renderEmpty(opts) {
    closeLightbox();
    resetDetail();
    document.title = DEFAULT_TITLE;
    state.stage.innerHTML = emptyState(opts);
  }

  function renderInvalid() {
    renderEmpty({
      title: 'Invalid post link',
      desc: 'This link is missing a valid post ID. Go back to the home page and choose a post again.',
      actionHtml: '<div class="post-empty-actions">' + homeAction() + '</div>'
    });
  }

  function renderLoadFailure() {
    renderEmpty({
      title: 'Failed to load',
      desc: 'This post cannot be read right now. Please try again later.',
      actionHtml: '<div class="post-empty-actions">' + retryAction() + homeAction() + '</div>'
    });
  }

  function renderTakenDown() {
    renderEmpty({
      title: 'Post taken down',
      desc: 'This post has been taken down by an administrator and is not available.',
      actionHtml: '<div class="post-empty-actions">' + homeAction() + '</div>'
    });
  }

  function renderForbidden() {
    var actions = '';
    if (!store.currentUser()) {
      actions += '<a class="cl-btn cl-btn--primary cl-btn--sm" href="' + esc(loginHref(currentNext())) + '">Go to login</a>';
    }
    actions += homeAction();
    renderEmpty({
      title: 'No permission to view',
      desc: 'This post is visible only to the author and mutual followers.',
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
        '<div class="cl-post-who"><span class="cl-post-name">Unknown user</span>' +
        '<div class="cl-post-meta">' + metaHtml + '</div></div></div>';
    }
    var id = author.id || authorId || '';
    var name = String(author.nickname || 'Unknown user');
    var href = viewer && authorId && viewer.id === authorId
      ? 'profile.html'
      : id ? 'user.html?id=' + encodeURIComponent(id) : '';
    var avatarHtml = avatar(author, size);
    var avatarPart = href
      ? '<a class="cl-post-avatar-link" href="' + href + '" aria-label="View the profile of ' + esc(name) + '">' + avatarHtml + '</a>'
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
    var visibility = post.visibility === 'friends' ? 'Friends only' : post.visibility === 'private' ? 'Only me' : '';
    if (visibility) time += '<span class="cl-vis-chip">' + icon('lock') + visibility + '</span>';
    if (created && updated && updated.getTime() - created.getTime() > 5000) {
      time += '<span class="cl-dot">Edited</span>';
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
      return '<button type="button" class="post-image-btn" data-post-act="preview-image" data-src="' + esc(src) + '" aria-label="View image ' + number + ' full size">' +
        '<img src="' + esc(src) + '" alt="Post image ' + number + '" loading="lazy"></button>';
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
    var name = String(comment.author && comment.author.nickname || 'Comment ' + (index + 1));
    var deleting = !!state.deletingComments[comment.id];
    var remove = canDeleteComment(post, comment, viewer)
      ? '<button type="button" class="cl-icon-btn cl-action--danger post-comment-delete" data-post-act="delete-comment" data-comment-id="' + esc(comment.id) + '" aria-label="Delete the comment by ' + esc(name) + '" title="Delete comment"' + (deleting ? ' disabled aria-busy="true"' : '') + '>' + icon('trash') + '</button>'
      : '';
    return '<article class="post-comment" data-comment-id="' + esc(comment.id) + '">' +
      '<header class="cl-post-head post-comment-head">' +
        authorBlock(comment.author, comment.authorId, 'sm', time, viewer) + remove +
      '</header>' +
      (content ? '<p class="post-comment-body">' + esc(content) + '</p>' : '') +
      (image
        ? '<button type="button" class="post-comment-image-btn" data-post-act="preview-image" data-src="' + esc(image) + '" aria-label="View comment image full size">' +
          '<img src="' + esc(image) + '" alt="Comment image" loading="lazy"></button>'
        : '') +
      '</article>';
  }

  function commentsHtml(post) {
    var comments = Array.isArray(post.comments) ? post.comments : [];
    if (!comments.length) return '<div class="post-comments-empty">No comments yet</div>';
    var viewer = store.currentUser();
    return comments.map(function (comment, index) {
      return commentHtml(post, comment, index, viewer);
    }).join('');
  }

  function emojiPanelHtml() {
    return EMOJIS.map(function (emoji) {
      return '<button type="button" class="post-emoji-option" data-emoji="' + emoji.value + '" aria-label="Insert ' + emoji.label + '">' + emoji.value + '</button>';
    }).join('');
  }

  function composerHtml() {
    return '<div class="post-comment-login" data-comment-login hidden>' +
        '<p>Log in to join the discussion and share your thoughts.</p>' +
        '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="login-comment">Log in to comment</button>' +
      '</div>' +
      '<form class="post-comment-composer" data-comment-form novalidate hidden>' +
        '<label class="cl-sr-only" for="post-comment-input">Post a comment</label>' +
        '<textarea class="cl-textarea post-comment-input" id="post-comment-input" rows="3" placeholder="Be kind and share your thoughts…" aria-describedby="post-comment-hint post-comment-error"></textarea>' +
        '<div class="post-comment-image" data-comment-image></div>' +
        '<p class="post-comment-error" id="post-comment-error" data-comment-error role="alert" hidden></p>' +
        '<div class="post-comment-toolbar">' +
          '<div class="post-comment-tools">' +
            '<div class="post-emoji-wrap">' +
              '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="toggle-emoji" aria-label="Emoji" aria-expanded="false" aria-controls="post-emoji-panel">☺ Emoji</button>' +
              '<div class="post-emoji-panel" id="post-emoji-panel" data-emoji-panel aria-label="Choose an emoji" hidden>' + emojiPanelHtml() + '</div>' +
            '</div>' +
            '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="choose-comment-image">' + icon('image') + 'Image</button>' +
            '<input class="cl-sr-only" data-comment-file type="file" accept="image/*" tabindex="-1" aria-label="Choose a comment image">' +
          '</div>' +
          '<span class="post-comment-count" data-comment-count-input>0/300</span>' +
          '<button type="submit" class="cl-btn cl-btn--primary cl-btn--sm" data-comment-submit disabled>Post comment</button>' +
        '</div>' +
        '<p class="post-comment-hint" id="post-comment-hint" data-comment-hint>Enter for a new line, Ctrl/Cmd + Enter to post; up to 300 characters without an image, 150 with one.</p>' +
      '</form>';
  }

  function mountDetail(result) {
    var id = esc(result.post.id || state.postId);
    state.stage.innerHTML =
      '<div data-slot="notice"></div>' +
      '<article class="post-detail-card" aria-label="Post content">' +
        '<div data-slot="meta-body"></div>' +
        '<div data-slot="edit-entry"></div>' +
        '<div data-slot="images"></div>' +
        '<footer class="post-detail-actions" data-slot="actions">' +
          '<div class="post-action-group" data-action-group="interactive" hidden>' +
            '<button type="button" class="cl-action cl-action--like" data-action="like" data-id="' + id + '" aria-pressed="false" aria-label="Like">' + icon('heart') + '<span data-like-count>0</span></button>' +
            '<button type="button" class="cl-action" data-post-act="jump-comments" aria-label="View comments">' + icon('comment') + '<span data-comment-count>0</span></button>' +
            '<button type="button" class="cl-action cl-action--fav" data-action="favorite" data-id="' + id + '" aria-pressed="false" aria-label="Favorite">' + icon('bookmark') + '<span data-fav-count>0</span></button>' +
            '<button type="button" class="cl-action post-action--repost" data-action="repost" data-id="' + id + '" aria-pressed="false" aria-label="Repost">' + icon('repost') + '<span data-repost-count>0</span></button>' +
          '</div>' +
          '<div class="post-action-group" data-action-group="readonly" hidden>' +
            '<span class="post-readonly-stat">' + icon('heart') + '<span class="cl-sr-only">Likes</span><span data-like-count>0</span></span>' +
            '<button type="button" class="cl-action" data-post-act="jump-comments" aria-label="View comments">' + icon('comment') + '<span data-comment-count>0</span></button>' +
            '<span class="post-readonly-stat">' + icon('bookmark') + '<span class="cl-sr-only">Favorites</span><span data-fav-count>0</span></span>' +
            '<span class="post-readonly-stat">' + icon('repost') + '<span class="cl-sr-only">Reposts</span><span data-repost-count>0</span></span>' +
          '</div>' +
        '</footer>' +
      '</article>' +
      '<section class="post-comments-card" id="post-comments" aria-labelledby="post-comments-title">' +
        '<header class="post-comments-head"><h2 id="post-comments-title" tabindex="-1">Comments</h2><span class="post-comments-count" data-comment-total>0</span></header>' +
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
      '<strong>Taken down</strong><span class="post-notice-message">Reason: ' + esc(post.takedownReason || 'Not specified') + '</span></div>';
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
      html += '<a class="cl-btn cl-btn--ghost cl-btn--sm post-detail-edit" href="publish.html?id=' + encodeURIComponent(id) + '">' + icon('edit') + 'Edit</a>';
    }
    if (result.canDelete) {
      html += '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm cl-action--danger" data-action="delete-post" data-id="' + esc(id) + '" aria-label="Delete post">' + icon('trash') + 'Delete</button>';
    }
    if (admin && result.post.status === 'normal') {
      html += '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="take-down" data-id="' + esc(id) + '"' + (state.moderating ? ' disabled' : '') + '>Take down</button>';
    } else if (admin && result.post.status === 'taken_down') {
      html += '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="restore-post" data-id="' + esc(id) + '"' + (state.moderating ? ' disabled' : '') + '>Restore</button>';
    }
    if (html) html = '<div class="post-detail-manage" aria-label="Post management">' + html + '</div>';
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
      html += '<img class="post-comment-image-preview" src="' + esc(safeImageSrc(image.src)) + '" alt="Comment image to post">';
    }
    var status = image.status === 'compressing' ? 'Compressing image…'
      : image.status === 'error' ? (image.error || 'Image processing failed, please try again')
      : 'Image ready';
    html += '<span class="post-comment-image-status" role="status">' + esc(status) + '</span>' +
      '<div class="post-comment-image-actions">' +
        (image.status === 'error' && image.file
          ? '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-post-act="retry-comment-image">Retry</button>'
          : '') +
        '<button type="button" class="cl-icon-btn cl-action--danger" data-post-act="remove-comment-image" aria-label="Remove comment image">' + icon('close') + '</button>' +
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
    submit.textContent = locked ? 'Posting…' : 'Post comment';
    var count = form.querySelector('[data-comment-count-input]');
    count.textContent = length + '/' + limit;
    count.classList.toggle('is-over', over);
    if (over) setCommentError('Comments with an image can have up to 150 characters, and without one up to 300. Please shorten it before posting.', 'limit');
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
    toast('Your login status changed; the unsent comment has been cleared', 'error', 4000);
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
        state.commentImage.error = 'The compressed image is still over 1.5MB; please choose another one';
      } else {
        state.commentImage.status = 'ready';
        state.commentImage.src = output.src;
        state.commentImage.file = null;
      }
    } catch (error) {
      if (seq !== state.commentImageSeq || !state.commentImage) return;
      state.commentImage.status = 'error';
      state.commentImage.error = error && error.message || 'Image compression failed, please try again';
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
      requireLogin('Log in to post comments.', { next: currentNext() });
      return;
    }
    if (viewer.id !== state.composerOwnerId || !state.latestResult.canInteract) {
      handleAuthChange();
      scheduleReload(false);
      toast('The page state changed; please write your comment again', 'error');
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
      setCommentError('Please wait for the image to finish processing, or retry or remove the failed image.');
      return;
    }
    if (!text.trim() && !readyImage) {
      setCommentError('Write a comment or choose an image.');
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
      result = { ok: false, error: 'Failed to post the comment, please try again later' };
    }
    if (seq !== state.commentSubmitSeq || !state.stage || !state.stage.isConnected) return;
    state.commentSubmitting = false;
    if (!result || !result.ok) {
      var current = store.currentUser();
      if (!current || current.id !== viewer.id || (result && result.error === 'Your account changed, please submit again')) {
        handleAuthChange();
        scheduleReload(false);
      } else {
        setCommentError(result && result.error || 'Failed to post the comment, please try again later');
        syncComposerControls();
        toast(result && result.error || 'Failed to post the comment, please try again later', 'error');
        if (focusInComposer || document.activeElement === document.body) focusCommentsFallback();
      }
      return;
    }
    clearComposerInput();
    toast('Comment posted', 'success');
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
      title: 'Delete this comment?',
      message: 'This cannot be undone.',
      confirmText: 'Delete',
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
      result = { ok: false, error: 'Failed to delete, please try again later' };
    }
    delete state.deletingComments[commentId];
    if (!state.stage || !state.stage.isConnected) return;
    syncCommentDeleteButtons();
    if (!result || !result.ok) {
      toast(result && result.error || 'Failed to delete, please try again later', 'error');
      if (document.activeElement === document.body) focusCommentsFallback();
      return;
    }
    toast('Comment deleted', 'success');
    focusCommentsFallback();
  }

  function openTakeDown(id) {
    var viewer = store.currentUser();
    if (state.moderating || !viewer || viewer.role !== 'admin') return;
    modal({
      title: 'Take down this post?',
      bodyHtml: '<div class="cl-field"><label class="cl-label" for="post-takedown-reason">Reason (required, up to 60 characters)</label>' +
        '<textarea class="cl-textarea" id="post-takedown-reason" rows="3" maxlength="60" required aria-describedby="post-takedown-error" placeholder="Explain why this post is being taken down"></textarea>' +
        '<p class="cl-field-error" id="post-takedown-error" role="alert" hidden></p></div>',
      actionsHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-act="cancel">Cancel</button>' +
        '<button type="button" class="cl-btn cl-btn--danger cl-btn--sm" data-act="confirm" disabled>Confirm take-down</button>',
      onMount: function (el, close) {
        var input = el.querySelector('#post-takedown-reason');
        var error = el.querySelector('#post-takedown-error');
        var confirm = el.querySelector('[data-act="confirm"]');
        var cancel = el.querySelector('[data-act="cancel"]');
        function syncReason() {
          var empty = !input.value.trim();
          confirm.disabled = state.moderating || empty;
          error.hidden = !empty || !input.value;
          error.textContent = error.hidden ? '' : 'Enter a take-down reason; spaces alone are not accepted.';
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
          confirm.textContent = 'Taking down…';
          var result = null;
          try {
            result = await store.takeDownPost(id, reason);
          } catch {
            result = { ok: false, error: 'Failed to take down the post, please try again later' };
          }
          state.moderating = false;
          if (!result || !result.ok) {
            if (!el.isConnected) return;
            input.disabled = false;
            cancel.disabled = false;
            confirm.textContent = 'Confirm take-down';
            syncReason();
            error.textContent = result && result.error || 'Failed to take down the post, please try again later';
            error.hidden = false;
            return;
          }
          if (el.isConnected) close(false);
          toast('Post taken down', 'success');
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
      title: 'Restore this post?',
      message: 'Once restored, the post will be shown again under its original visibility.',
      confirmText: 'Restore'
    });
    if (!yes || state.moderating) return;
    state.moderating = true;
    var result = null;
    try {
      result = await store.restorePost(id);
    } catch {
      result = { ok: false, error: 'Failed to restore the post, please try again later' };
    }
    state.moderating = false;
    if (!result || !result.ok) {
      toast(result && result.error || 'Failed to restore the post, please try again later', 'error');
      return;
    }
    toast('Post restored', 'success');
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
    document.title = 'Posts by ' + String(author && author.nickname || 'Unknown user') + ' · Liyuan Circle';
  }

  function renderRefreshFailure() {
    updateNotice('<div class="post-notice post-notice--error" role="alert">' +
      '<span class="post-notice-message">Refresh failed; showing the content loaded last time.</span>' + retryAction() + '</div>');
  }

  function handleFailure(result) {
    var code = result && result.code;
    if (code === 'POST_NOT_FOUND') {
      renderEmpty({
        title: 'This post does not exist or has been deleted',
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
    var alt = image ? image.getAttribute('alt') || 'Image preview' : 'Image preview';
    var lightbox;
    lightbox = modal({
      title: 'View image',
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
        requireLogin('Log in to post comments.', { next: currentNext() });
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
