/* ============================================================
   荔园圈 · 用户系统脚本（src/modules/auth/page.js）
   负责人：何宇迪（B）｜ login.html / register.html / forgot.html 共用
   功能：
     - login   ：表单校验、密码可见切换、记住我、冻结倒计时、next 安全回跳、已登录跳首页
     - register：实时校验、密码强度、确认密码、头像 1:1 裁剪、兴趣标签、注册即登录
     - forgot  ：学号校验 → 重置密码 → 成功引导回登录页
   数据接口：store.register / login / resetPasswordByStudentId（src/core/index.js）
   ============================================================ */

import { store } from '../../core/index.js';
import { sanitizeNext, loginHref } from '../../components/routing.js';
import { toast, modal } from '../../components/overlay.js';
import { compressImage } from '../../components/image.js';
import { mountShell } from '../../components/shell.js';
import {
  validateStudentId, validatePassword, validateNicknameFormat,
  MAX_TAGS, parseTags, validateTagList
} from './rules.js';

const TAG_SUGGESTIONS = ['Photography', 'Citywalk', 'Music', 'Sports', 'Reading', 'Food', 'Movies', 'Travel', 'Study', 'Pets', 'Gaming', 'Handmade'];

const AGREEMENTS = {
  user: {
    title: 'User Agreement',
    html: '<div class="auth-agree-doc">'
      + '<p>Welcome to Liyuan Circle. This platform is a course project demo for Web-Based Programming and does not provide real social services. By registering you confirm that you have read and agree to the following terms:</p>'
      + '<h4>1. Accounts and identity</h4>'
      + '<p>Please register with your own or a demo student ID. Your account is for your own use only and you must not impersonate others. Keep your password safe; you are responsible for any loss caused by poor safekeeping.</p>'
      + '<h4>2. Content rules</h4>'
      + '<p>Do not post illegal, infringing, harassing, false or inappropriate content. Administrators may take down offending posts and temporarily or permanently ban offending accounts.</p>'
      + '<h4>3. Data and demo notice</h4>'
      + '<p>This is a pure front-end course demo. All data is stored only in this browser and is never uploaded to a server; it does not constitute any service commitment. Local content is deleted when you clear site data or reset the demo data.</p>'
      + '</div>'
  },
  privacy: {
    title: 'Privacy Notice',
    html: '<div class="auth-agree-doc">'
      + '<p>We care about your privacy. This platform has no server; the following only covers data stored locally in this browser:</p>'
      + '<h4>1. What is stored locally</h4>'
      + '<p>Registration and use store the following in your browser: student ID, nickname, avatar, bio, interest tags, posts and interaction records. Avatars are compressed, cropped 1:1 and stored locally as base64 for display only.</p>'
      + '<h4>2. How it is stored</h4>'
      + '<p>Data is stored in the browser\'s IndexedDB and Web Storage. When "Remember me" is ticked, the session goes to localStorage (valid for 7 days); otherwise it goes to sessionStorage and expires when the tab is closed.</p>'
      + '<h4>3. What is not collected</h4>'
      + '<p>This platform does not collect phone numbers, email addresses, location, contacts or other sensitive information, and never sends local data to any third party.</p>'
      + '<h4>4. How to delete it</h4>'
      + '<p>Clear your browser site data, or have an administrator run "Reset demo data" in the Admin Console, to delete all local data. Password recovery is a course demo feature and does not offer SMS or email verification.</p>'
      + '</div>'
  }
};

/* ---------------- 通用工具 ---------------- */
function $(id) {
  return document.getElementById(id);
}

function fieldEl(form, name) {
  return form.querySelector('.cl-field[data-field="' + name + '"]');
}

function setFieldError(form, name, msg) {
  const field = fieldEl(form, name);
  if (!field) return;
  const err = field.querySelector('.cl-field-error');
  const input = field.querySelector('.cl-input, .cl-textarea');
  field.classList.toggle('is-invalid', !!msg);
  if (err) {
    err.textContent = msg || '';
    err.hidden = !msg;
  }
  if (input) {
    if (msg) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function clearAllErrors(form) {
  const fields = form.querySelectorAll('.cl-field[data-field]');
  for (let i = 0; i < fields.length; i++) {
    setFieldError(form, fields[i].getAttribute('data-field'), '');
  }
}

function setAlert(el, msg, type) {
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.className = 'auth-alert auth-alert--' + (type || 'error');
  el.textContent = msg;
  if (type === 'error') {
    el.classList.remove('is-shake');
    void el.offsetWidth;
    el.classList.add('is-shake');
  }
}

function setLoading(btn, loading, loadingText) {
  if (!btn) return;
  if (loading) {
    if (!btn.dataset.originalText) btn.dataset.originalText = btn.textContent;
    btn.textContent = loadingText || 'Working…';
    btn.disabled = true;
  } else {
    if (btn.dataset.originalText) btn.textContent = btn.dataset.originalText;
    btn.disabled = false;
  }
}

/* 通用：用户协议 / 隐私说明弹窗（注册页与登录页共用） */
function openAgreementModal(type, options) {
  const doc = AGREEMENTS[type];
  if (!doc) return;
  const opts = options || {};
  const acceptText = opts.acceptText || (opts.onAccept ? 'Agree and continue' : 'Got it');
  modal({
    title: doc.title,
    bodyHtml: doc.html,
    actionsHtml: '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-modal-close>Close</button>'
      + '<button type="button" class="cl-btn cl-btn--primary cl-btn--sm" id="agree-accept">' + acceptText + '</button>',
    onMount: function (wrap, close) {
      const accept = wrap.querySelector('#agree-accept');
      if (accept) {
        accept.addEventListener('click', function () {
          if (typeof opts.onAccept === 'function') opts.onAccept();
          close();
        });
      }
    }
  });
}

/* 通用：密码框大写锁定提示 */
function bindCapsHint(input) {
  if (!input) return;
  const anchor = input.closest('.auth-input-wrap') || input;
  const hint = document.createElement('p');
  hint.className = 'auth-caps';
  hint.hidden = true;
  hint.setAttribute('aria-live', 'polite');
  hint.textContent = 'Caps Lock is on';
  anchor.insertAdjacentElement('afterend', hint);
  function update(e) {
    if (!e || typeof e.getModifierState !== 'function') return;
    hint.hidden = !e.getModifierState('CapsLock');
  }
  input.addEventListener('keydown', update);
  input.addEventListener('keyup', update);
  input.addEventListener('blur', function () { hint.hidden = true; });
}

/* ---------------- 校验规则（与数据层共用 ./rules.js） ---------------- */
function findTagIndex(tags, value) {
  const key = String(value || '').toLowerCase();
  return tags.findIndex(function (tag) { return tag.toLowerCase() === key; });
}

function validateConfirm(password, confirmValue) {
  const v = String(confirmValue || '');
  if (!v) return 'Please re-enter your password';
  if (v !== String(password || '')) return 'The two passwords do not match';
  return '';
}

function passwordStrength(value) {
  const v = String(value || '');
  if (!v) return { level: '', label: '' };
  if (validatePassword(v)) return { level: 'weak', label: 'Weak' };
  let score = 0;
  if (v.length >= 6) score++;
  if (v.length >= 10) score++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;
  if (v.length >= 14) score++;
  if (score >= 4) return { level: 'strong', label: 'Strong' };
  if (score >= 2) return { level: 'medium', label: 'Medium' };
  return { level: 'weak', label: 'Weak' };
}

function currentAuthNext() {
  try {
    return sanitizeNext(new URLSearchParams(location.search).get('next'));
  } catch {
    return '';
  }
}

function syncAuthLinks(next) {
  next = sanitizeNext(next);
  if (next === 'index.html') next = '';
  const links = document.querySelectorAll('.auth-card a[href]');
  for (let i = 0; i < links.length; i++) {
    const href = links[i].getAttribute('href');
    if (href === 'login.html') links[i].href = next ? loginHref(next) : 'login.html';
    else if (href === 'register.html') links[i].href = next ? 'register.html?next=' + encodeURIComponent(next) : 'register.html';
    else if (href === 'forgot.html') links[i].href = next ? 'forgot.html?next=' + encodeURIComponent(next) : 'forgot.html';
  }
}

function bindPasswordToggle(btnId, inputId) {
  const btn = $(btnId);
  const input = $(inputId);
  if (!btn || !input) return;
  btn.addEventListener('click', function () {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });
}

function attachLiveValidation(input, form, name, validateFn) {
  let touched = false;
  function run(showEmpty) {
    let msg = validateFn(input.value);
    if (!showEmpty && !input.value && !touched) msg = '';
    setFieldError(form, name, msg);
    return !msg;
  }
  input.addEventListener('blur', function () {
    touched = true;
    run(true);
  });
  input.addEventListener('input', function () {
    if (touched || input.value) run(true);
    else setFieldError(form, name, '');
  });
  return {
    validate: function () {
      touched = true;
      return run(true);
    },
    reset: function () {
      touched = false;
      setFieldError(form, name, '');
    }
  };
}

/* ============================================================
   登录页
   ============================================================ */
function initLogin() {
  const form = $('login-form');
  if (!form) return;
  const alertEl = $('login-alert');
  const sid = $('login-student-id');
  const pwd = $('login-password');
  const remember = $('login-remember');
  const submit = $('login-submit');
  const forgotLink = $('login-forgot-link');
  let lockTimer = null;

  bindPasswordToggle('login-eye', 'login-password');
  bindCapsHint(pwd);

  /* 登录页协议与隐私说明入口 */
  const loginAgreeBtns = form.querySelectorAll('[data-agreement]');
  for (let i = 0; i < loginAgreeBtns.length; i++) {
    loginAgreeBtns[i].addEventListener('click', function () {
      openAgreementModal(this.getAttribute('data-agreement'));
    });
  }

  function syncForgotHref() {
    if (!forgotLink) return;
    const v = sid.value.trim();
    const next = currentAuthNext();
    const params = [];
    if (v) params.push('studentId=' + encodeURIComponent(v));
    if (next && next !== 'index.html') params.push('next=' + encodeURIComponent(next));
    forgotLink.href = 'forgot.html' + (params.length ? '?' + params.join('&') : '');
  }
  sid.addEventListener('input', syncForgotHref);
  syncForgotHref();

  function checkSid(showEmpty) {
    const msg = validateStudentId(sid.value, false);
    if (!showEmpty && !sid.value) {
      setFieldError(form, 'studentId', '');
      return false;
    }
    setFieldError(form, 'studentId', msg);
    return !msg;
  }
  function checkPwd(showEmpty) {
    if (!pwd.value) {
      setFieldError(form, 'password', showEmpty ? 'Please enter your password' : '');
      return false;
    }
    setFieldError(form, 'password', '');
    return true;
  }

  sid.addEventListener('blur', function () { checkSid(true); });
  sid.addEventListener('input', function () {
    if (sid.value || fieldEl(form, 'studentId').classList.contains('is-invalid')) checkSid(true);
    if (alertEl && !alertEl.hidden && alertEl.dataset.locked !== '1') setAlert(alertEl, '');
  });
  pwd.addEventListener('blur', function () { if (pwd.value || fieldEl(form, 'password').classList.contains('is-invalid')) checkPwd(true); });
  pwd.addEventListener('input', function () {
    if (fieldEl(form, 'password').classList.contains('is-invalid')) checkPwd(true);
  });

  /* 演示账号快速填入 */
  const demoBtns = document.querySelectorAll('[data-demo-student]');
  for (let i = 0; i < demoBtns.length; i++) {
    demoBtns[i].addEventListener('click', function () {
      sid.value = this.getAttribute('data-demo-student') || '';
      pwd.value = this.getAttribute('data-demo-pass') || '';
      remember.checked = false;
      clearAllErrors(form);
      setAlert(alertEl, '');
      syncForgotHref();
      pwd.focus();
    });
  }

  function stopLockTimer() {
    if (lockTimer) {
      clearInterval(lockTimer);
      lockTimer = null;
    }
  }

  function startLockCountdown(until) {
    stopLockTimer();
    function tick() {
      const remain = until - Date.now();
      if (remain <= 0) {
        stopLockTimer();
        delete alertEl.dataset.locked;
        alertEl.hidden = false;
        alertEl.className = 'auth-alert auth-alert--success';
        alertEl.textContent = 'The lock has been lifted — you can log in again';
        submit.disabled = false;
        submit.textContent = 'Log in';
        return;
      }
      const totalSec = Math.ceil(remain / 1000);
      const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const ss = String(totalSec % 60).padStart(2, '0');
      alertEl.dataset.locked = '1';
      alertEl.hidden = false;
      alertEl.className = 'auth-alert auth-alert--error';
      alertEl.textContent = 'Too many failed attempts. The account is locked — please try again in ' + mm + ':' + ss;
      submit.disabled = true;
      submit.textContent = 'Account frozen (' + mm + ':' + ss + ')';
    }
    tick();
    lockTimer = setInterval(tick, 250);
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (alertEl.dataset.locked === '1') return;
    setAlert(alertEl, '');
    const okSid = checkSid(true);
    const okPwd = checkPwd(true);
    if (!okSid || !okPwd) {
      (okSid ? pwd : sid).focus();
      return;
    }
    setLoading(submit, true, 'Logging in…');
    try {
      const res = await store.login({
        studentId: sid.value.trim(),
        password: pwd.value,
        remember: remember.checked
      });
      if (res && res.ok) {
        stopLockTimer();
        setAlert(alertEl, 'Logged in — redirecting…', 'success');
        submit.textContent = 'Logged in';
        const target = currentAuthNext() || 'index.html';
        setTimeout(function () { location.replace(target); }, 280);
        return;
      }
      setLoading(submit, false);
      const msg = (res && res.error) || 'Login failed, please try again later';
      if (res && res.lockedUntil) {
        startLockCountdown(res.lockedUntil);
        return;
      }
      if (res && res.banned) {
        setAlert(alertEl, msg, 'error');
        return;
      }
      setAlert(alertEl, msg, 'error');
      if (msg.indexOf('Incorrect student ID or password') > -1) {
        setFieldError(form, 'password', msg);
        pwd.select();
      }
    } catch (err) {
      setLoading(submit, false);
      setAlert(alertEl, 'Login failed, please try again later', 'error');
      console.error('[auth] login failed', err);
    }
  });
}

/* ============================================================
   注册页
   ============================================================ */
function initRegister() {
  const form = $('register-form');
  if (!form) return;
  const alertEl = $('register-alert');
  const sid = $('reg-student-id');
  const nick = $('reg-nickname');
  const pwd = $('reg-password');
  const confirm = $('reg-confirm');
  const bio = $('reg-bio');
  const submit = $('register-submit');

  bindPasswordToggle('reg-eye', 'reg-password');
  bindPasswordToggle('reg-confirm-eye', 'reg-confirm');
  bindCapsHint(pwd);
  bindCapsHint(confirm);

  /* ---------------- 用户协议 / 隐私说明 ---------------- */
  const agree = $('reg-agree');
  function openAgreement(type) {
    openAgreementModal(type, {
      onAccept: function () {
        if (agree) {
          agree.checked = true;
          setFieldError(form, 'agree', '');
        }
      }
    });
  }
  const agreementBtns = document.querySelectorAll('[data-agreement]');
  for (let i = 0; i < agreementBtns.length; i++) {
    agreementBtns[i].addEventListener('click', function () {
      openAgreement(this.getAttribute('data-agreement'));
    });
  }
  if (agree) {
    agree.addEventListener('change', function () {
      if (agree.checked) setFieldError(form, 'agree', '');
    });
  }

  const vSid = attachLiveValidation(sid, form, 'studentId', function (v) { return validateStudentId(v, true); });
  const vNick = attachLiveValidation(nick, form, 'nickname', validateNicknameFormat);
  const vPwd = attachLiveValidation(pwd, form, 'password', validatePassword);
  const vConfirm = attachLiveValidation(confirm, form, 'confirmPassword', function (v) { return validateConfirm(pwd.value, v); });
  const vBio = attachLiveValidation(bio, form, 'bio', function (v) {
    return String(v || '').trim().length > 120 ? 'Bio must be at most 120 characters' : '';
  });

  /* 密码强度与确认密码联动 */
  const strengthBox = $('pwd-strength');
  const strengthText = $('pwd-strength-text');
  function updateStrength() {
    const st = passwordStrength(pwd.value);
    if (!st.level) {
      strengthBox.hidden = true;
      strengthBox.className = 'auth-strength';
      return;
    }
    strengthBox.hidden = false;
    strengthBox.className = 'auth-strength is-' + st.level;
    strengthText.textContent = 'Password strength: ' + st.label;
  }
  pwd.addEventListener('input', function () {
    updateStrength();
    if (confirm.value) setFieldError(form, 'confirmPassword', validateConfirm(pwd.value, confirm.value));
  });

  /* 个性签名字数 */
  const bioCount = $('bio-count');
  bio.addEventListener('input', function () {
    bioCount.textContent = bio.value.length + '/120';
  });

  /* ---------------- 兴趣标签 ---------------- */
  let tags = [];
  const selectedWrap = $('selected-tags');
  const suggestWrap = $('tag-suggest');
  const tagInput = $('tag-input');
  const tagAdd = $('tag-add');
  const tagCount = $('tag-count');

  function showTagError(msg) {
    setFieldError(form, 'tags', msg);
  }

  function renderTags() {
    selectedWrap.textContent = '';
    tags.forEach(function (t) {
      const chip = document.createElement('span');
      chip.className = 'auth-tag';
      chip.setAttribute('role', 'listitem');
      const label = document.createElement('span');
      label.textContent = '#' + t;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.setAttribute('aria-label', 'Remove tag ' + t);
      rm.textContent = '×';
      rm.addEventListener('click', function () { removeTag(t); });
      chip.appendChild(label);
      chip.appendChild(rm);
      selectedWrap.appendChild(chip);
    });
    tagCount.textContent = tags.length + '/' + MAX_TAGS;
    const btns = suggestWrap.querySelectorAll('.auth-tag-suggest-btn');
    for (let i = 0; i < btns.length; i++) {
      const on = findTagIndex(tags, btns[i].getAttribute('data-tag')) > -1;
      btns[i].classList.toggle('is-selected', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function addTag(raw) {
    const parsed = parseTags(raw);
    if (!parsed.length) {
      showTagError('Please enter a tag');
      return false;
    }
    const candidate = tags.slice();
    for (const tag of parsed) {
      if (findTagIndex(candidate, tag) > -1) {
        showTagError('This tag has already been added');
        return false;
      }
      candidate.push(tag);
    }
    const error = validateTagList(candidate);
    if (error) {
      showTagError(error);
      return false;
    }
    tags = candidate;
    showTagError('');
    renderTags();
    return true;
  }

  function removeTag(t) {
    const key = String(t).toLowerCase();
    tags = tags.filter(function (x) { return x.toLowerCase() !== key; });
    showTagError('');
    renderTags();
  }

  TAG_SUGGESTIONS.forEach(function (t) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'auth-tag-suggest-btn';
    b.setAttribute('data-tag', t);
    b.setAttribute('aria-pressed', 'false');
    b.textContent = t;
    b.addEventListener('click', function () {
      const index = findTagIndex(tags, t);
      if (index > -1) removeTag(tags[index]);
      else addTag(t);
    });
    suggestWrap.appendChild(b);
  });

  tagAdd.addEventListener('click', function () {
    if (addTag(tagInput.value)) tagInput.value = '';
  });
  tagInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (addTag(tagInput.value)) tagInput.value = '';
    }
  });
  tagInput.addEventListener('input', function () {
    if (fieldEl(form, 'tags').classList.contains('is-invalid')) showTagError('');
  });
  renderTags();

  /* ---------------- 头像上传与 1:1 裁剪 ---------------- */
  let avatarData = '';
  let lastCrop = null;
  const preview = $('avatar-preview');
  const fileInput = $('avatar-file');
  const removeBtn = $('avatar-remove');
  const recropBtn = $('avatar-recrop');
  const cropEl = $('avatar-crop');
  const cropCanvas = $('crop-canvas');
  const cropCtx = cropCanvas ? cropCanvas.getContext('2d') : null;
  const zoomInput = $('crop-zoom');
  const CROP_SIZE = 288;
  const AVATAR_OUT = 256;
  const cropState = { img: null, zoom: 1, offX: 0, offY: 0, dragging: false, startX: 0, startY: 0, startOffX: 0, startOffY: 0 };

  function setAvatarPreview(src) {
    preview.textContent = '';
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = 'Avatar preview';
      preview.appendChild(img);
      removeBtn.hidden = false;
      if (recropBtn) recropBtn.hidden = false;
    } else {
      preview.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
      removeBtn.hidden = true;
      if (recropBtn) recropBtn.hidden = true;
    }
  }

  function clampOffsets() {
    const img = cropState.img;
    if (!img) return;
    const base = Math.max(CROP_SIZE / img.naturalWidth, CROP_SIZE / img.naturalHeight);
    const scale = base * cropState.zoom;
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    const maxX = Math.max(0, (w - CROP_SIZE) / 2);
    const maxY = Math.max(0, (h - CROP_SIZE) / 2);
    cropState.offX = Math.max(-maxX, Math.min(maxX, cropState.offX));
    cropState.offY = Math.max(-maxY, Math.min(maxY, cropState.offY));
  }

  function cropGeometry(img, size) {
    const base = Math.max(CROP_SIZE / img.naturalWidth, CROP_SIZE / img.naturalHeight);
    const scale = base * cropState.zoom;
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    const x = (CROP_SIZE - w) / 2 + cropState.offX;
    const y = (CROP_SIZE - h) / 2 + cropState.offY;
    const f = size / CROP_SIZE;
    return { x: x * f, y: y * f, w: w * f, h: h * f };
  }

  function drawCrop() {
    const img = cropState.img;
    if (!img || !cropCtx) return;
    clampOffsets();
    cropCtx.fillStyle = '#ffffff';
    cropCtx.fillRect(0, 0, CROP_SIZE, CROP_SIZE);
    const g = cropGeometry(img, CROP_SIZE);
    cropCtx.drawImage(img, g.x, g.y, g.w, g.h);
  }

  function openCrop(src, restore) {
    const img = new Image();
    img.onload = function () {
      cropState.img = img;
      cropState.src = src;
      if (!restore) {
        cropState.zoom = 1;
        cropState.offX = 0;
        cropState.offY = 0;
        zoomInput.value = '1';
      }
      drawCrop();
      cropEl.hidden = false;
      const confirmBtn = $('crop-confirm');
      if (confirmBtn) confirmBtn.focus();
    };
    img.onerror = function () { toast('Could not parse the image, please choose another one', 'error'); };
    img.src = src;
  }

  function closeCrop() {
    cropEl.hidden = true;
    cropState.img = null;
    cropState.dragging = false;
  }

  fileInput.addEventListener('change', async function () {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (!file.type || file.type.indexOf('image/') !== 0) {
      toast('Please choose an image file', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('Image is too large; please choose one under 8MB', 'error');
      return;
    }
    try {
      const out = await compressImage(file, { maxSide: 640, quality: 0.9 });
      lastCrop = { src: out.src, zoom: 1, offX: 0, offY: 0 };
      openCrop(out.src);
    } catch (err) {
      toast((err && err.message) || 'Image processing failed, please try again', 'error');
    }
  });

  removeBtn.addEventListener('click', function () {
    avatarData = '';
    lastCrop = null;
    setAvatarPreview('');
  });

  if (recropBtn) {
    recropBtn.addEventListener('click', function () {
      if (!lastCrop) return;
      cropState.zoom = lastCrop.zoom;
      cropState.offX = lastCrop.offX;
      cropState.offY = lastCrop.offY;
      zoomInput.value = String(lastCrop.zoom);
      openCrop(lastCrop.src, true);
    });
  }

  zoomInput.addEventListener('input', function () {
    cropState.zoom = parseFloat(zoomInput.value) || 1;
    drawCrop();
  });

  cropCanvas.addEventListener('pointerdown', function (e) {
    if (!cropState.img) return;
    cropState.dragging = true;
    cropState.startX = e.clientX;
    cropState.startY = e.clientY;
    cropState.startOffX = cropState.offX;
    cropState.startOffY = cropState.offY;
    try { cropCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  cropCanvas.addEventListener('pointermove', function (e) {
    if (!cropState.dragging) return;
    const rect = cropCanvas.getBoundingClientRect();
    const factor = rect.width ? CROP_SIZE / rect.width : 1;
    cropState.offX = cropState.startOffX + (e.clientX - cropState.startX) * factor;
    cropState.offY = cropState.startOffY + (e.clientY - cropState.startY) * factor;
    drawCrop();
  });
  function endDrag(e) {
    if (!cropState.dragging) return;
    cropState.dragging = false;
    try { cropCanvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  }
  cropCanvas.addEventListener('pointerup', endDrag);
  cropCanvas.addEventListener('pointercancel', endDrag);

  $('crop-cancel').addEventListener('click', closeCrop);
  cropEl.querySelector('[data-crop-cancel]').addEventListener('click', closeCrop);
  $('crop-confirm').addEventListener('click', function () {
    const img = cropState.img;
    if (!img) return;
    clampOffsets();
    const out = document.createElement('canvas');
    out.width = AVATAR_OUT;
    out.height = AVATAR_OUT;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, AVATAR_OUT, AVATAR_OUT);
    const g = cropGeometry(img, AVATAR_OUT);
    ctx.drawImage(img, g.x, g.y, g.w, g.h);
    avatarData = out.toDataURL('image/jpeg', 0.86);
    lastCrop = {
      src: cropState.src,
      zoom: cropState.zoom,
      offX: cropState.offX,
      offY: cropState.offY
    };
    setAvatarPreview(avatarData);
    closeCrop();
    toast('Avatar cropped', 'success');
  });
  document.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || document.querySelector('.cl-modal-backdrop')) return;
    if (e.key === 'Escape' && cropEl && !cropEl.hidden) closeCrop();
  });

  /* ---------------- 提交注册 ---------------- */
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    setAlert(alertEl, '');
    const okSid = vSid.validate();
    const okNick = vNick.validate();
    const okPwd = vPwd.validate();
    const okConfirm = vConfirm.validate();
    const okBio = vBio.validate();
    const tagError = validateTagList(tags);
    const tagsOk = !tagError;
    if (tagError) showTagError(tagError);
    const agreed = !!(agree && agree.checked);
    setFieldError(form, 'agree', agreed ? '' : 'Please read and agree to the User Agreement and Privacy Notice first');
    if (!okSid || !okNick || !okPwd || !okConfirm || !okBio || !tagsOk || !agreed) {
      const first = form.querySelector('.cl-field.is-invalid .cl-input, .cl-field.is-invalid .cl-textarea');
      if (first) first.focus();
      else if (!agreed && agree) agree.focus();
      return;
    }
    setLoading(submit, true, 'Registering…');
    try {
      const res = await store.register({
        studentId: sid.value.trim(),
        password: pwd.value,
        nickname: nick.value.trim(),
        avatar: avatarData,
        bio: bio.value.trim(),
        tags: tags.slice()
      });
      if (res && res.ok) {
        setAlert(alertEl, 'Registered and logged in automatically — redirecting…', 'success');
        submit.textContent = 'Registered';
        toast('Registered and logged in automatically', 'success');
        const target = currentAuthNext() || 'index.html';
        setTimeout(function () { location.replace(target); }, 320);
        return;
      }
      setLoading(submit, false);
      const msg = (res && res.error) || 'Registration failed, please try again later';
      if (msg.toLowerCase().indexOf('student id') > -1) {
        setFieldError(form, 'studentId', msg);
        sid.focus();
      } else if (msg.toLowerCase().indexOf('nickname') > -1) {
        setFieldError(form, 'nickname', msg);
        nick.focus();
      } else if (msg.toLowerCase().indexOf('password') > -1) {
        setFieldError(form, 'password', msg);
        pwd.focus();
      } else {
        setAlert(alertEl, msg, 'error');
      }
      toast(msg, 'error');
    } catch (err) {
      setLoading(submit, false);
      setAlert(alertEl, 'Registration failed, please try again later', 'error');
      console.error('[auth] registration failed', err);
    }
  });
}

/* ============================================================
   找回密码页
   ============================================================ */
function initForgot() {
  const form = $('forgot-form');
  if (!form) return;
  const alertEl = $('forgot-alert');
  const sid = $('forgot-student-id');
  const pwd = $('forgot-password');
  const confirm = $('forgot-confirm');
  const submit = $('forgot-submit');
  const stepsEl = $('forgot-steps');

  bindPasswordToggle('forgot-eye', 'forgot-password');
  bindPasswordToggle('forgot-confirm-eye', 'forgot-confirm');
  bindCapsHint(pwd);
  bindCapsHint(confirm);

  try {
    const prefill = new URLSearchParams(location.search).get('studentId');
    if (prefill && !sid.value) sid.value = prefill.trim().slice(0, 20);
  } catch { /* ignore */ }

  function setStep(n) {
    if (!stepsEl) return;
    const items = stepsEl.querySelectorAll('li');
    for (let i = 0; i < items.length; i++) {
      const s = parseInt(items[i].getAttribute('data-step'), 10);
      const active = s === n;
      items[i].classList.toggle('is-active', active);
      items[i].classList.toggle('is-done', s < n);
      if (active) items[i].setAttribute('aria-current', 'step');
      else items[i].removeAttribute('aria-current');
    }
  }

  const vSid = attachLiveValidation(sid, form, 'studentId', function (v) { return validateStudentId(v, false); });
  const vPwd = attachLiveValidation(pwd, form, 'newPassword', validatePassword);
  const vConfirm = attachLiveValidation(confirm, form, 'confirmPassword', function (v) { return validateConfirm(pwd.value, v); });

  setStep(1);

  sid.addEventListener('input', function () { setStep(1); });
  pwd.addEventListener('input', function () {
    setStep(2);
    if (confirm.value) setFieldError(form, 'confirmPassword', validateConfirm(pwd.value, confirm.value));
  });
  confirm.addEventListener('input', function () { setStep(2); });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    setAlert(alertEl, '');
    const okSid = vSid.validate();
    const okPwd = vPwd.validate();
    const okConfirm = vConfirm.validate();
    if (!okSid || !okPwd || !okConfirm) {
      const first = form.querySelector('.cl-field.is-invalid .cl-input');
      if (first) first.focus();
      return;
    }
    setStep(2);
    setLoading(submit, true, 'Resetting…');
    try {
      const res = await store.resetPasswordByStudentId(sid.value.trim(), pwd.value);
      if (res && res.ok) {
        setStep(3);
        form.hidden = true;
        alertEl.hidden = true;
        const desc = $('forgot-success-desc');
        if (desc) {
          desc.textContent = res.user && res.user.nickname
            ? 'The password for "' + res.user.nickname + '" has been reset. Log in with your new password; any login lockout has also been cleared.'
            : 'Log in with your new password. Any login lockout has also been cleared.';
        }
        const successEl = $('forgot-success');
        if (successEl) {
          successEl.hidden = false;
          const backLink = successEl.querySelector('a.cl-btn');
          if (backLink) backLink.focus();
        }
        toast('Password reset', 'success');
        return;
      }
      setLoading(submit, false);
      const msg = (res && res.error) || 'Reset failed, please try again later';
      if (msg.toLowerCase().indexOf('student id') > -1 || msg.toLowerCase().indexOf('administrator') > -1) {
        setFieldError(form, 'studentId', msg);
        sid.focus();
      } else if (msg.toLowerCase().indexOf('password') > -1) {
        setFieldError(form, 'newPassword', msg);
        pwd.focus();
      } else {
        setAlert(alertEl, msg, 'error');
      }
      toast(msg, 'error');
    } catch (err) {
      setLoading(submit, false);
      setAlert(alertEl, 'Reset failed, please try again later', 'error');
      console.error('[auth] password reset failed', err);
    }
  });
}

/* ============================================================
   入口：初始化数据层 → 已登录守卫 → 挂载壳层 → 按页面分发
   ============================================================ */
async function init() {
  await store.ready();
  const page = document.body.getAttribute('data-page');
  const shell = mountShell({ active: '', access: 'guest' });
  if (!shell.canAccess) return;
  syncAuthLinks(currentAuthNext());
  if (page === 'login') initLogin();
  else if (page === 'register') initRegister();
  else if (page === 'forgot') initForgot();
}

function boot() {
  init().catch(function (e) { console.error('[auth] initialization failed', e); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
