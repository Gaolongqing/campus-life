/* ============================================================
   荔园圈 · 本地与 CI 共用的静态检查（scripts/check.mjs）
   检查项：
   1. 10 个根 HTML 均有完整壳层 id、样式引用和唯一 ES Module 入口；
   2. HTML / JS 引用的本地样式、脚本、静态资源真实存在；
   3. 仓库文本不出现本机绝对路径；
   4. 页面/组件模块不得直接读写 localStorage / sessionStorage / IndexedDB；
   5. 5 个垂直模块的约定文件齐全。
   ============================================================ */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname, relative, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];

function fail(msg) { errors.push(msg); }
function read(file) { return readFileSync(resolve(ROOT, file), 'utf8'); }
function exists(file) { return existsSync(resolve(ROOT, file)); }

function walk(dir, exts, out = []) {
  const abs = resolve(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    const rel = join(dir, name);
    const st = statSync(resolve(ROOT, rel));
    if (st.isDirectory()) walk(rel, exts, out);
    else if (!exts || exts.includes(extname(name))) out.push(rel.replace(/\\/g, '/'));
  }
  return out;
}

/* ---------- 1. HTML 页面检查 ---------- */
const PAGES = {
  'index.html': { css: 'src/modules/feed/feed.css', js: 'src/modules/feed/page.js' },
  'login.html': { css: 'src/modules/auth/auth.css', js: 'src/modules/auth/page.js' },
  'register.html': { css: 'src/modules/auth/auth.css', js: 'src/modules/auth/page.js' },
  'forgot.html': { css: 'src/modules/auth/auth.css', js: 'src/modules/auth/page.js' },
  'publish.html': { css: 'src/modules/post/publish.css', js: 'src/modules/post/publish-page.js' },
  'post.html': { css: 'src/modules/post/post.css', js: 'src/modules/post/detail-page.js' },
  'profile.html': { css: 'src/modules/social/profile.css', js: 'src/modules/social/page.js' },
  'user.html': { css: 'src/modules/social/profile.css', js: 'src/modules/social/page.js' },
  'discover.html': { css: 'src/modules/discover-admin/discover.css', js: 'src/modules/discover-admin/discover-page.js' },
  'admin.html': { css: 'src/modules/discover-admin/admin.css', js: 'src/modules/discover-admin/admin-page.js' }
};
const SHELL_IDS = ['cl-sidebar', 'cl-topbar', 'cl-main', 'cl-bottomnav', 'cl-overlays'];
const BASE_CSS = ['src/styles/tokens.css', 'src/styles/base.css', 'src/styles/shell.css'];

function resolveLocalRef(ref) {
  if (!ref || /^(https?:|data:|mailto:|tel:|#)/.test(ref)) return null;
  const clean = ref.split(/[?#]/)[0];
  if (!clean) return null;
  if (clean.startsWith('/src/') || clean.startsWith('src/')) return clean.replace(/^\//, '');
  if (clean.startsWith('/assets/') || clean.startsWith('assets/')) return 'public/' + clean.replace(/^\//, '');
  return clean.replace(/^\//, '');
}

for (const [page, expected] of Object.entries(PAGES)) {
  if (!exists(page)) { fail('缺少页面文件：' + page); continue; }
  const html = read(page);

  for (const id of SHELL_IDS) {
    if (!html.includes('id="' + id + '"')) fail(page + ' 缺少壳层容器 #' + id);
  }

  const cssRefs = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map(m => m[1]);
  for (const base of BASE_CSS) {
    if (!cssRefs.includes('/' + base)) fail(page + ' 缺少全局样式引用 /' + base);
  }
  if (!cssRefs.includes('/' + expected.css)) fail(page + ' 缺少模块样式引用 /' + expected.css);
  for (const ref of cssRefs) {
    const local = resolveLocalRef(ref);
    if (local && !exists(local)) fail(page + ' 样式引用不存在：' + ref);
  }

  const moduleScripts = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g)].map(m => m[1]);
  if (moduleScripts.length !== 1) fail(page + ' 应只有 1 个 type="module" 入口脚本，实际 ' + moduleScripts.length + ' 个');
  if (moduleScripts[0] && moduleScripts[0] !== '/' + expected.js) fail(page + ' 入口应为 /' + expected.js + '，实际 ' + moduleScripts[0]);
  for (const ref of moduleScripts) {
    const local = resolveLocalRef(ref);
    if (local && !exists(local)) fail(page + ' 脚本引用不存在：' + ref);
  }
  if (/<script(?![^>]*type="module")[^>]*src=/.test(html)) fail(page + ' 仍存在非 ES Module 的脚本标签');

  const icon = (html.match(/<link[^>]+rel="icon"[^>]+href="([^"]+)"/) || [])[1];
  if (!icon) fail(page + ' 缺少 favicon');
  else {
    const local = resolveLocalRef(icon);
    if (local && !exists(local)) fail(page + ' favicon 不存在：' + icon);
  }
}

/* ---------- 2. 静态资源路径检查 ---------- */
const assets = read('src/core/seed.js');
for (const m of assets.matchAll(/'(assets\/[^']+)'/g)) {
  if (!exists('public/' + m[1])) fail('种子数据引用资源不存在：' + m[1]);
}

/* ---------- 3. 垂直模块约定文件检查 ---------- */
const MODULE_FILES = {
  feed: ['page.js', 'checkin.js', 'seen.js', 'feed.css'],
  auth: ['page.js', 'data.js', 'auth.css'],
  post: ['data.js', 'publish-page.js', 'detail-page.js', 'publish.css', 'post.css'],
  social: ['page.js', 'data.js', 'profile.css'],
  'discover-admin': ['data.js', 'discover-page.js', 'admin-page.js', 'discover.css', 'admin.css']
};
for (const [mod, files] of Object.entries(MODULE_FILES)) {
  for (const f of files) {
    if (!exists('src/modules/' + mod + '/' + f)) fail('模块 ' + mod + ' 缺少文件：' + f);
  }
}
if (!exists('src/core/storage.js') || !exists('src/core/store-core.js') || !exists('src/core/index.js')) {
  fail('src/core 公共层文件不完整');
}
const COMPONENT_FILES = [
  'icons.js', 'format.js', 'routing.js', 'theme.js', 'overlay.js',
  'post-card.js', 'image.js', 'shell.js'
];
for (const file of COMPONENT_FILES) {
  if (!exists('src/components/' + file)) fail('缺少 src/components/' + file);
}
if (exists('src/components/ui.js')) fail('旧聚合入口 src/components/ui.js 应已删除');

/* ---------- 4. 模块边界检查 ---------- */
const sourceFiles = walk('src', ['.js']);
for (const file of sourceFiles) {
  const code = read(file)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const isStorage = file === 'src/core/storage.js' || file === 'src/core/store-core.js';
  if (!isStorage) {
    if (/\blocalStorage\s*\./.test(code) || /\bsessionStorage\s*\./.test(code)) {
      fail(file + ' 不得直接访问 localStorage / sessionStorage，请走 core 的封装');
    }
    if (/\bindexedDB\s*\./.test(code)) {
      fail(file + ' 不得直接访问 IndexedDB，请走 core/storage.js 适配器');
    }
  }
  if (file.startsWith('src/modules/') && /window\.SY\b/.test(code)) {
    fail(file + ' 不得依赖 window.SY 全局对象，请使用 ES Module import');
  }
}

/* ---------- 5. 本机绝对路径检查 ---------- */
const textFiles = walk('.', ['.html', '.js', '.mjs', '.css', '.md', '.json', '.yml', '.yaml'])
  .filter(f => !f.startsWith('node_modules/') && !f.startsWith('dist/') && f !== 'package-lock.json');
for (const file of textFiles) {
  const text = read(file);
  if (/[A-Za-z]:\\Users\\|\\Users\\[^\\\s]+\\|\/home\/[^/\s]+\/|(?<![A-Za-z0-9_.-])\/Users\/[^/\s]+\//.test(text)) {
    fail(file + ' 包含本机绝对路径');
  }
}

/* ---------- 输出 ---------- */
if (errors.length) {
  console.error('静态检查未通过（' + errors.length + ' 项）：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('静态检查通过：' + Object.keys(PAGES).length + ' 个页面、' + sourceFiles.length + ' 个源码模块、5 个垂直模块结构正常。');