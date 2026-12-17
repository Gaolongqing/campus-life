import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CORE_URL = new URL('../src/core/index.js', import.meta.url).href;
const STORE_CORE_URL = new URL('../src/core/store-core.js', import.meta.url).href;

const STORAGE_HELPERS = String.raw`
class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k) { return this.map.has(String(k)) ? this.map.get(String(k)) : null; }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(String(k)); }
  clear() { this.map.clear(); }
}
`;

async function runNode(body) {
  const source = `
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
${STORAGE_HELPERS}
globalThis.window = globalThis;
globalThis.localStorage = new MemoryStorage();
globalThis.sessionStorage = new MemoryStorage();
globalThis.indexedDB = new IDBFactory();
${body}
`;
  try {
    const { stdout } = await execFileAsync(process.execPath, ['--input-type=module', '--eval', source], {
      cwd: ROOT, timeout: 15000, maxBuffer: 1024 * 1024
    });
    const lines = stdout.trim().split('\n');
    return JSON.parse(lines[lines.length - 1]);
  } catch (error) {
    throw new Error('隔离子进程失败：' + (error.stderr || '') + '\n' + (error.stdout || '') + '\n' + error.message);
  }
}

test('公开接口装配完整，签到内部工具与废弃接口不泄漏', async () => {
  const result = await runNode(`
const { store } = await import('./src/core/index.js');
await store.ready();
const expected = [
  'KEYS', 'on', 'off', 'ready', 'storageMode', 'resetDemo',
  'register', 'login', 'logout', 'currentUser', 'updateProfile', 'changePassword',
  'resetPasswordByStudentId', 'touchActive',
  'listPosts', 'getPost', 'createPost', 'updatePost', 'deletePost', 'toggleLike',
  'toggleFavorite', 'repost', 'addComment', 'deleteComment', 'saveDraft', 'getDraft', 'clearDraft',
  'getUser', 'follow', 'unfollow', 'isFollowing', 'getFollowStats', 'getFollowers',
  'getFollowing', 'getRecommendedUsers', 'touchVisit', 'visitUser',
  'search', 'getHotTopics', 'checkin', 'getCheckin', 'adminStats', 'takeDownPost',
  'restorePost', 'listUsers', 'banUser', 'unbanUser', 'resetUserProfile'
];
for (const name of expected) assert.ok(Object.hasOwn(store, name), name);
for (const name of ['cleanCheckinDates', 'calcCheckinStats', 'dayKey', 'dateFromKey', 'shiftDayKey', 'resetDb']) {
  assert.equal(store[name], undefined, name);
}
console.log(JSON.stringify({ publicContracts: expected.length }));
`);
  assert.equal(result.publicContracts, 48);
});

test('listPosts 严格校验范围、话题、用户与分页，公开写入口拒绝非法类型', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
const initialRevision = (await store.ready()).meta.revision;
const invalidScope = await store.listPosts({ scope: 'admin' });
assert.equal(invalidScope.ok, false);
assert.equal(invalidScope.error, '无效的动态查询范围');
assert.equal((await store.ready()).meta.revision, initialRevision);
assert.ok((await store.listPosts({})).total > 0);
assert.equal((await store.listPosts({ topic: '###' })).total, 0);
assert.equal((await store.listPosts({ topic: [] })).ok, true);
for (const scope of ['self', 'following', 'favorites']) {
  const empty = await store.listPosts({ scope: scope });
  assert.deepEqual(empty, { ok: true, items: [], total: 0, hasMore: false, page: 1, size: 6 });
}
assert.equal((await store.listPosts({ scope: 'user' })).error, '缺少目标用户 ID');
assert.equal((await store.listPosts({ scope: 'user', userId: '  ' })).ok, false);
assert.equal((await store.listPosts({ scope: 'user', userId: 'u_missing' })).total, 0);
const userPosts = await store.listPosts({ scope: 'user', userId: ' u02 ', size: 50 });
assert.ok(userPosts.items.every(post => post.authorId === 'u02'));
for (const opts of [{ page: '2abc', size: '2abc' }, { page: -2, size: -8 }, { page: 0, size: 0 }]) {
  const fallback = await store.listPosts(opts);
  assert.equal(fallback.page, 1);
  assert.equal(fallback.size, 6);
}
assert.equal((await store.listPosts({ size: 999 })).size, 50);
assert.equal((await store.listPosts({ page: 2.9, size: 7.8 })).page, 2);
assert.equal((await store.listPosts({ page: 2.9, size: 7.8 })).size, 7);
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
assert.equal((await store.createPost({ content: 'bad images', images: {} })).error, '图片列表格式不合法');
assert.equal((await store.updateProfile({ avatar: {} })).error, '头像地址不合法');
assert.equal((await store.addComment('p01', 'bad image', {})).error, '评论图片地址不合法');
const baseRegistration = { studentId: '202499902', password: 'abc123', nickname: '参数校验同学' };
assert.equal((await store.register({ ...baseRegistration, bio: 'x'.repeat(121) })).error, '个性签名最多 120 字');
assert.equal((await store.register({ ...baseRegistration, avatar: {} })).error, '头像地址不合法');
assert.equal((await store.follow('')).error, '缺少关注目标');
assert.equal((await store.follow('  ')).error, '缺少关注目标');
assert.equal((await store.follow('u01')).error, '不能关注自己');
console.log(JSON.stringify({ strictInputs: true }));
`);
  assert.equal(result.strictInputs, true);
});

test('viewerId 不可伪造，管理员可审阅但不能跨权限互动或编辑他人私密动态', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
assert.equal((await store.getPost('p17', 'u_admin')).forbidden, true);
assert.equal((await store.getPost('p12', 'u_admin')).forbidden, true);
const spoofedList = await store.listPosts({ includeHidden: true, viewerId: 'u_admin', size: 50 });
assert.equal(spoofedList.items.some(post => post.id === 'p17'), false);
await store.resetPasswordByStudentId('2024150102', 'abc123');
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
assert.equal((await store.getPost('p17')).ok, true);
const ownComment = await store.addComment('p17', '作者自己的评论');
assert.equal(ownComment.ok, true, ownComment.error);
store.logout();
assert.equal((await store.getPost('p17', 'u02')).forbidden, true);
assert.equal((await store.listPosts({ scope: 'user', userId: 'u02', viewerId: 'u02', size: 50 })).items.some(post => post.id === 'p17'), false);
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
assert.equal((await store.getPost('p12')).ok, true);
store.logout();
assert.equal((await store.getPost('p12', 'u01')).forbidden, true);
const adminLogin = await store.login({ studentId: 'admin', password: 'Campus@2027' });
assert.equal(adminLogin.ok, true, adminLogin.error);
assert.equal((await store.getPost('p12')).ok, true);
assert.equal((await store.getPost('p17')).ok, true);
assert.equal((await store.listPosts({ scope: 'all', size: 50 })).items.some(post => post.id === 'p17'), false);
const allForAdmin = await store.listPosts({ scope: 'all', includeHidden: true, size: 50 });
assert.equal(allForAdmin.total, 18);
assert.equal(allForAdmin.items.some(post => post.id === 'p17'), true);
for (const interaction of [
  store.toggleLike('p17'),
  store.toggleFavorite('p17'),
  store.repost('p17'),
  store.addComment('p17', '管理员越权评论'),
  store.updatePost('p17', { content: '管理员越权编辑' })
]) {
  const denied = await interaction;
  assert.equal(denied.ok, false, denied.error);
}
assert.equal((await store.takeDownPost('p17', '审阅测试')).ok, true);
const takenDownDetail = await store.getPost('p17');
assert.equal(takenDownDetail.ok, true);
assert.equal(takenDownDetail.canEdit, false);
assert.equal(takenDownDetail.canDelete, true);
store.logout();
assert.equal((await store.getPost('p17', 'u_admin')).forbidden, true);
assert.equal((await store.listPosts({ includeHidden: true, viewerId: 'u_admin', size: 50 })).items.some(post => post.id === 'p17'), false);
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
assert.equal((await store.deleteComment('p17', ownComment.comment.id)).ok, true);
assert.equal((await store.restorePost('p17')).ok, true);
assert.equal((await store.takeDownPost('p17', '删除审核现场')).ok, true);
assert.equal((await store.deletePost('p17')).ok, true);
assert.equal((await store.getPost('p17')).ok, false);
console.log(JSON.stringify({ reviewBoundary: true }));
`);
  assert.equal(result.reviewBoundary, true);
});

test('getPost 互动标记和编辑删除权限与真实写操作一致，下架后作者不能删除', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const created = await store.createPost({ content: '作者权限验证', visibility: 'private' });
const authorDetail = await store.getPost(created.post.id);
assert.equal(authorDetail.canEdit, true);
assert.equal(authorDetail.canDelete, true);
assert.equal((await store.updatePost(created.post.id, { content: '作者正常编辑' })).ok, true);
assert.equal((await store.deletePost(created.post.id)).ok, true);
store.logout();
await store.resetPasswordByStudentId('2024150102', 'abc123');
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
const readerDetail = await store.getPost('p01');
assert.equal(readerDetail.reposted, true);
assert.equal(readerDetail.canEdit, false);
assert.equal(readerDetail.canDelete, false);
assert.equal((await store.deletePost('p01')).ok, false);
const ownPrivateBefore = await store.getPost('p17');
const reposted = await store.repost('p17');
assert.equal(reposted.ok, true);
const ownPrivateAfter = await store.getPost('p17');
assert.equal(ownPrivateAfter.reposted, reposted.reposted);
assert.notEqual(ownPrivateAfter.reposted, ownPrivateBefore.reposted);
assert.equal(ownPrivateAfter.canEdit, true);
assert.equal(ownPrivateAfter.canDelete, true);
store.logout();
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
const adminDetail = await store.getPost('p01');
assert.equal(adminDetail.canEdit, false);
assert.equal(adminDetail.canDelete, true);
assert.equal((await store.takeDownPost('p01', '权限验证')).ok, true);
const adminTakenDown = await store.getPost('p01');
assert.equal(adminTakenDown.canEdit, false);
assert.equal(adminTakenDown.canDelete, true);
store.logout();
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const authorDeleteTakenDown = await store.deletePost('p01');
assert.equal(authorDeleteTakenDown.ok, false);
assert.equal(authorDeleteTakenDown.error, '已下架动态仅管理员可删除');
const authorDeleteCommentTakenDown = await store.deleteComment('p01', 'c_p01_1');
assert.equal(authorDeleteCommentTakenDown.ok, false);
assert.equal(authorDeleteCommentTakenDown.error, '已下架动态的评论仅管理员可删除');
store.logout();
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
const commenterDeleteTakenDown = await store.deleteComment('p01', 'c_p01_1');
assert.equal(commenterDeleteTakenDown.ok, false);
assert.equal(commenterDeleteTakenDown.error, '已下架动态的评论仅管理员可删除');
store.logout();
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
assert.equal((await store.deleteComment('p01', 'c_p01_1')).ok, true);
console.log(JSON.stringify({ actionFlags: true }));
`);
  assert.equal(result.actionFlags, true);
});

test('visitUser 游客和他访静默累计，自访幂等；签到拒绝游客、代签和事件对象', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
let changeCount = 0;
store.on('change', () => changeCount++);
const beforeGuestVisit = store.getUser('u02');
const guestVisit = await store.visitUser('u02');
assert.equal(guestVisit.visitCount, beforeGuestVisit.visitCount + 1);
assert.equal(store.getUser('u02').lastActiveAt, beforeGuestVisit.lastActiveAt);
assert.equal(changeCount, 0);
for (const bad of ['', '  ', {}, { type: 'click', target: {} }]) {
  assert.equal((await store.visitUser(bad)).ok, false);
}
assert.equal((await store.visitUser('u_missing')).error, '用户不存在');
assert.equal((await store.checkin('u01')).error, '登录后才能签到');
const guestCalendar = await store.getCheckin();
assert.equal(guestCalendar.ok, true);
assert.equal(guestCalendar.calendar.length, 28);
assert.ok(guestCalendar.calendar.every(day => !day.checked));
assert.equal(guestCalendar.total, 0);
assert.equal(guestCalendar.streak, 0);
assert.equal(guestCalendar.longest, 0);
assert.equal((await store.getCheckin('u01')).ok, false);
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const beforeSelf = store.currentUser().visitCount;
const beforeSelfRevision = (await store.ready()).meta.revision;
const selfVisit = await store.visitUser(' u01 ');
assert.equal(selfVisit.visitCount, beforeSelf);
assert.equal((await store.ready()).meta.revision, beforeSelfRevision);
assert.equal((await store.checkin('u02')).error, '只能为当前登录账号签到');
assert.equal((await store.checkin({ type: 'click', target: {} })).error, '签到参数不合法');
assert.equal((await store.checkin(null)).error, '签到参数不合法');
await new Promise(resolve => setTimeout(resolve, 5));
const beforeCheckinActive = store.currentUser().lastActiveAt;
const checked = await store.checkin();
assert.equal(checked.ok, true, checked.error);
assert.equal(checked.already, false);
assert.ok(store.currentUser().lastActiveAt > beforeCheckinActive);
const checkedRevision = (await store.ready()).meta.revision;
const repeated = await store.checkin(' u01 ');
assert.equal(repeated.ok, true);
assert.equal(repeated.already, true);
assert.equal((await store.ready()).meta.revision, checkedRevision);
assert.equal((await store.getCheckin('u01')).checkedToday, true);
assert.equal((await store.getCheckin('u02')).ok, false);
console.log(JSON.stringify({ visitAndCheckin: true }));
`);
  assert.equal(result.visitAndCheckin, true);
});

test('签到日期按合法唯一日清洗，后台忽略管理员、孤儿、重复、非法与未来日期', async () => {
  const result = await runNode(`
const { createSeed } = await import('./src/core/seed.js');
const { KEYS, initStore } = await import('./src/core/store-core.js');
function pad(n) { return String(n).padStart(2, '0'); }
function key(date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); }
function shift(date, days) { const next = new Date(date); next.setDate(next.getDate() + days); return key(next); }
const nowDate = new Date();
const today = key(nowDate);
const yesterday = shift(nowDate, -1);
const twoDaysAgo = shift(nowDate, -2);
const future = shift(nowDate, 1);
const seed = createSeed(Date.now());
const checkins = {
  u01: [today, today, yesterday, twoDaysAgo, '2026-02-31', future, 'bad'],
  u02: [today, today],
  u_admin: [today],
  u_orphan: [yesterday]
};
globalThis.localStorage.setItem(KEYS.DB, JSON.stringify({ users: seed.users, posts: seed.posts, follows: seed.follows, checkins: checkins, meta: seed.meta }));
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const own = await store.getCheckin();
assert.equal(own.total, 3);
assert.equal(own.longest, 3);
assert.equal(own.streak, 3);
assert.equal(own.checkedToday, true);
assert.equal(own.calendar.filter(day => day.checked).length, 3);
store.logout();
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
const stats = await store.adminStats();
assert.equal(stats.ok, true, stats.error);
assert.equal(stats.stats.checkins, 4);
console.log(JSON.stringify({ cleanedCheckins: stats.stats.checkins }));
`);
  assert.equal(result.cleanedCheckins, 4);
});

test('推荐用户共同兴趣优先、标签大小写等价、封禁即时过滤且游客 limit 安全回退', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
await store.updateProfile({ tags: ['CITYWALK', '摄影'] });
const recommended = await store.getRecommendedUsers(20);
const ids = recommended.items.map(user => user.id);
assert.ok(ids.indexOf('u07') > -1 && ids.indexOf('u05') > -1);
assert.ok(ids.indexOf('u07') < ids.indexOf('u05'));
const u07 = recommended.items.find(user => user.id === 'u07');
const u05 = recommended.items.find(user => user.id === 'u05');
assert.deepEqual(u07.commonTags, ['Citywalk', '摄影']);
assert.equal(u07.reason, '共同兴趣：Citywalk · 摄影');
assert.deepEqual(u05.commonTags, []);
store.logout();
assert.equal((await store.getRecommendedUsers(0)).items.length, 3);
assert.equal((await store.getRecommendedUsers(-5)).items.length, 3);
assert.equal((await store.getRecommendedUsers('2abc')).items.length, 3);
assert.equal((await store.getRecommendedUsers(999)).items.length, 7);
assert.equal((await store.getRecommendedUsers(1)).items.length, 1);
assert.ok((await store.getRecommendedUsers(20)).items.every(user => user.role !== 'admin'));
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
assert.equal((await store.banUser('u07', '推荐过滤测试', 1)).ok, true);
store.logout();
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const afterBan = await store.getRecommendedUsers(20);
assert.equal(afterBan.items.some(user => user.id === 'u07'), false);
console.log(JSON.stringify({ recommendations: true }));
`);
  assert.equal(result.recommendations, true);

  const deterministic = await runNode(`
const { createSeed } = await import('./src/core/seed.js');
const { KEYS, initStore } = await import('./src/core/store-core.js');
const seed = createSeed(Date.now());
seed.follows = [];
seed.users.forEach(user => { user.tags = []; user.lastActiveAt = 1; });
globalThis.localStorage.setItem(KEYS.DB, JSON.stringify({ users: seed.users, posts: seed.posts, follows: [], checkins: {}, meta: seed.meta }));
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
const first = await store.getRecommendedUsers(20);
const second = await store.getRecommendedUsers(20);
assert.deepEqual(first.items.map(user => user.id), ['u01', 'u02', 'u03', 'u04', 'u05', 'u06', 'u07']);
assert.deepEqual(second.items.map(user => user.id), first.items.map(user => user.id));
console.log(JSON.stringify({ deterministic: true }));
`);
  assert.equal(deterministic.deterministic, true);
});

test('后台在架统计随下架恢复联动，临时封禁到期输出一致且治理操作幂等', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
const users = await store.listUsers();
assert.equal(users.total, 8);
assert.equal(users.studentTotal, 7);
assert.equal(users.items.some(user => user.id === 'u_admin'), true);
const adminOnly = await store.listUsers({ keyword: 'ADMIN' });
assert.equal(adminOnly.total, 1);
assert.equal(adminOnly.studentTotal, 0);
const beforeStats = (await store.adminStats()).stats;
assert.equal(beforeStats.users, 7);
assert.ok((await store.adminStats()).latestUsers.every(user => user.role !== 'admin'));
const detail = await store.getPost('p01');
const startOfToday = new Date();
startOfToday.setHours(0, 0, 0, 0);
assert.equal((await store.takeDownPost('p01', '统计联动')).ok, true);
const hiddenStatsResult = await store.adminStats();
const hiddenStats = hiddenStatsResult.stats;
assert.equal(hiddenStats.posts, beforeStats.posts - 1);
assert.equal(hiddenStats.hiddenPosts, beforeStats.hiddenPosts + 1);
assert.equal(hiddenStats.comments, beforeStats.comments - detail.post.comments.length);
assert.equal(hiddenStats.likes, beforeStats.likes - detail.post.likes.length);
assert.equal(hiddenStats.favorites, beforeStats.favorites - detail.post.favorites.length);
assert.equal(hiddenStats.reposts, beforeStats.reposts - detail.post.reposts.length);
assert.equal(hiddenStats.topics, beforeStats.topics - 2);
const expectedTodayDelta = detail.post.createdAt >= startOfToday.getTime() ? 1 : 0;
assert.equal(hiddenStats.todayPosts, beforeStats.todayPosts - expectedTodayDelta);
assert.equal(hiddenStatsResult.latestPosts.some(post => post.id === 'p01'), true);
assert.equal((await store.restorePost('p01')).ok, true);
const restoredStats = (await store.adminStats()).stats;
for (const name of ['posts', 'hiddenPosts', 'todayPosts', 'comments', 'likes', 'favorites', 'reposts', 'topics']) {
  assert.equal(restoredStats[name], beforeStats[name], name);
}
let revision = (await store.ready()).meta.revision;
assert.equal((await store.restorePost('p01')).ok, true);
assert.equal((await store.unbanUser('u02')).ok, true);
assert.equal((await store.ready()).meta.revision, revision);
for (const days of ['abc', Infinity, 5000, true]) {
  assert.equal((await store.banUser('u02', '非法天数', days)).error, '封禁天数不合法');
}
assert.equal((await store.ready()).meta.revision, revision);
const banned = await store.banUser('u02', '   ', 0);
assert.equal(banned.ok, true);
assert.equal(banned.user.banned.reason, '违反社区规范');
assert.equal((await store.unbanUser('u02')).ok, true);
revision = (await store.ready()).meta.revision;
await store.unbanUser('u02');
assert.equal((await store.ready()).meta.revision, revision);
assert.equal((await store.takeDownPost('p01', '  ')).ok, true);
revision = (await store.ready()).meta.revision;
await store.takeDownPost('p01', '');
assert.equal((await store.ready()).meta.revision, revision);
await store.restorePost('p01');
assert.equal((await store.banUser('u03', '短封禁', 0.000001)).ok, true);
await new Promise(resolve => setTimeout(resolve, 120));
assert.equal(store.getUser('u03').banned, null);
const listedExpired = await store.listUsers();
assert.equal(listedExpired.items.find(user => user.id === 'u03').banned, null);
assert.equal((await store.adminStats()).stats.bannedUsers, 0);
console.log(JSON.stringify({ adminContracts: true }));
`);
  assert.equal(result.adminContracts, true);
});

test('密码重置和封禁在同毫秒吊销旧会话，新登录与改密轮换保持有效', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const fixedNow = 1766000000000;
Date.now = () => fixedNow;
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const oldSession = JSON.parse(globalThis.sessionStorage.getItem('sy_session'));
assert.equal((await store.resetPasswordByStudentId('2024150101', 'newpass123')).ok, true);
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(oldSession));
assert.equal(store.currentUser(), null);
const freshLogin = await store.login({ studentId: '2024150101', password: 'newpass123' });
assert.equal(freshLogin.ok, true, freshLogin.error);
const rotatedBase = JSON.parse(globalThis.sessionStorage.getItem('sy_session'));
assert.ok(rotatedBase.loginAt >= oldSession.loginAt + 1);
assert.equal((await store.changePassword('newpass123', 'final123')).ok, true);
const rotated = JSON.parse(globalThis.sessionStorage.getItem('sy_session'));
assert.ok(rotated.loginAt > rotatedBase.loginAt);
assert.equal(store.currentUser().id, 'u01');
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(rotatedBase));
assert.equal(store.currentUser(), null);
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(rotated));
assert.equal(store.currentUser().id, 'u01');
await store.resetPasswordByStudentId('2024150102', 'abc123');
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
const bannedOldSession = JSON.parse(globalThis.sessionStorage.getItem('sy_session'));
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
const adminSession = JSON.parse(globalThis.sessionStorage.getItem('sy_session'));
assert.equal((await store.banUser('u02', '同毫秒封禁', 0)).ok, true);
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(bannedOldSession));
assert.equal(store.currentUser(), null);
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(adminSession));
assert.equal((await store.unbanUser('u02')).ok, true);
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
store.logout();
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
await store.banUser('u03', '封禁期重置', 1);
assert.equal((await store.resetPasswordByStudentId('2024150103', 'abc123')).error, '该账号处于封禁期，暂不支持自助重置密码');
console.log(JSON.stringify({ sessionRotation: true }));
`);
  assert.equal(result.sessionRotation, true);

  const epochGuard = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123', remember: true })).ok, true);
const digest = globalThis.crypto.subtle.digest.bind(globalThis.crypto.subtle);
globalThis.crypto.subtle.digest = async function (...args) {
  await new Promise(resolve => setTimeout(resolve, 60));
  return digest(...args);
};
const pendingChange = store.changePassword('abc123', 'newpass456');
await new Promise(resolve => setTimeout(resolve, 10));
store.logout();
const relogin = await store.login({ studentId: '2024150101', password: 'abc123', remember: true });
assert.equal(relogin.ok, true, relogin.error);
const changeRes = await pendingChange;
assert.equal(changeRes.ok, false);
assert.equal(store.currentUser()?.id, 'u01');
assert.ok(globalThis.localStorage.getItem('sy_session'));
console.log(JSON.stringify({ epochProtected: true }));
`);
  assert.equal(epochGuard.epochProtected, true);
});

test('草稿接口拒绝非法 uid、非对象与循环引用，并清理损坏持久化值', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
for (const uid of ['', '  ', null, 0, {}]) {
  assert.equal(store.saveDraft(uid, { content: 'bad' }), false);
  assert.equal(store.getDraft(uid), null);
  assert.equal(store.clearDraft(uid), false);
}
for (const draft of [[], 1, 'text', new Date()]) assert.equal(store.saveDraft('u01', draft), false);
const circular = {};
circular.self = circular;
assert.equal(store.saveDraft('u01', circular), false);
assert.equal(store.saveDraft(' u01 ', { content: 'valid' }), true);
assert.deepEqual(store.getDraft('u01'), { content: 'valid' });
for (const raw of ['{broken', '[1,2]', '42']) {
  globalThis.localStorage.setItem('sy_draft_u01', raw);
  assert.equal(store.getDraft('u01'), null);
  assert.equal(globalThis.localStorage.getItem('sy_draft_u01'), null);
}
assert.equal(store.saveDraft('u01', { content: 'clear' }), true);
assert.equal(store.clearDraft(' u01 '), true);
assert.equal(store.getDraft('u01'), null);
console.log(JSON.stringify({ draftSafety: true }));
`);
  assert.equal(result.draftSafety, true);
});

const WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require('node:worker_threads');
class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k) { return this.map.has(String(k)) ? this.map.get(String(k)) : null; }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(String(k)); }
}
class SharedMemoryStorage {
  constructor(buffer) {
    this.lengthView = new Int32Array(buffer, 0, 1);
    this.payload = new Uint8Array(buffer, 4);
  }
  readMap() {
    const length = Atomics.load(this.lengthView, 0);
    if (!length) return {};
    return JSON.parse(new TextDecoder().decode(this.payload.slice(0, length)));
  }
  writeMap(map) {
    const encoded = new TextEncoder().encode(JSON.stringify(map));
    if (encoded.length > this.payload.length) throw new Error('shared storage quota');
    this.payload.set(encoded);
    Atomics.store(this.lengthView, 0, encoded.length);
  }
  get length() { return Object.keys(this.readMap()).length; }
  key(i) { return Object.keys(this.readMap())[i] ?? null; }
  getItem(k) {
    const map = this.readMap();
    const key = String(k);
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
  }
  setItem(k, v) { const map = this.readMap(); map[String(k)] = String(v); this.writeMap(map); }
  removeItem(k) { const map = this.readMap(); delete map[String(k)]; this.writeMap(map); }
}
globalThis.window = globalThis;
globalThis.localStorage = new SharedMemoryStorage(workerData.sharedBuffer);
globalThis.sessionStorage = new MemoryStorage();
let store;
const authEvents = [];
async function command(message) {
  if (message.type === 'login') return store.login({ studentId: message.studentId, password: message.password, remember: false });
  if (message.type === 'resetPassword') return store.resetPasswordByStudentId(message.studentId, message.password);
  if (message.type === 'changePassword') return store.changePassword(message.oldPassword, message.newPassword);
  if (message.type === 'logout') return store.logout();
  if (message.type === 'current') return store.currentUser();
  if (message.type === 'authEvents') return authEvents;
  if (message.type === 'clearAuthEvents') { authEvents.length = 0; return true; }
  if (message.type === 'session') return {
    local: globalThis.localStorage.getItem('sy_session'),
    temporary: globalThis.sessionStorage.getItem('sy_session')
  };
  if (message.type === 'setSession') {
    globalThis.localStorage.removeItem('sy_session');
    globalThis.sessionStorage.removeItem('sy_session');
    if (message.session) {
      const storage = message.session.remember ? globalThis.localStorage : globalThis.sessionStorage;
      storage.setItem('sy_session', JSON.stringify(message.session));
    }
    return true;
  }
  throw new Error('unknown worker command: ' + message.type);
}
(async () => {
  const imported = await import(workerData.coreUrl);
  const coreModule = await import(workerData.storeCoreUrl);
  store = imported.store;
  await coreModule.initStore({ storageMode: 'localStorage' });
  store.on('auth', event => authEvents.push(event));
  parentPort.postMessage({ type: 'ready' });
  parentPort.on('message', async message => {
    try { parentPort.postMessage({ id: message.id, value: await command(message) }); }
    catch (error) { parentPort.postMessage({ id: message.id, error: error.stack || String(error) }); }
  });
})().catch(error => parentPort.postMessage({ type: 'fatal', error: error.stack || String(error) }));
`;

function createTab(sharedBuffer) {
  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    workerData: { coreUrl: CORE_URL, storeCoreUrl: STORE_CORE_URL, sharedBuffer: sharedBuffer }
  });
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => {
    worker.on('message', message => {
      if (message.type === 'ready') resolve();
      if (message.type === 'fatal') reject(new Error(message.error));
      if (message.id && pending.has(message.id)) {
        const handlers = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) handlers.reject(new Error(message.error));
        else handlers.resolve(message.value);
      }
    });
    worker.on('error', reject);
  });
  async function call(type, extra = {}) {
    await ready;
    const id = ++nextId;
    const response = new Promise((resolve, reject) => pending.set(id, { resolve: resolve, reject: reject }));
    worker.postMessage({ id: id, type: type, ...extra });
    return response;
  }
  return { worker: worker, ready: ready, call: call, sharedBuffer: sharedBuffer };
}

async function waitFor(check, timeout = 3000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('等待跨标签页同步超时');
}

test('双 Worker 改密平滑轮换且旧会话失效，重置学号密码不登出其它账号', async () => {
  const first = createTab(new SharedArrayBuffer(2 * 1024 * 1024));
  let second;
  try {
    await first.ready;
    await first.call('resetPassword', { studentId: '2024150101', password: 'abc123' });
    const login = await first.call('login', { studentId: '2024150101', password: 'abc123' });
    assert.equal(login.ok, true, login.error);
    const oldSession = JSON.parse((await first.call('session')).temporary);
    second = createTab(first.sharedBuffer);
    await second.ready;
    await waitFor(async () => (await second.call('current'))?.id === 'u01');
    await first.call('clearAuthEvents');
    await second.call('clearAuthEvents');
    const changed = await first.call('changePassword', { oldPassword: 'abc123', newPassword: 'final456' });
    assert.equal(changed.ok, true, changed.error);
    const rotatedSession = JSON.parse((await first.call('session')).temporary);
    assert.ok(rotatedSession.loginAt > oldSession.loginAt);
    assert.equal((await first.call('current')).id, 'u01');
    await waitFor(async () => {
      const raw = (await second.call('session')).temporary;
      return raw && JSON.parse(raw).loginAt === rotatedSession.loginAt;
    });
    assert.equal((await second.call('current')).id, 'u01');
    assert.equal((await first.call('authEvents')).some(event => event.user === null), false);
    assert.equal((await second.call('authEvents')).some(event => event.user === null), false);
    await first.call('setSession', { session: oldSession });
    assert.equal(await first.call('current'), null);
    assert.equal((await second.call('current')).id, 'u01');
  } finally {
    await first.worker.terminate();
    if (second) await second.worker.terminate();
  }

  const firstReset = createTab(new SharedArrayBuffer(2 * 1024 * 1024));
  let secondReset;
  try {
    await firstReset.ready;
    secondReset = createTab(firstReset.sharedBuffer);
    await secondReset.ready;
    const u01Session = { userId: 'u01', loginAt: Date.now(), remember: false };
    const u02Session = { userId: 'u02', loginAt: Date.now(), remember: false };
    await firstReset.call('setSession', { session: u01Session });
    await secondReset.call('setSession', { session: u02Session });
    assert.equal((await firstReset.call('current')).id, 'u01');
    assert.equal((await secondReset.call('current')).id, 'u02');
    await secondReset.call('clearAuthEvents');
    const reset = await firstReset.call('resetPassword', { studentId: '2024150101', password: 'final456' });
    assert.equal(reset.ok, true, reset.error);
    assert.equal(await firstReset.call('current'), null);
    await waitFor(async () => (await secondReset.call('current'))?.id === 'u02');
    assert.equal((await secondReset.call('current')).id, 'u02');
    assert.equal((await secondReset.call('authEvents')).some(event => event.user === null), false);
    const secondSession = JSON.parse((await secondReset.call('session')).temporary);
    assert.deepEqual(secondSession, u02Session);
  } finally {
    await firstReset.worker.terminate();
    if (secondReset) await secondReset.worker.terminate();
  }
});
