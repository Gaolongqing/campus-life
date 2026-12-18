import test from 'node:test';
import assert from 'node:assert/strict';
import { ui } from '../src/components/ui.js';
import { store } from '../src/core/index.js';

const APP_PAGES = ['index.html', 'publish.html', 'post.html', 'profile.html', 'user.html', 'discover.html', 'admin.html'];

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(...names) { names.forEach(name => this.values.add(name)); }
  remove(...names) { names.forEach(name => this.values.delete(name)); }
  contains(name) { return this.values.has(name); }
  toggle(name, force) {
    const enabled = force === undefined ? !this.values.has(name) : !!force;
    if (enabled) this.values.add(name);
    else this.values.delete(name);
    return enabled;
  }
  set(value) { this.values = new Set(String(value || '').split(/\s+/).filter(Boolean)); }
  toString() { return Array.from(this.values).join(' '); }
}

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName || 'div').toUpperCase();
    this.ownerDocument = ownerDocument;
    this.attributes = new Map();
    this.dataset = {};
    this.style = {};
    this.children = [];
    this.parentNode = null;
    this.parentElement = null;
    this.classList = new FakeClassList();
    this.listeners = new Map();
    this.isConnected = true;
    this.value = '';
    this.textContent = '';
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.disabled = false;
    this.inert = false;
    this.id = '';
    this._innerHTML = '';
  }

  set className(value) { this.classList.set(value); }
  get className() { return this.classList.toString(); }

  set innerHTML(value) {
    this._innerHTML = String(value);
    if (this.id === 'cl-topbar' || this.id === 'cl-sidebar') this.buildShellControls();
    if (this.classList.contains('cl-modal-backdrop')) this.buildModalControls();
  }
  get innerHTML() { return this._innerHTML; }

  buildShellControls() {
    this.themeButton = new FakeElement('button', this.ownerDocument);
    this.themeButton.setAttribute('data-action', 'theme-cycle');
    this.themeIcon = new FakeElement('span', this.ownerDocument);
    this.themeLabel = new FakeElement('span', this.ownerDocument);
    if (this.id === 'cl-topbar') {
      this.searchInput = new FakeElement('input', this.ownerDocument);
      this.searchInput.setAttribute('type', 'search');
      this.searchInput.value = '';
      if (this._innerHTML.includes('cl-menu-wrap')) {
        this.menu = new FakeElement('div', this.ownerDocument);
        this.menu.className = 'cl-menu';
        this.menuToggle = new FakeElement('button', this.ownerDocument);
        this.menuToggle.setAttribute('data-action', 'toggle-menu');
        this.menuToggle.setAttribute('aria-expanded', 'false');
      } else {
        this.menu = null;
        this.menuToggle = null;
      }
    }
  }

  buildModalControls() {
    this.modalElement = new FakeElement('div', this.ownerDocument);
    this.modalElement.className = 'cl-modal';
    this.modalElement.parentNode = this;
    this.modalElement.parentElement = this;
    this.closeButton = new FakeElement('button', this.ownerDocument);
    this.closeButton.setAttribute('data-modal-close', '');
    this.closeButton.parentNode = this.modalElement;
    this.closeButton.parentElement = this.modalElement;
    this.inputs = [];
    if (/<input\b/.test(this._innerHTML)) {
      const input = new FakeElement('input', this.ownerDocument);
      input.parentNode = this.modalElement;
      input.parentElement = this.modalElement;
      this.inputs.push(input);
    }
    this.actionButtons = {};
    for (const action of ['cancel', 'ok']) {
      if (this._innerHTML.includes('data-act="' + action + '"')) {
        const button = new FakeElement('button', this.ownerDocument);
        button.setAttribute('data-act', action);
        button.parentNode = this.modalElement;
        button.parentElement = this.modalElement;
        this.actionButtons[action] = button;
      }
    }
    this.modalElement.querySelectorAll = selector => {
      if (selector.includes('button:not([disabled])')) return this.focusableControls();
      return [];
    };
  }

  focusableControls() {
    return [this.closeButton, ...this.inputs, ...Object.values(this.actionButtons || {})].filter(control => !control.disabled);
  }

  setAttribute(name, value) {
    const text = String(value);
    this.attributes.set(name, text);
    if (name === 'id') this.id = text;
    if (name === 'class') this.className = text;
    if (name === 'type') this.type = text;
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      this.dataset[key] = text;
    }
  }
  getAttribute(name) {
    if (name === 'class') return this.className;
    if (name === 'type') return this.attributes.get('type') || this.type || null;
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  dispatchEvent(event) {
    if (!event.target) event.target = this;
    for (const listener of [...(this.listeners.get(event.type) || [])]) listener(event);
  }

  appendChild(child) {
    child.parentNode = this;
    child.parentElement = this;
    child.isConnected = true;
    this.children.push(child);
    return child;
  }
  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index > -1) this.children.splice(index, 1);
    child.parentNode = null;
    child.parentElement = null;
    child.isConnected = false;
    return child;
  }

  querySelector(selector) {
    if (selector === '.cl-search input') return this.searchInput || null;
    if (selector === '[data-theme-icon]') return this.themeIcon || null;
    if (selector === '[data-theme-label]') return this.themeLabel || null;
    if (selector === '.cl-menu') return this.menu || null;
    if (selector === '.cl-modal') return this.modalElement || null;
    if (selector === '[data-modal-close]') return this.closeButton || null;
    if (selector === '[data-act="cancel"]') return this.actionButtons?.cancel || null;
    if (selector === '[data-act="ok"]') return this.actionButtons?.ok || null;
    if (selector.includes(':not([data-modal-close])')) {
      return this.inputs?.[0] || this.actionButtons?.cancel || this.actionButtons?.ok || null;
    }
    return null;
  }

  querySelectorAll(selector) {
    if (selector === 'textarea, [contenteditable], input') return this.fields || [];
    if (selector.includes('button:not([disabled])')) return this.focusableControls();
    return [];
  }

  matches(selector) {
    if (selector === '[data-modal-close]') return this.hasAttribute('data-modal-close');
    if (selector === '.cl-menu-wrap') return this.classList.contains('cl-menu-wrap');
    if (selector === '.cl-modal-backdrop') return this.classList.contains('cl-modal-backdrop');
    return false;
  }
  closest(selector) {
    let current = this;
    while (current) {
      if (current.matches(selector)) return current;
      current = current.parentElement;
    }
    return null;
  }
  contains(other) {
    let current = other;
    while (current) {
      if (current === this) return true;
      current = current.parentElement;
    }
    return false;
  }
  focus() { this.ownerDocument.activeElement = this; }
  setSelectionRange(start, end) {
    this.selectionRangeCalls = (this.selectionRangeCalls || 0) + 1;
    this.selectionStart = start;
    this.selectionEnd = end;
  }
}

class FakeDocument {
  constructor() {
    this.listeners = new Map();
    this.body = new FakeElement('body', this);
    this.documentElement = new FakeElement('html', this);
    this.activeElement = this.body;
    this.visibilityState = 'visible';
    this.ids = new Map();
    this.reset('home');
  }

  reset(page) {
    this.body.attributes.set('data-page', page);
    this.body.style = { overflow: '' };
    this.documentElement.classList = new FakeClassList();
    this.ids = new Map();
    this.app = new FakeElement('div', this);
    this.app.className = 'cl-app';
    this.body.appendChild(this.app);
    for (const id of ['cl-sidebar', 'cl-topbar', 'cl-main', 'cl-bottomnav', 'cl-overlays']) {
      const element = new FakeElement('div', this);
      element.id = id;
      this.ids.set(id, element);
      if (id === 'cl-overlays') this.body.appendChild(element);
      else this.app.appendChild(element);
    }
    this.activeElement = this.body;
  }

  getElementById(id) { return this.ids.get(id) || null; }
  createElement(tagName) { return new FakeElement(tagName, this); }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  dispatchEvent(event) {
    for (const listener of [...(this.listeners.get(event.type) || [])]) listener(event);
  }
  querySelector(selector) {
    if (selector === '.cl-app') return this.app;
    if (selector === '.cl-modal-backdrop') {
      return this.getElementById('cl-overlays').children.find(child => child.classList.contains('cl-modal-backdrop')) || null;
    }
    return null;
  }
  querySelectorAll(selector) {
    if (selector === '[data-action="theme-cycle"]') {
      return [this.getElementById('cl-sidebar'), this.getElementById('cl-topbar')].map(element => element.themeButton).filter(Boolean);
    }
    if (selector === '.cl-menu.is-open') {
      const menu = this.getElementById('cl-topbar').menu;
      return menu && menu.classList.contains('is-open') ? [menu] : [];
    }
    if (selector === '[data-action="toggle-menu"][aria-expanded="true"]') {
      const toggle = this.getElementById('cl-topbar').menuToggle;
      return toggle && toggle.getAttribute('aria-expanded') === 'true' ? [toggle] : [];
    }
    return [];
  }
}

const fakeDocument = new FakeDocument();
const windowListeners = new Map();
const fakeWindow = {
  matchMedia() {
    return { matches: false, addEventListener() {}, addListener() {} };
  },
  addEventListener(type, listener) {
    if (!windowListeners.has(type)) windowListeners.set(type, []);
    windowListeners.get(type).push(listener);
  }
};
const locationLog = { replaced: [], reloaded: 0 };
const fakeLocation = {
  pathname: '/campus-life/index.html',
  search: '',
  hash: '',
  replace(target) { locationLog.replaced.push(target); },
  reload() { locationLog.reloaded += 1; }
};
globalThis.document = fakeDocument;
globalThis.window = fakeWindow;
globalThis.location = fakeLocation;
globalThis.Element = FakeElement;

let currentUser = null;
let touchActiveCount = 0;
const storeListeners = new Map();
store.currentUser = () => currentUser;
store.touchActive = () => { touchActiveCount += 1; return true; };
store.on = (event, listener) => {
  if (!storeListeners.has(event)) storeListeners.set(event, []);
  storeListeners.get(event).push(listener);
  return () => {};
};

function emitStore(event, payload = { source: 'remote' }) {
  for (const listener of [...(storeListeners.get(event) || [])]) listener(payload);
}

function resetEnvironment(page, pathname, search = '', hash = '') {
  fakeDocument.reset(page);
  fakeLocation.pathname = pathname;
  fakeLocation.search = search;
  fakeLocation.hash = hash;
  locationLog.replaced.length = 0;
  locationLog.reloaded = 0;
}

function keyEvent(key, overrides = {}) {
  return {
    key,
    keyCode: 0,
    isComposing: false,
    defaultPrevented: false,
    repeat: false,
    shiftKey: false,
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
    ...overrides
  };
}

function student(id = 'u01', nickname = '林同学') {
  return { id, role: 'student', nickname, avatar: '', studentId: '2024150101' };
}

test('sanitizeNext 只保留七个应用页及查询锚点，兼容同级相对路径与长中文参数', () => {
  for (const page of APP_PAGES) assert.equal(ui.sanitizeNext(page), page);
  assert.equal(ui.sanitizeNext(' post.html?id=p01#c1 '), 'post.html?id=p01#c1');
  assert.equal(ui.sanitizeNext('./post.html?id=p01#c1'), 'post.html?id=p01#c1');
  assert.equal(ui.sanitizeNext('index.html?q=1'), 'index.html?q=1');
  const long = 'discover.html?q=' + encodeURIComponent('荔园'.repeat(15));
  assert.ok(long.length > 200 && long.length < 1024);
  assert.equal(ui.sanitizeNext(long), long);
});

test('sanitizeNext 拦截站外协议、认证页、目录穿越、大小写偏差与异常输入', () => {
  const rejected = [
    undefined, null, 42, '', '   ', 'javascript:alert(1)', 'data:text/html,x', 'vbscript:msgbox(1)',
    'https://evil.example/index.html', '//evil.example/index.html', '\\\\evil.example',
    '/profile.html', '/campus-life/profile.html', '../index.html', 'sub/post.html',
    'foo.html', 'Post.html', 'login.html', 'register.html?next=post.html', 'forgot.html',
    'post.html\n?id=p01', 'post.html\u007f?id=p01', 'post.html\\x',
    'discover.html?q=' + 'x'.repeat(1024)
  ];
  for (const value of rejected) assert.equal(ui.sanitizeNext(value), '', String(value));
});

test('currentNext 与 loginHref 归一目录根、认证页回跳和默认首页 canonical 链接', () => {
  assert.equal(ui.currentNext(null), 'index.html');
  assert.equal(ui.currentNext({ pathname: '/campus-life/', search: '?q=abc', hash: '#top' }), 'index.html?q=abc#top');
  assert.equal(ui.currentNext({ pathname: '/', search: '', hash: '' }), 'index.html');
  assert.equal(ui.currentNext({ pathname: '/campus-life/login.html', search: '?next=post.html%3Fid%3Dp05', hash: '' }), 'post.html?id=p05');
  assert.equal(ui.currentNext({ pathname: '/campus-life/LOGIN.HTML', search: '?next=login.html', hash: '' }), 'index.html');
  assert.equal(ui.currentNext({ pathname: '/campus-life/foo.html', search: '?x=1', hash: '' }), 'index.html');
  assert.equal(ui.loginHref('index.html'), 'login.html');
  assert.equal(ui.loginHref('index.html?from=nav'), 'login.html?next=index.html%3Ffrom%3Dnav');
  assert.equal(ui.loginHref('profile.html?tab=favorites'), 'login.html?next=profile.html%3Ftab%3Dfavorites');
  assert.equal(ui.loginHref('https://evil.example'), 'login.html');
});

test('时间、头像与图片列表对非法输入安全退化，Emoji 首字完整且资源路径归一', () => {
  for (const invalid of [undefined, NaN, 'bad', 1e20, null, {}]) {
    assert.equal(ui.formatDateTime(invalid), '时间未知');
    assert.equal(ui.timeAgo(invalid), '时间未知');
    assert.doesNotThrow(() => ui.postCard({ id: 'p_bad', authorId: 'u02', createdAt: invalid, likes: {}, favorites: null, topics: '', comments: {}, images: {} }));
  }
  assert.match(ui.formatDateTime('2026-01-02T03:04:00.000Z'), /^2026-01-02 \d{2}:\d{2}$/);
  assert.match(ui.avatar({ nickname: '🌸小满', avatar: '' }), />🌸</);
  assert.doesNotMatch(ui.avatar({ nickname: '🌸小满', avatar: '' }), /�/);
  assert.match(ui.avatar({ nickname: '同学', avatar: '/assets/a.jpg' }), /src="assets\/a.jpg"/);
  assert.match(ui.avatar({ nickname: '同学', avatar: './assets/a.jpg' }), /src="assets\/a.jpg"/);
  assert.match(ui.avatar({ nickname: '同学', avatar: 'javascript:alert(1)' }), /<span/);
  const images = ui.imageList({
    coverIndex: 1,
    images: [
      { src: '/assets/a.jpg' },
      { src: './assets/b.jpg' },
      'javascript:alert(1)',
      'data:image/svg+xml;base64,AAAA',
      'https://example.com/c.jpg',
      'assets/../private.jpg'
    ]
  });
  assert.deepEqual(images, ['assets/b.jpg', 'assets/a.jpg', 'https://example.com/c.jpg']);
  assert.deepEqual(ui.imageList({ images: ['assets/'], coverIndex: 0 }), []);
  assert.deepEqual(ui.imageList({ images: {}, coverIndex: 'bad' }), []);
});

test('认证页本地登录由表单自身接管延时回跳，跨标签页远端登录立即替换跳转', () => {
  resetEnvironment('login', '/campus-life/login.html', '?next=publish.html');
  currentUser = null;
  ui.mountShell({ active: '', access: 'guest' });
  currentUser = student();
  emitStore('auth', { source: 'local', reason: 'login' });
  emitStore('change', { source: 'local', reason: 'login' });
  assert.deepEqual(locationLog.replaced, []);

  resetEnvironment('login', '/campus-life/login.html', '?next=publish.html');
  currentUser = null;
  ui.mountShell({ active: '', access: 'guest' });
  currentUser = student();
  emitStore('auth', { source: 'remote', reason: 'login' });
  assert.deepEqual(locationLog.replaced, ['publish.html']);
  currentUser = null;
});

test('postCard 输出合法 ISO 与已编辑标记，本人和他人链接分流，脏数组不崩溃', () => {
  currentUser = student('u01');
  const createdAt = Date.UTC(2026, 0, 2, 3, 4, 5);
  const own = ui.postCard({
    id: 'p01', authorId: 'u01', author: student('u01'), createdAt, updatedAt: createdAt + 6001,
    content: '测试', likes: ['u01'], favorites: [], topics: ['摄影'], comments: [{}], images: []
  });
  assert.match(own, new RegExp('datetime="' + new Date(createdAt).toISOString().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'));
  assert.match(own, /已编辑/);
  assert.match(own, /cl-post-avatar-link" href="profile.html"/);
  assert.match(own, /cl-post-name" href="profile.html"/);
  assert.doesNotMatch(own, /NaN|Invalid Date/);
  const other = ui.postCard({ id: 'p02', authorId: 'u02', createdAt: 'bad', updatedAt: 'bad', likes: {}, favorites: {}, topics: {}, comments: {}, images: {} });
  assert.match(other, /user.html\?id=u02/);
  assert.match(other, /时间未知/);
  assert.doesNotMatch(other, /datetime=|已编辑|NaN|Invalid Date/);
  currentUser = null;
});

test('mountShell 默认守卫处理 guest、authenticated 与 admin，并按策略返回 canAccess', () => {
  resetEnvironment('login', '/campus-life/login.html', '?next=publish.html');
  currentUser = student();
  const beforeTouch = touchActiveCount;
  const guest = ui.mountShell({ active: '' });
  assert.deepEqual(guest, { user: currentUser, canAccess: false });
  assert.deepEqual(locationLog.replaced, ['publish.html']);
  assert.equal(touchActiveCount, beforeTouch);
  assert.equal(fakeDocument.getElementById('cl-sidebar').innerHTML, '');

  resetEnvironment('publish', '/campus-life/publish.html', '?id=p01');
  currentUser = null;
  const protectedResult = ui.mountShell({ active: 'publish' });
  assert.equal(protectedResult.canAccess, false);
  assert.deepEqual(locationLog.replaced, ['login.html?next=publish.html%3Fid%3Dp01']);
  assert.equal(touchActiveCount, beforeTouch);

  resetEnvironment('admin', '/campus-life/admin.html');
  const adminGuest = ui.mountShell({ active: 'admin' });
  assert.equal(adminGuest.canAccess, false);
  assert.deepEqual(locationLog.replaced, ['login.html?next=admin.html']);

  currentUser = student();
  const denied = ui.mountShell({ active: 'admin' });
  assert.equal(denied.canAccess, false);
  assert.equal(denied.user.id, 'u01');
  assert.match(fakeDocument.getElementById('cl-main').innerHTML, /无访问权限/);
  assert.match(fakeDocument.getElementById('cl-main').innerHTML, /返回首页/);
  assert.match(fakeDocument.getElementById('cl-sidebar').innerHTML, /cl-nav-item/);
  assert.equal(touchActiveCount, beforeTouch + 1);

  resetEnvironment('admin', '/campus-life/admin.html');
  currentUser = { ...student('u_admin', '管理员'), role: 'admin', studentId: 'admin' };
  const allowed = ui.mountShell({ active: 'admin' });
  assert.equal(allowed.canAccess, true);
  assert.equal(touchActiveCount, beforeTouch + 2);
});

test('导航高亮与游客登录链接由页面状态派生，active 空值不误亮首页或我的', () => {
  resetEnvironment('post', '/campus-life/post.html', '?id=p01');
  currentUser = null;
  ui.mountShell({ active: '' });
  const sidebar = fakeDocument.getElementById('cl-sidebar').innerHTML;
  const topbar = fakeDocument.getElementById('cl-topbar').innerHTML;
  const bottom = fakeDocument.getElementById('cl-bottomnav').innerHTML;
  assert.doesNotMatch(sidebar, /aria-current="page"/);
  assert.doesNotMatch(bottom, /aria-current="page"/);
  assert.match(bottom, /href="login.html\?next=profile.html"/);
  assert.match(sidebar, /href="login.html\?next=post.html%3Fid%3Dp01"/);
  assert.match(topbar, /href="register.html\?next=post.html%3Fid%3Dp01"/);

  resetEnvironment('user', '/campus-life/user.html', '?id=u02');
  ui.mountShell();
  assert.doesNotMatch(fakeDocument.getElementById('cl-bottomnav').innerHTML, /aria-current="page"/);

  resetEnvironment('profile', '/campus-life/profile.html', '?tab=favorites');
  currentUser = student();
  ui.mountShell();
  assert.match(fakeDocument.getElementById('cl-sidebar').innerHTML, /profile.html\?tab=favorites" title="我的收藏" aria-label="我的收藏" aria-current="page"/);
  assert.match(fakeDocument.getElementById('cl-bottomnav').innerHTML, /aria-current="page"><span class="cl-ic"[\s\S]*<span>我的<\/span>/);
});

test('同账号资料更新局部刷新昵称，保留搜索输入焦点选区且不重复 touchActive', () => {
  resetEnvironment('home', '/campus-life/index.html');
  currentUser = student();
  ui.mountShell({ active: 'home' });
  const initialTouch = touchActiveCount;
  const input = fakeDocument.getElementById('cl-topbar').querySelector('.cl-search input');
  input.value = '图书馆';
  input.focus();
  input.setSelectionRange(1, 3);
  currentUser = student('u01', '新昵称');
  emitStore('auth');
  const nextInput = fakeDocument.getElementById('cl-topbar').querySelector('.cl-search input');
  assert.match(fakeDocument.getElementById('cl-sidebar').innerHTML, /新昵称/);
  assert.match(fakeDocument.getElementById('cl-topbar').innerHTML, /新昵称/);
  assert.equal(nextInput.value, '图书馆');
  assert.equal(fakeDocument.activeElement, nextInput);
  assert.equal(nextInput.selectionStart, 1);
  assert.equal(nextInput.selectionEnd, 3);
  assert.equal(touchActiveCount, initialTouch);
  assert.equal(locationLog.reloaded, 0);
  emitStore('change');
  assert.equal(touchActiveCount, initialTouch);
});

test('profile 有非空输入时被动登出与切号仍立即离开，避免旧账号内容滞留', () => {
  resetEnvironment('profile', '/campus-life/profile.html');
  currentUser = student();
  ui.mountShell();
  const input = new FakeElement('input', fakeDocument);
  input.setAttribute('type', 'text');
  input.value = '账号 A 的预填资料';
  fakeDocument.getElementById('cl-main').fields = [input];
  currentUser = null;
  emitStore('auth');
  assert.deepEqual(locationLog.replaced, ['login.html?next=profile.html']);
  assert.equal(locationLog.reloaded, 0);

  resetEnvironment('profile', '/campus-life/profile.html');
  currentUser = student();
  ui.mountShell();
  fakeDocument.getElementById('cl-main').fields = [input];
  currentUser = student('u02', '陈同学');
  emitStore('auth');
  assert.equal(locationLog.reloaded, 1);
  assert.deepEqual(locationLog.replaced, []);
});

test('publish 有未提交正文时被动登出保留草稿并刷新壳层提示', () => {
  resetEnvironment('publish', '/campus-life/publish.html');
  currentUser = student();
  ui.mountShell({ active: 'publish' });
  const textarea = new FakeElement('textarea', fakeDocument);
  textarea.value = '尚未提交的草稿';
  fakeDocument.getElementById('cl-main').fields = [textarea];
  textarea.focus();
  const timers = [];
  const nativeSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (callback, delay) => {
    timers.push({ callback, delay });
    return timers.length;
  };
  try {
    currentUser = null;
    emitStore('auth');
  } finally {
    globalThis.setTimeout = nativeSetTimeout;
  }
  assert.deepEqual(locationLog.replaced, []);
  assert.equal(locationLog.reloaded, 0);
  assert.match(fakeDocument.getElementById('cl-sidebar').innerHTML, /登录/);
  assert.equal(textarea.value, '尚未提交的草稿');
  assert.equal(fakeDocument.activeElement, textarea);
  assert.equal(fakeDocument.getElementById('cl-topbar').querySelector('.cl-search input').selectionRangeCalls || 0, 0);
  const toastWrap = fakeDocument.getElementById('cl-overlays').children.find(child => child.id === 'cl-toast-wrap');
  assert.match(toastWrap.children[0].textContent, /请先保存草稿或重新登录/);
  assert.ok(timers.some(timer => timer.delay === 4000));
});

test('跨标签页切号关闭挂起确认框并 resolve false，公开页随后刷新', async () => {
  resetEnvironment('post', '/campus-life/post.html', '?id=p01');
  currentUser = student();
  ui.mountShell({ active: '' });
  const pending = ui.confirmDialog({ title: '删除动态？', message: '请确认' });
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 1);
  currentUser = student('u02', '陈同学');
  emitStore('auth');
  assert.equal(await pending, false);
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 0);
  assert.equal(locationLog.reloaded, 1);
  assert.equal(fakeDocument.body.style.overflow, '');
  assert.equal(fakeDocument.app.inert, false);
});

test('叠层 Escape 只关栈顶，输入法与遮罩拖拽不误关，关闭后恢复滚动与 inert', async () => {
  resetEnvironment('home', '/campus-life/index.html');
  currentUser = student();
  ui.mountShell({ active: 'home' });
  const parent = ui.modal({ title: '编辑资料', bodyHtml: '<input value="草稿">' });
  const childResult = ui.confirmDialog({ title: '放弃修改？' });
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 2);
  assert.equal(parent.el.inert, true);
  assert.equal(fakeDocument.body.style.overflow, 'hidden');
  assert.equal(fakeDocument.app.inert, true);

  const escape = keyEvent('Escape');
  escape.type = 'keydown';
  fakeDocument.dispatchEvent(escape);
  assert.equal(await childResult, false);
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 1);
  assert.equal(parent.el.inert, false);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(escape.stopped, true);

  fakeDocument.dispatchEvent({ type: 'keydown', ...keyEvent('Escape', { isComposing: true }) });
  fakeDocument.dispatchEvent({ type: 'keydown', ...keyEvent('Escape', { keyCode: 229 }) });
  fakeDocument.dispatchEvent({ type: 'keydown', ...keyEvent('Escape', { repeat: true }) });
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 1);

  parent.el.dispatchEvent({ type: 'mousedown', target: parent.el.modalElement });
  parent.el.dispatchEvent({ type: 'click', target: parent.el });
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 1);
  parent.el.dispatchEvent({ type: 'mousedown', target: parent.el });
  parent.el.dispatchEvent({ type: 'click', target: parent.el });
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 0);
  assert.equal(fakeDocument.body.style.overflow, '');
  assert.equal(fakeDocument.app.inert, false);
});

test('modal onClose 抛错也不会泄漏滚动锁或背景 inert', () => {
  resetEnvironment('home', '/campus-life/index.html');
  currentUser = null;
  ui.mountShell({ active: 'home' });
  const dialog = ui.modal({ title: '回调异常', onClose() { throw new Error('expected'); } });
  assert.throws(() => dialog.close(), /expected/);
  assert.equal(fakeDocument.body.style.overflow, '');
  assert.equal(fakeDocument.app.inert, false);
  assert.equal(fakeDocument.getElementById('cl-overlays').children.length, 0);
});
