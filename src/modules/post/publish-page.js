/* ============================================================
   荔园圈 · 动态发布与编辑
   静态表单 DOM + 单一状态对象，输入时不整页重绘。
   ============================================================ */

import { store } from '../../core/index.js';
import { MAX_WORD_LEN, normalizeWordList } from '../../core/words.js';
import { mountShell } from '../../components/shell.js';
import { compressImage } from '../../components/image.js';
import { esc, safeImageSrc } from '../../components/format.js';
import { icon } from '../../components/icons.js';
import { toast, confirmDialog } from '../../components/overlay.js';
import { emptyState } from '../../components/post-card.js';

var MAX_CONTENT = 1000;
var MAX_IMAGES = 9;
var MAX_FILE_SIZE = 8 * 1024 * 1024;
var MAX_DATA_URL_LENGTH = 4 * 1024 * 1024;
var VALID_VISIBILITY = ['public', 'friends', 'private'];

var state = {
  initialized: false,
  initializing: false,
  loadingEdit: false,
  eventsBound: false,
  ownerId: '',
  postId: '',
  content: '',
  topics: [],
  visibility: 'public',
  images: [],
  coverId: '',
  imageSeq: 0,
  compressing: false,
  linkChecking: false,
  draggedId: '',
  submitting: false,
  accountChanged: false,
  published: false,
  storeBound: false,
  draftTimer: null,
  lastDiskFingerprint: '',
  lastSavedFingerprint: '',
  draftPaused: false,
  draftErrorNotified: false,
  baselineSignature: ''
};

function byId(id) {
  return document.getElementById(id);
}

function readyImages() {
  return state.images.filter(function (image) { return image.status === 'ready'; });
}

function currentPayload() {
  var images = readyImages();
  var coverIndex = images.findIndex(function (image) { return image.id === state.coverId; });
  return {
    content: state.content.trim(),
    images: images.map(function (image) { return { src: image.src, kind: image.kind }; }),
    topics: state.topics.slice(),
    visibility: state.visibility,
    coverIndex: coverIndex >= 0 ? coverIndex : 0
  };
}

function payloadSignature(payload) {
  return JSON.stringify(payload);
}

function normalizedDraft(raw) {
  var content = raw && typeof raw.content === 'string' ? raw.content : '';
  var visibility = raw && VALID_VISIBILITY.indexOf(raw.visibility) > -1 ? raw.visibility : 'public';
  var images = [];
  var rawImages = raw && Array.isArray(raw.images) ? raw.images : [];
  rawImages.forEach(function (image, rawIndex) {
    if (images.length >= MAX_IMAGES) return;
    var src = safeImageSrc(image && image.src);
    if (!src || src.length > MAX_DATA_URL_LENGTH) return;
    images.push({
      src: src,
      kind: image && image.kind === 'link' ? 'link' : 'upload',
      rawIndex: rawIndex
    });
  });
  var rawCoverIndex = raw && Number.isInteger(raw.coverIndex) ? raw.coverIndex : 0;
  var coverIndex = images.findIndex(function (image) { return image.rawIndex === rawCoverIndex; });
  return {
    content: content,
    images: images.map(function (image) { return { src: image.src, kind: image.kind }; }),
    coverIndex: coverIndex >= 0 ? coverIndex : 0,
    topics: normalizeWordList(raw && raw.topics, 5),
    visibility: visibility
  };
}

function draftFingerprint(raw) {
  var draft = normalizedDraft(raw);
  if (!draft.content && draft.visibility === 'public' && draft.topics.length === 0 && draft.images.length === 0) return '';
  return JSON.stringify(draft);
}

function currentDraft() {
  var payload = currentPayload();
  return normalizedDraft({
    content: state.content,
    images: payload.images,
    coverIndex: payload.coverIndex,
    topics: state.topics,
    visibility: state.visibility
  });
}

function pauseDraftSaving() {
  state.draftPaused = true;
  byId('publish-draft-notice').textContent = 'Another tab changed the draft, so autosave is paused on this page and will not overwrite it. Refresh the page to load the latest draft.';
  byId('publish-draft-notice').hidden = false;
  byId('publish-draft-status').textContent = 'Autosave paused';
  toast('Another tab changed the draft; autosave has been paused', 'error', 4000);
}

function flushDraft() {
  if (state.postId || !state.ownerId || state.published || state.accountChanged) return false;
  if (state.draftTimer !== null) {
    clearTimeout(state.draftTimer);
    state.draftTimer = null;
  }
  if (state.draftPaused) return false;
  var disk;
  try {
    disk = store.getDraft(state.ownerId);
  } catch {
    disk = null;
  }
  var diskFingerprint = draftFingerprint(disk);
  if (diskFingerprint !== state.lastDiskFingerprint) {
    pauseDraftSaving();
    return false;
  }
  var draft = Object.assign(currentDraft(), { updatedAt: Date.now() });
  var nextFingerprint = draftFingerprint(draft);
  if (!diskFingerprint && !nextFingerprint) {
    state.lastSavedFingerprint = '';
    return true;
  }
  if (nextFingerprint === state.lastDiskFingerprint) {
    state.lastSavedFingerprint = nextFingerprint;
    byId('publish-draft-status').textContent = 'Draft saved';
    return true;
  }
  if (!nextFingerprint) {
    store.clearDraft(state.ownerId);
    state.lastDiskFingerprint = '';
    state.lastSavedFingerprint = '';
    state.draftErrorNotified = false;
    byId('publish-draft-status').textContent = 'Draft is saved automatically as you type';
    return true;
  }
  var saved = false;
  try {
    saved = store.saveDraft(state.ownerId, draft) === true;
  } catch {
    saved = false;
  }
  if (saved) {
    state.lastDiskFingerprint = nextFingerprint;
    state.lastSavedFingerprint = nextFingerprint;
    state.draftErrorNotified = false;
    byId('publish-draft-status').textContent = 'Draft saved';
    return true;
  }
  if (draft.images.length > 0) {
    var fallbackDraft = {
      content: draft.content,
      topics: draft.topics,
      visibility: draft.visibility,
      images: [],
      coverIndex: 0,
      updatedAt: draft.updatedAt
    };
    var fallbackFingerprint = draftFingerprint(fallbackDraft);
    if (fallbackFingerprint) {
      var fallbackSaved = false;
      try {
        fallbackSaved = store.saveDraft(state.ownerId, fallbackDraft) === true;
      } catch {
        fallbackSaved = false;
      }
      if (fallbackSaved) {
        state.lastDiskFingerprint = fallbackFingerprint;
        state.lastSavedFingerprint = fallbackFingerprint;
        byId('publish-draft-status').textContent = 'Text draft saved; images were not saved because storage is full';
        if (!state.draftErrorNotified) {
          toast('Storage is full: only the text of the draft was saved, not the images', 'error');
          state.draftErrorNotified = true;
        }
        return true;
      }
    }
  }
  byId('publish-draft-status').textContent = 'Failed to save the draft';
  if (!state.draftErrorNotified) {
    toast('Failed to save the draft', 'error');
    state.draftErrorNotified = true;
  }
  return false;
}

function scheduleDraft() {
  if (state.postId || state.draftPaused || state.published || state.accountChanged) return;
  if (state.draftTimer !== null) clearTimeout(state.draftTimer);
  byId('publish-draft-status').textContent = 'Waiting to autosave…';
  state.draftTimer = setTimeout(flushDraft, 600);
}

function clearDraftAfterPublish() {
  if (state.postId) return;
  if (state.draftTimer !== null) {
    clearTimeout(state.draftTimer);
    state.draftTimer = null;
  }
  try {
    var diskFingerprint = draftFingerprint(store.getDraft(state.ownerId));
    if (diskFingerprint && diskFingerprint === state.lastSavedFingerprint) {
      store.clearDraft(state.ownerId);
    }
  } catch { /* 发布结果不受草稿清理影响 */ }
}

function lockForAccountChange() {
  if (state.draftTimer !== null) {
    clearTimeout(state.draftTimer);
    state.draftTimer = null;
  }
  state.content = '';
  state.topics = [];
  state.visibility = 'public';
  state.images = [];
  state.coverId = '';
  state.draggedId = '';
  state.linkChecking = false;
  state.baselineSignature = '';
  byId('publish-content').value = '';
  byId('publish-topic-input').value = '';
  byId('publish-link-input').value = '';
  setTopicMessage('');
  byId('publish-submit-error').hidden = true;
  byId('publish-reload-latest').hidden = true;
  byId('publish-draft-notice').hidden = true;
  setImageMessage('');
  showForm();
  syncAll();
  var notice = byId('publish-account-notice');
  notice.textContent = 'Your login status changed, so this page has been cleared. Refresh the page to continue publishing.';
  notice.hidden = false;
  byId('publish-draft-status').textContent = 'Draft saving stopped';
}

function handleAuthChange() {
  if (state.accountChanged) return;
  var current = store.currentUser();
  if (current && current.id === state.ownerId) return;
  flushDraft();
  state.accountChanged = true;
  lockForAccountChange();
  toast('Your login status changed; the page has been cleared', 'error', 4000);
}

function bindPageSync() {
  if (state.storeBound) return;
  state.storeBound = true;
  store.on('auth', handleAuthChange);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushDraft();
  });
  window.addEventListener('pagehide', flushDraft);
}

function hasPendingImages() {
  return state.images.some(function (image) { return image.status !== 'ready'; });
}

function canSubmit() {
  var payload = currentPayload();
  return !state.submitting && !state.accountChanged &&
    state.content.length <= MAX_CONTENT && state.images.length <= MAX_IMAGES &&
    !hasPendingImages() && !!(payload.content || payload.images.length);
}

function syncText() {
  byId('publish-count').textContent = state.content.length + '/' + MAX_CONTENT;
  byId('publish-count').classList.toggle('is-over', state.content.length > MAX_CONTENT);
  syncControls();
}

function setTopicMessage(message) {
  var node = byId('publish-topic-message');
  node.textContent = message || '';
  node.hidden = !message;
}

function syncTopics() {
  byId('publish-topic-count').textContent = state.topics.length + '/5';
  byId('publish-topics').innerHTML = state.topics.map(function (topic, index) {
    return '<span class="cl-chip cl-chip--topic pub-topic-chip">' +
      '<span>' + esc(topic) + '</span>' +
      '<button class="pub-topic-remove" type="button" data-topic-index="' + index + '" aria-label="Remove topic ' + esc(topic) + '">' + icon('close') + '</button>' +
    '</span>';
  }).join('');
  syncControls();
}

function addTopic() {
  if (state.submitting || state.accountChanged) return;
  var input = byId('publish-topic-input');
  var value = input.value.trim();
  if (!value) {
    setTopicMessage('Please enter a topic');
    input.focus();
    return;
  }
  if (/[\s,，、;；#＃]/.test(value)) {
    setTopicMessage('Topics cannot contain spaces, commas or #');
    input.focus();
    return;
  }
  if (Array.from(value).length > MAX_WORD_LEN) {
    setTopicMessage('Each topic must be at most 12 characters');
    input.focus();
    return;
  }
  if (state.topics.length >= 5) {
    setTopicMessage('You can add up to 5 topics');
    input.focus();
    return;
  }
  var key = value.toLowerCase();
  if (state.topics.some(function (topic) { return topic.toLowerCase() === key; })) {
    setTopicMessage('This topic has already been added');
    input.focus();
    return;
  }
  state.topics.push(value);
  input.value = '';
  setTopicMessage('');
  syncTopics();
  scheduleDraft();
  input.focus();
}

function removeTopic(index) {
  if (state.submitting || state.accountChanged) return;
  if (!Number.isInteger(index) || index < 0 || index >= state.topics.length) return;
  state.topics.splice(index, 1);
  setTopicMessage('');
  syncTopics();
  scheduleDraft();
  var buttons = byId('publish-topics').querySelectorAll('[data-topic-index]');
  if (buttons.length) buttons[Math.min(index, buttons.length - 1)].focus();
  else byId('publish-topic-input').focus();
}

function syncControls() {
  var locked = state.submitting || state.accountChanged;
  var submit = byId('publish-submit');
  submit.disabled = !canSubmit();
  submit.textContent = state.submitting
    ? (state.postId ? 'Saving…' : 'Publishing…')
    : (state.postId ? 'Save changes' : 'Publish');
  var atLimit = state.images.length >= MAX_IMAGES;
  byId('publish-content').disabled = locked;
  byId('publish-topic-input').disabled = locked;
  byId('publish-add-topic').disabled = locked;
  byId('publish-topics').querySelectorAll('[data-topic-index]').forEach(function (button) {
    button.disabled = locked;
  });
  document.querySelectorAll('input[name="visibility"]').forEach(function (radio) {
    radio.disabled = locked;
  });
  byId('publish-upload').disabled = locked || atLimit;
  byId('publish-files').disabled = locked || atLimit;
  byId('publish-add-link').disabled = locked || state.linkChecking || atLimit;
  byId('publish-link-input').disabled = locked || state.linkChecking || atLimit;
  byId('publish-reload-latest').disabled = locked;
  var items = Array.from(byId('publish-images').children);
  items.forEach(function (item, index) {
    item.querySelectorAll('[data-image-action]').forEach(function (button) {
      var action = button.dataset.imageAction;
      var atBoundary = (action === 'move-left' && index === 0) ||
        (action === 'move-right' && index === items.length - 1);
      button.disabled = locked || atBoundary;
    });
  });
  byId('publish-image-count').textContent = state.images.length + '/' + MAX_IMAGES;
}

function ensureCover() {
  var images = readyImages();
  if (!images.length) {
    state.coverId = '';
    return;
  }
  if (!images.some(function (image) { return image.id === state.coverId; })) {
    state.coverId = images[0].id;
  }
}

function imageById(id) {
  return state.images.find(function (image) { return image.id === id; });
}

function imageStatusText(image) {
  if (image.status === 'queued') return image.kind === 'link' ? 'Waiting to check the link' : 'Waiting to compress';
  if (image.status === 'compressing') return image.kind === 'link' ? 'Checking the image link…' : 'Compressing image…';
  if (image.status === 'error') return image.error || 'Image processing failed; retry or remove it';
  return image.kind === 'link' ? 'Linked image ready' : 'Image compressed';
}

function imageItemHtml(image, index) {
  var number = index + 1;
  var ready = image.status === 'ready';
  var src = ready ? safeImageSrc(image.src) : '';
  var preview = src
    ? '<img src="' + esc(src) + '" alt="Image ' + number + ' to publish">'
    : '<span>' + (image.status === 'error' ? 'Image processing failed' : 'Preparing image') + '</span>';
  var cover = ready && image.id === state.coverId
    ? '<span class="pub-image-cover">Cover</span>'
    : '';
  var coverButton = ready && image.id !== state.coverId
    ? '<button type="button" data-image-action="cover" aria-label="Set image ' + number + ' as the cover">Set as cover</button>'
    : '';
  var retry = image.status === 'error' && (image.file || image.sourceUrl)
    ? '<button type="button" data-image-action="retry" aria-label="Retry image ' + number + '">Retry</button>'
    : '';
  return '<li class="pub-image-item" draggable="true" data-image-id="' + image.id + '" data-status="' + image.status + '">' +
    '<div class="pub-image-preview">' + preview +
      '<button class="pub-image-remove" type="button" data-image-action="remove" aria-label="Remove image ' + number + '">' + icon('close') + '</button>' + cover +
    '</div>' +
    '<p class="pub-image-status' + (image.status === 'error' ? ' is-error' : '') + '">' + esc(imageStatusText(image)) + '</p>' +
    '<div class="pub-image-actions">' +
      '<button type="button" data-image-action="move-left" aria-label="Move image ' + number + ' forward"' + (index === 0 ? ' disabled' : '') + '>Move forward</button>' +
      '<button type="button" data-image-action="move-right" aria-label="Move image ' + number + ' backward"' + (index === state.images.length - 1 ? ' disabled' : '') + '>Move backward</button>' +
      coverButton + retry +
    '</div>' +
  '</li>';
}

function syncImages(focusTarget) {
  if (!focusTarget && document.activeElement instanceof Element) {
    var activeItem = document.activeElement.closest('[data-image-id]');
    var activeAction = document.activeElement.closest('[data-image-action]');
    if (activeItem && activeAction) {
      focusTarget = { id: activeItem.dataset.imageId, action: activeAction.dataset.imageAction };
    }
  }
  ensureCover();
  var list = byId('publish-images');
  list.innerHTML = state.images.map(imageItemHtml).join('');
  list.dataset.count = String(state.images.length);
  byId('publish-images-empty').hidden = state.images.length > 0;
  syncControls();
  if (focusTarget) {
    var selector = focusTarget.id
      ? '[data-image-id="' + focusTarget.id + '"] [data-image-action="' + focusTarget.action + '"]'
      : '#' + focusTarget.action;
    var focus = document.querySelector(selector);
    if ((!focus || focus.disabled) && focusTarget.id) {
      focus = document.querySelector('[data-image-id="' + focusTarget.id + '"] [data-image-action="remove"]');
    }
    if (focus && !focus.disabled) focus.focus();
  }
}

function nextImageId() {
  state.imageSeq += 1;
  return 'publish-image-' + state.imageSeq;
}

async function processUploadQueue() {
  if (state.compressing) return;
  state.compressing = true;
  var image = state.images.find(function (item) { return item.kind === 'upload' && item.status === 'queued'; });
  while (image) {
    image.status = 'compressing';
    image.error = '';
    syncImages();
    try {
      var output = await compressImage(image.file, { maxSide: 1080, quality: 0.78 });
      var current = imageById(image.id);
      if (current) {
        if (output.src.length > MAX_DATA_URL_LENGTH) {
          current.status = 'error';
          current.error = 'The compressed image is still over 4MB; please choose another one';
        } else {
          current.status = 'ready';
          current.src = output.src;
          current.file = null;
          scheduleDraft();
        }
      }
    } catch (error) {
      var failed = imageById(image.id);
      if (failed) {
        failed.status = 'error';
        failed.error = error && error.message || 'Image compression failed, please try again';
      }
    }
    if (imageById(image.id)) syncImages();
    image = state.images.find(function (item) { return item.kind === 'upload' && item.status === 'queued'; });
  }
  state.compressing = false;
  syncImages();
}

function loadLinkImage(image) {
  image.status = 'compressing';
  image.error = '';
  syncImages();
  var probe = new Image();
  probe.onload = function () {
    var current = imageById(image.id);
    if (!current) return;
    current.status = 'ready';
    current.src = image.sourceUrl;
    syncImages();
    scheduleDraft();
  };
  probe.onerror = function () {
    var current = imageById(image.id);
    if (!current) return;
    current.status = 'error';
    current.error = 'The image link could not be loaded; check the address and try again';
    syncImages();
  };
  probe.src = image.sourceUrl;
}

function addFiles(files) {
  if (state.submitting || state.accountChanged) return;
  var remaining = MAX_IMAGES - state.images.length;
  var accepted = files.slice(0, Math.max(0, remaining));
  var ignored = files.length - accepted.length;
  if (ignored > 0) toast('Up to 9 images are allowed; ' + ignored + ' were ignored', 'error');
  accepted.forEach(function (file) {
    if (!file.type || file.type.indexOf('image/') !== 0) {
      toast('Please choose an image file', 'error');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      toast('Image is too large; please choose one under 8MB', 'error');
      return;
    }
    state.images.push({
      id: nextImageId(), kind: 'upload', status: 'queued', src: '', file: file,
      sourceUrl: '', error: ''
    });
  });
  setImageMessage('');
  syncImages();
  void processUploadQueue();
}

function validLink(raw) {
  var value = String(raw || '').trim();
  if (!value) return { error: 'Please enter an image link' };
  if (/\s|\\|[\u0000-\u001f\u007f]/.test(value)) {
    return { error: 'The image link cannot contain spaces, backslashes or control characters' };
  }
  try {
    var url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { error: 'Only http or https image links are supported' };
    }
    return { url: url.href };
  } catch {
    return { error: 'Please enter a valid http(s) image link' };
  }
}

function addLink() {
  if (state.submitting || state.accountChanged || state.linkChecking) return;
  if (state.images.length >= MAX_IMAGES) {
    toast('You can add up to 9 images', 'error');
    return;
  }
  var input = byId('publish-link-input');
  var checked = validLink(input.value);
  if (checked.error) {
    setImageMessage(checked.error);
    input.focus();
    return;
  }
  state.linkChecking = true;
  setImageMessage('Checking the image link…');
  syncControls();
  var probe = new Image();
  probe.onload = function () {
    state.linkChecking = false;
    if (state.accountChanged) return;
    if (state.images.length >= MAX_IMAGES) {
      setImageMessage('Up to 9 images are allowed; this link was not added');
      syncControls();
      return;
    }
    state.images.push({
      id: nextImageId(), kind: 'link', status: 'ready', src: checked.url, file: null,
      sourceUrl: checked.url, error: ''
    });
    input.value = '';
    setImageMessage('');
    syncImages();
    scheduleDraft();
  };
  probe.onerror = function () {
    state.linkChecking = false;
    if (state.accountChanged) return;
    setImageMessage('The image link could not be loaded; check the address and try again');
    syncControls();
  };
  probe.src = checked.url;
}

function retryImage(image) {
  image.status = 'queued';
  image.error = '';
  if (image.kind === 'upload') void processUploadQueue();
  else loadLinkImage(image);
}

function moveImage(image, offset, action) {
  var index = state.images.indexOf(image);
  var next = index + offset;
  if (index < 0 || next < 0 || next >= state.images.length) return;
  state.images.splice(index, 1);
  state.images.splice(next, 0, image);
  syncImages({ id: image.id, action: action });
  scheduleDraft();
}

function handleImageAction(button) {
  if (state.submitting || state.accountChanged) return;
  var item = button.closest('[data-image-id]');
  var image = item && imageById(item.dataset.imageId);
  if (!image) return;
  var action = button.dataset.imageAction;
  if (action === 'remove') {
    var index = state.images.indexOf(image);
    state.images.splice(index, 1);
    var next = state.images[index] || state.images[index - 1];
    syncImages(next ? { id: next.id, action: 'remove' } : { id: '', action: 'publish-upload' });
    scheduleDraft();
  } else if (action === 'move-left') {
    moveImage(image, -1, action);
  } else if (action === 'move-right') {
    moveImage(image, 1, action);
  } else if (action === 'cover') {
    state.coverId = image.id;
    syncImages({ id: image.id, action: 'cover' });
    scheduleDraft();
  } else if (action === 'retry') {
    retryImage(image);
    syncImages({ id: image.id, action: 'retry' });
  }
}

function syncAll() {
  byId('publish-content').value = state.content;
  var radios = document.querySelectorAll('input[name="visibility"]');
  radios.forEach(function (radio) { radio.checked = radio.value === state.visibility; });
  syncText();
  syncTopics();
  syncImages();
}

function showStage(html) {
  byId('publish-form').hidden = true;
  byId('pub-stage').innerHTML = html;
}

function showForm() {
  byId('pub-stage').innerHTML = '';
  byId('publish-form').hidden = false;
}

function homeAction() {
  return '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="index.html">Back to home</a>';
}

function retryAction() {
  return '<button class="cl-btn cl-btn--primary cl-btn--sm" type="button" data-pub-action="retry">Retry</button>';
}

function renderLoadFailure(message) {
  showStage(emptyState({
    title: 'Failed to load the editor',
    desc: message || 'The publish page cannot be prepared right now. Please try again later.',
    actionHtml: '<div class="pub-empty-actions">' + retryAction() + homeAction() + '</div>'
  }));
}

function renderInvalidEdit() {
  showStage(emptyState({
    title: 'Invalid post link',
    desc: 'This edit link is missing a valid post ID.',
    actionHtml: homeAction()
  }));
}

function setImageMessage(message) {
  var node = byId('publish-image-message');
  node.textContent = message || '';
  node.hidden = !message;
}

function editLoadingHtml() {
  return '<div class="pub-card pub-loading" role="status">' +
    '<span class="cl-sr-only">Loading post</span>' +
    '<div class="cl-skeleton cl-skel-line" style="width:42%"></div>' +
    '<div class="cl-skeleton cl-skel-img"></div>' +
    '<div class="cl-skeleton cl-skel-line" style="width:68%"></div></div>';
}

function detailAction() {
  return '<a class="cl-btn cl-btn--ghost cl-btn--sm" href="post.html?id=' + encodeURIComponent(state.postId) + '">Back to post</a>';
}

function renderEditFailure(result) {
  var code = result && result.code;
  var title = code === 'POST_NOT_FOUND' ? 'This post does not exist or has been deleted'
    : code === 'POST_TAKEN_DOWN' ? 'Taken-down posts cannot be edited'
    : code === 'POST_FORBIDDEN' ? 'You cannot edit this post'
    : 'Failed to load the post';
  var desc = code === 'POST_NOT_FOUND' ? 'Go back to the home page and choose a post again.'
    : code === 'POST_TAKEN_DOWN' ? 'Taken-down posts can only be reviewed by administrators; the author cannot keep editing.'
    : code === 'POST_FORBIDDEN' ? 'This post may be visible only to the author and mutual followers.'
    : result && result.error || 'This post cannot be read right now. Please try again later.';
  showStage(emptyState({
    title: title,
    desc: desc,
    actionHtml: '<div class="pub-empty-actions">' + retryAction() + detailAction() + homeAction() + '</div>'
  }));
}

function renderEditDenied() {
  showStage(emptyState({
    title: 'You cannot edit this post',
    desc: 'You can only edit posts you published that are still live.',
    actionHtml: '<div class="pub-empty-actions">' + detailAction() + homeAction() + '</div>'
  }));
}

async function loadEdit() {
  if (state.accountChanged || !state.postId || state.loadingEdit) return;
  state.loadingEdit = true;
  showStage(editLoadingHtml());
  var result = null;
  try {
    result = await store.getPost(state.postId);
  } catch {
    result = null;
  }
  state.loadingEdit = false;
  if (state.accountChanged) return;
  if (!result || !result.ok || !result.post) {
    renderEditFailure(result);
    return;
  }
  if (!result.canEdit) {
    renderEditDenied();
    return;
  }

  var post = result.post;
  state.content = String(post.content || '');
  state.topics = normalizeWordList(post.topics, 5);
  state.visibility = VALID_VISIBILITY.indexOf(post.visibility) > -1 ? post.visibility : 'public';
  state.images = (Array.isArray(post.images) ? post.images : []).map(function (image) {
    var src = safeImageSrc(image && image.src);
    return {
      id: nextImageId(),
      kind: image && image.kind === 'link' ? 'link' : 'upload',
      status: src ? 'ready' : 'error',
      src: src,
      file: null,
      sourceUrl: image && image.kind === 'link' ? src : '',
      error: src ? '' : 'The original image URL is invalid; remove it before saving'
    };
  });
  var coverIndex = Number(post.coverIndex);
  var cover = state.images[Number.isInteger(coverIndex) ? coverIndex : 0] || state.images[0];
  state.coverId = cover ? cover.id : '';
  ensureCover();
  state.baselineSignature = payloadSignature(currentPayload());
  state.draftPaused = false;
  byId('publish-draft-notice').hidden = true;
  byId('publish-submit-error').hidden = true;
  byId('publish-reload-latest').hidden = true;
  byId('publish-title').textContent = 'Edit post';
  byId('publish-subtitle').textContent = 'Edit the text, images, topics or visibility.';
  byId('publish-draft-status').textContent = 'Drafts are not autosaved in edit mode';
  byId('publish-back').textContent = 'Back to post';
  byId('publish-back').href = 'post.html?id=' + encodeURIComponent(state.postId);
  byId('publish-cancel').href = 'post.html?id=' + encodeURIComponent(state.postId);
  document.title = 'Edit post · Liyuan Circle';
  showForm();
  syncAll();
}

function showSubmitFailure(message) {
  toast(message, 'error');
  if (!state.postId) return;
  byId('publish-submit-error-text').textContent = message + '. Your changes are still kept on this page.';
  byId('publish-submit-error').hidden = false;
  byId('publish-reload-latest').hidden = false;
}

async function submitPost() {
  if (state.submitting) return;
  if (state.accountChanged) {
    toast('Your login status changed; refresh the page to continue', 'error');
    return;
  }
  var current = store.currentUser();
  if (!current || current.id !== state.ownerId) {
    handleAuthChange();
    return;
  }
  if (!canSubmit()) {
    if (hasPendingImages()) toast('Please wait for images to finish processing, and retry or remove any failed ones', 'error');
    else toast('Write something or add at least one image', 'error');
    return;
  }
  if (state.postId && payloadSignature(currentPayload()) === state.baselineSignature) {
    location.replace('post.html?id=' + encodeURIComponent(state.postId));
    return;
  }

  state.submitting = true;
  syncControls();
  if (!state.postId) flushDraft();
  var payload = currentPayload();
  var result = null;
  try {
    result = state.postId
      ? await store.updatePost(state.postId, payload)
      : await store.createPost(Object.assign({}, payload, { expectedAuthorId: current.id }));
  } catch {
    result = { ok: false, error: state.postId ? 'Save failed, please try again later' : 'Publishing failed, please try again later' };
  }

  state.submitting = false;
  if (state.accountChanged) {
    lockForAccountChange();
    toast('Your login status changed; the page has been cleared', 'error', 4000);
    return;
  }
  if (!result || !result.ok || !result.post) {
    syncControls();
    showSubmitFailure(result && result.error || 'Something went wrong, please try again later');
    return;
  }

  state.published = true;
  clearDraftAfterPublish();
  location.replace('post.html?id=' + encodeURIComponent(result.post.id));
}

function bindEvents() {
  if (state.eventsBound) return;
  state.eventsBound = true;

  byId('pub-stage').addEventListener('click', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-pub-action="retry"]')) {
      if (state.accountChanged) return;
      if (state.initialized && state.postId) void loadEdit();
      else void init();
    }
  });

  byId('publish-content').addEventListener('input', function (event) {
    state.content = event.target.value;
    syncText();
    scheduleDraft();
  });

  byId('publish-add-topic').addEventListener('click', addTopic);
  byId('publish-topic-input').addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    addTopic();
  });
  byId('publish-topics').addEventListener('click', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    var button = target.closest('[data-topic-index]');
    if (button) removeTopic(Number(button.dataset.topicIndex));
  });

  document.querySelectorAll('input[name="visibility"]').forEach(function (radio) {
    radio.addEventListener('change', function () {
      if (!radio.checked) return;
      state.visibility = radio.value;
      syncControls();
      scheduleDraft();
    });
  });

  byId('publish-upload').addEventListener('click', function () {
    byId('publish-files').click();
  });

  byId('publish-files').addEventListener('change', function (event) {
    var files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length) addFiles(files);
  });

  byId('publish-add-link').addEventListener('click', addLink);
  byId('publish-link-input').addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    addLink();
  });

  byId('publish-images').addEventListener('click', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    var button = target.closest('[data-image-action]');
    if (button) handleImageAction(button);
  });

  byId('publish-images').addEventListener('dragstart', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    var item = target.closest('[data-image-id]');
    if (state.submitting || state.accountChanged || !item || target.closest('[data-image-action]')) {
      event.preventDefault();
      return;
    }
    state.draggedId = item.dataset.imageId;
    item.classList.add('is-dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', state.draggedId);
    }
  });

  byId('publish-images').addEventListener('dragover', function (event) {
    if (state.draggedId) event.preventDefault();
  });

  byId('publish-images').addEventListener('drop', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    var item = target.closest('[data-image-id]');
    var dragged = imageById(state.draggedId);
    if (state.submitting || state.accountChanged || !item || !dragged) return;
    event.preventDefault();
    var from = state.images.indexOf(dragged);
    var targetImage = imageById(item.dataset.imageId);
    var to = state.images.indexOf(targetImage);
    if (from < 0 || to < 0 || from === to) return;
    state.images.splice(from, 1);
    state.images.splice(to, 0, dragged);
    state.draggedId = '';
    syncImages({ id: dragged.id, action: 'remove' });
    scheduleDraft();
  });

  byId('publish-images').addEventListener('dragend', function () {
    state.draggedId = '';
    document.querySelectorAll('.pub-image-item.is-dragging').forEach(function (item) {
      item.classList.remove('is-dragging');
    });
  });

  byId('publish-reload-latest').addEventListener('click', async function () {
    var yes = await confirmDialog({
      title: 'Reload the latest content?',
      message: 'Unsaved changes on this page will be overwritten by the latest post content.',
      confirmText: 'Reload',
      danger: true
    });
    if (yes) await loadEdit();
  });

  byId('publish-form').addEventListener('submit', function (event) {
    event.preventDefault();
    void submitPost();
  });
}

async function init() {
  if (state.initializing || state.initialized) return;
  state.initializing = true;
  bindEvents();
  try {
    await store.ready();
  } catch {
    state.initializing = false;
    renderLoadFailure('Data storage is temporarily unavailable, please try again.');
    return;
  }

  var shell = mountShell({ active: 'publish' });
  if (!shell.canAccess) {
    state.initializing = false;
    return;
  }
  state.ownerId = shell.user.id;
  state.initialized = true;
  state.initializing = false;
  bindPageSync();

  var ids = new URLSearchParams(location.search).getAll('id');
  state.postId = ids.length === 1 && ids[0].trim() ? ids[0].trim() : '';
  if (ids.length) {
    if (!state.postId) {
      renderInvalidEdit();
      return;
    }
    await loadEdit();
    return;
  }

  var draft = null;
  try {
    draft = store.getDraft(state.ownerId);
  } catch {
    draft = null;
  }
  state.lastDiskFingerprint = draftFingerprint(draft);
  state.lastSavedFingerprint = state.lastDiskFingerprint;
  var restored = normalizedDraft(draft);
  state.content = restored.content;
  state.topics = restored.topics;
  state.visibility = restored.visibility;
  state.images = restored.images.map(function (image) {
    return {
      id: nextImageId(),
      kind: image.kind,
      status: 'ready',
      src: image.src,
      file: null,
      sourceUrl: image.kind === 'link' ? image.src : '',
      error: ''
    };
  });
  state.coverId = state.images[restored.coverIndex]?.id || state.images[0]?.id || '';
  byId('publish-draft-status').textContent = state.lastDiskFingerprint ? 'Local draft restored' : 'Draft is saved automatically as you type';
  document.title = 'Publish a post · Liyuan Circle';
  showForm();
  syncAll();
}

function boot() {
  init().catch(function () { renderLoadFailure(); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
