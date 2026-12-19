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
import { toast } from '../../components/overlay.js';
import { compressImage } from '../../components/image.js';
import { mountShell } from '../../components/shell.js';

const STUDENT_ID_RE = /^[A-Za-z0-9]{5,20}$/;
const MAX_TAGS = 5;
const MAX_TAG_LEN = 12;
const TAG_SUGGESTIONS = ['摄影', 'Citywalk', '音乐', '运动', '读书', '美食', '电影', '旅行', '学习', '宠物', '游戏', '手作'];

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
    btn.textContent = loadingText || '处理中…';
    btn.disabled = true;
  } else {
    if (btn.dataset.originalText) btn.textContent = btn.dataset.originalText;
    btn.disabled = false;
  }
}

/* ---------------- 校验规则（与数据层 store-core 保持一致） ---------------- */
function validateStudentId(value, checkReserved) {
  const v = String(value || '').trim();
  if (!v) return '请输入学号';
  if (!STUDENT_ID_RE.test(v)) return '学号需为 5–20 位字母或数字';
  if (checkReserved && v.toLowerCase() === 'admin') return '该学号已被占用';
  return '';
}

function validatePassword(value) {
  const v = String(value || '');
  if (!v) return '请输入密码';
  if (v.length < 6 || v.length > 32) return '密码长度需为 6–32 位';
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) return '密码需同时包含字母和数字';
  return '';
}

function validateNickname(value) {
  const v = String(value || '').trim();
  if (!v) return '请输入昵称';
  if (v.length < 2 || v.length > 16) return '昵称长度需为 2–16 个字符';
  return '';
}

function validateConfirm(password, confirmValue) {
  const v = String(confirmValue || '');
  if (!v) return '请再次输入密码';
  if (v !== String(password || '')) return '两次输入的密码不一致';
  return '';
}

function passwordStrength(value) {
  const v = String(value || '');
  if (!v) return { level: '', label: '' };
  if (validatePassword(v)) return { level: 'weak', label: '弱' };
  let score = 0;
  if (v.length >= 6) score++;
  if (v.length >= 10) score++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;
  if (v.length >= 14) score++;
  if (score >= 4) return { level: 'strong', label: '强' };
  if (score >= 2) return { level: 'medium', label: '中' };
  return { level: 'weak', label: '弱' };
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
    btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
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
      setFieldError(form, 'password', showEmpty ? '请输入密码' : '');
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
        alertEl.textContent = '冻结已解除，可以重新登录了';
        submit.disabled = false;
        submit.textContent = '登录';
        return;
      }
      const totalSec = Math.ceil(remain / 1000);
      const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const ss = String(totalSec % 60).padStart(2, '0');
      alertEl.dataset.locked = '1';
      alertEl.hidden = false;
      alertEl.className = 'auth-alert auth-alert--error';
      alertEl.textContent = '连续输错次数过多，账号已冻结，请 ' + mm + ':' + ss + ' 后再试';
      submit.disabled = true;
      submit.textContent = '账号冻结中（' + mm + ':' + ss + '）';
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
    setLoading(submit, true, '登录中…');
    try {
      const res = await store.login({
        studentId: sid.value.trim(),
        password: pwd.value,
        remember: remember.checked
      });
      if (res && res.ok) {
        stopLockTimer();
        setAlert(alertEl, '登录成功，正在跳转…', 'success');
        submit.textContent = '登录成功';
        const target = currentAuthNext() || 'index.html';
        setTimeout(function () { location.replace(target); }, 280);
        return;
      }
      setLoading(submit, false);
      const msg = (res && res.error) || '登录失败，请稍后重试';
      if (res && res.lockedUntil) {
        startLockCountdown(res.lockedUntil);
        return;
      }
      if (res && res.banned) {
        setAlert(alertEl, msg, 'error');
        return;
      }
      setAlert(alertEl, msg, 'error');
      if (msg.indexOf('学号或密码') > -1) {
        setFieldError(form, 'password', msg);
        pwd.select();
      }
    } catch (err) {
      setLoading(submit, false);
      setAlert(alertEl, '登录失败，请稍后重试', 'error');
      console.error('[auth] 登录失败', err);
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

  const vSid = attachLiveValidation(sid, form, 'studentId', function (v) { return validateStudentId(v, true); });
  const vNick = attachLiveValidation(nick, form, 'nickname', validateNickname);
  const vPwd = attachLiveValidation(pwd, form, 'password', validatePassword);
  const vConfirm = attachLiveValidation(confirm, form, 'confirmPassword', function (v) { return validateConfirm(pwd.value, v); });
  const vBio = attachLiveValidation(bio, form, 'bio', function (v) {
    return String(v || '').trim().length > 120 ? '个性签名最多 120 字' : '';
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
    strengthText.textContent = '密码强度：' + st.label;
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
      rm.setAttribute('aria-label', '移除标签 ' + t);
      rm.textContent = '×';
      rm.addEventListener('click', function () { removeTag(t); });
      chip.appendChild(label);
      chip.appendChild(rm);
      selectedWrap.appendChild(chip);
    });
    tagCount.textContent = tags.length + '/' + MAX_TAGS;
    const btns = suggestWrap.querySelectorAll('.auth-tag-suggest-btn');
    for (let i = 0; i < btns.length; i++) {
      const on = tags.indexOf(btns[i].getAttribute('data-tag')) > -1;
      btns[i].classList.toggle('is-selected', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function addTag(raw) {
    const t = String(raw || '').trim().replace(/^#+/, '').trim();
    if (!t) {
      showTagError('请输入标签内容');
      return false;
    }
    if (t.length > MAX_TAG_LEN) {
      showTagError('单个标签不超过 12 个字符');
      return false;
    }
    if (tags.indexOf(t) > -1) {
      showTagError('该标签已添加');
      return false;
    }
    if (tags.length >= MAX_TAGS) {
      showTagError('最多选择 5 个兴趣标签');
      return false;
    }
    tags.push(t);
    showTagError('');
    renderTags();
    return true;
  }

  function removeTag(t) {
    tags = tags.filter(function (x) { return x !== t; });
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
      if (tags.indexOf(t) > -1) removeTag(t);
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
  const preview = $('avatar-preview');
  const fileInput = $('avatar-file');
  const removeBtn = $('avatar-remove');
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
      img.alt = '头像预览';
      preview.appendChild(img);
      removeBtn.hidden = false;
    } else {
      preview.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
      removeBtn.hidden = true;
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

  function openCrop(src) {
    const img = new Image();
    img.onload = function () {
      cropState.img = img;
      cropState.zoom = 1;
      cropState.offX = 0;
      cropState.offY = 0;
      zoomInput.value = '1';
      drawCrop();
      cropEl.hidden = false;
      const confirmBtn = $('crop-confirm');
      if (confirmBtn) confirmBtn.focus();
    };
    img.onerror = function () { toast('图片解析失败，请更换一张图片', 'error'); };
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
      toast('请选择图片文件', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('图片过大，请选择 8MB 以内的图片', 'error');
      return;
    }
    try {
      const out = await compressImage(file, { maxSide: 640, quality: 0.9 });
      openCrop(out.src);
    } catch (err) {
      toast((err && err.message) || '图片处理失败，请重试', 'error');
    }
  });

  removeBtn.addEventListener('click', function () {
    avatarData = '';
    setAvatarPreview('');
  });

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
    setAvatarPreview(avatarData);
    closeCrop();
    toast('头像已裁剪', 'success');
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
    let tagsOk = true;
    if (tags.length > MAX_TAGS) {
      showTagError('最多选择 5 个兴趣标签');
      tagsOk = false;
    }
    if (!okSid || !okNick || !okPwd || !okConfirm || !okBio || !tagsOk) {
      const first = form.querySelector('.cl-field.is-invalid .cl-input, .cl-field.is-invalid .cl-textarea');
      if (first) first.focus();
      return;
    }
    setLoading(submit, true, '注册中…');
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
        setAlert(alertEl, '注册成功，已自动登录，正在跳转…', 'success');
        submit.textContent = '注册成功';
        toast('注册成功，已自动登录', 'success');
        const target = currentAuthNext() || 'index.html';
        setTimeout(function () { location.replace(target); }, 320);
        return;
      }
      setLoading(submit, false);
      const msg = (res && res.error) || '注册失败，请稍后重试';
      if (msg.indexOf('学号') > -1) {
        setFieldError(form, 'studentId', msg);
        sid.focus();
      } else if (msg.indexOf('昵称') > -1) {
        setFieldError(form, 'nickname', msg);
        nick.focus();
      } else if (msg.indexOf('密码') > -1) {
        setFieldError(form, 'password', msg);
        pwd.focus();
      } else {
        setAlert(alertEl, msg, 'error');
      }
      toast(msg, 'error');
    } catch (err) {
      setLoading(submit, false);
      setAlert(alertEl, '注册失败，请稍后重试', 'error');
      console.error('[auth] 注册失败', err);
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

  try {
    const prefill = new URLSearchParams(location.search).get('studentId');
    if (prefill && !sid.value) sid.value = prefill.trim().slice(0, 20);
  } catch { /* ignore */ }

  function setStep(n) {
    if (!stepsEl) return;
    const items = stepsEl.querySelectorAll('li');
    for (let i = 0; i < items.length; i++) {
      const s = parseInt(items[i].getAttribute('data-step'), 10);
      items[i].classList.toggle('is-active', s === n);
      items[i].classList.toggle('is-done', s < n);
    }
  }

  const vSid = attachLiveValidation(sid, form, 'studentId', function (v) { return validateStudentId(v, false); });
  const vPwd = attachLiveValidation(pwd, form, 'newPassword', validatePassword);
  const vConfirm = attachLiveValidation(confirm, form, 'confirmPassword', function (v) { return validateConfirm(pwd.value, v); });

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
    setLoading(submit, true, '重置中…');
    try {
      const res = await store.resetPasswordByStudentId(sid.value.trim(), pwd.value);
      if (res && res.ok) {
        setStep(3);
        form.hidden = true;
        alertEl.hidden = true;
        const desc = $('forgot-success-desc');
        if (desc) {
          desc.textContent = res.user && res.user.nickname
            ? '「' + res.user.nickname + '」的密码已重置，请使用新密码登录，登录失败冻结状态也已一并清除。'
            : '请使用新密码登录，登录失败冻结状态也已一并清除。';
        }
        const successEl = $('forgot-success');
        if (successEl) successEl.hidden = false;
        toast('密码重置成功', 'success');
        return;
      }
      setLoading(submit, false);
      const msg = (res && res.error) || '重置失败，请稍后重试';
      if (msg.indexOf('学号') > -1 || msg.indexOf('管理员') > -1) {
        setFieldError(form, 'studentId', msg);
        sid.focus();
      } else if (msg.indexOf('密码') > -1) {
        setFieldError(form, 'password', msg);
        pwd.focus();
      } else {
        setAlert(alertEl, msg, 'error');
      }
      toast(msg, 'error');
    } catch (err) {
      setLoading(submit, false);
      setAlert(alertEl, '重置失败，请稍后重试', 'error');
      console.error('[auth] 重置密码失败', err);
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
  init().catch(function (e) { console.error('[auth] 初始化失败', e); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
