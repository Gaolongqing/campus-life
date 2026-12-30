import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../', import.meta.url));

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
assert.equal(await store.ready(), undefined);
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
for (const name of ['cleanCheckinDates', 'calcCheckinStats', 'dayKey', 'dateFromKey', 'shiftDayKey', 'listPostsIn', 'resetDb']) {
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
assert.equal(await initStore({ storageMode: 'localStorage' }), undefined);
const { createLocalDbAdapter } = await import('./src/core/storage.js');
const currentRevision = async () => (await createLocalDbAdapter().load()).meta.revision;
const initialRevision = await currentRevision();
const invalidScope = await store.listPosts({ scope: 'admin' });
assert.equal(invalidScope.ok, false);
assert.equal(invalidScope.error, 'Invalid post query scope');
assert.equal(await currentRevision(), initialRevision);
assert.ok((await store.listPosts()).total > 0);
assert.ok((await store.listPosts({})).total > 0);
assert.equal((await store.listPosts({ topic: '###' })).total, 0);
assert.equal((await store.listPosts({ topic: [] })).ok, true);
for (const scope of ['self', 'following', 'favorites']) {
  const empty = await store.listPosts({ scope: scope });
  assert.deepEqual(empty, { ok: true, items: [], total: 0, hasMore: false, page: 1, size: 6 });
}
assert.equal((await store.listPosts({ scope: 'user' })).error, 'Missing target user ID');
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
assert.equal((await store.createPost({ content: 'bad images', images: {} })).error, 'Invalid image list');
assert.equal((await store.updateProfile({ avatar: {} })).error, 'Invalid avatar URL');
assert.equal((await store.addComment('p01', 'bad image', {})).error, 'Invalid comment image URL');
const baseRegistration = { studentId: '202499902', password: 'abc123', nickname: '参数校验同学' };
assert.equal((await store.register({ ...baseRegistration, bio: 'x'.repeat(121) })).error, 'Bio must be at most 120 characters');
assert.equal((await store.register({ ...baseRegistration, avatar: {} })).error, 'Invalid avatar URL');
assert.equal((await store.follow('')).error, 'Missing follow target');
assert.equal((await store.follow('  ')).error, 'Missing follow target');
assert.equal((await store.follow('u01')).error, 'You cannot follow yourself');
console.log(JSON.stringify({ strictInputs: true }));
`);
  assert.equal(result.strictInputs, true);
});

test('关注与取关统一清洗目标 ID，空目标和游客操作明确失败', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
assert.equal((await store.unfollow('u05')).error, 'Please log in first');
assert.equal((await store.unfollow('  ')).error, 'Missing follow target');
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
for (const targetId of ['', '  ', null, 0, {}, true]) {
  assert.equal((await store.unfollow(targetId)).error, 'Missing follow target');
}
assert.equal((await store.follow(' u05 ')).ok, true);
assert.equal(store.isFollowing('u05'), true);
assert.equal((await store.unfollow(' u05 ')).ok, true);
assert.equal(store.isFollowing('u05'), false);
console.log(JSON.stringify({ followInputCleaning: true }));
`);
  assert.equal(result.followInputCleaning, true);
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
assert.equal(authorDeleteTakenDown.error, 'Only administrators can delete a taken-down post');
const authorDeleteCommentTakenDown = await store.deleteComment('p01', 'c_p01_1');
assert.equal(authorDeleteCommentTakenDown.ok, false);
assert.equal(authorDeleteCommentTakenDown.error, 'Only administrators can delete comments on a taken-down post');
store.logout();
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
const commenterDeleteTakenDown = await store.deleteComment('p01', 'c_p01_1');
assert.equal(commenterDeleteTakenDown.ok, false);
assert.equal(commenterDeleteTakenDown.error, 'Only administrators can delete comments on a taken-down post');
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
const { createLocalDbAdapter } = await import('./src/core/storage.js');
const currentRevision = async () => (await createLocalDbAdapter().load()).meta.revision;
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
assert.equal((await store.visitUser('u_missing')).error, 'User not found');
assert.equal((await store.checkin('u01')).error, 'Log in to check in');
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
const beforeSelfRevision = await currentRevision();
const selfVisit = await store.visitUser(' u01 ');
assert.equal(selfVisit.visitCount, beforeSelf);
assert.equal(await currentRevision(), beforeSelfRevision);
assert.equal((await store.checkin('u02')).error, 'You can only check in for the currently logged-in account');
assert.equal((await store.checkin({ type: 'click', target: {} })).error, 'Invalid check-in parameters');
assert.equal((await store.checkin(null)).error, 'Invalid check-in parameters');
await new Promise(resolve => setTimeout(resolve, 5));
const beforeCheckinActive = store.currentUser().lastActiveAt;
const checked = await store.checkin();
assert.equal(checked.ok, true, checked.error);
assert.equal(checked.already, false);
assert.ok(store.currentUser().lastActiveAt > beforeCheckinActive);
const checkedRevision = await currentRevision();
const repeated = await store.checkin(' u01 ');
assert.equal(repeated.ok, true);
assert.equal(repeated.already, true);
assert.equal(await currentRevision(), checkedRevision);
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

test('推荐与搜索过滤封禁用户，解封后恢复且游客 limit 安全回退', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
await store.resetPasswordByStudentId('2024150101', 'abc123');
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
await store.updateProfile({ tags: ['CITYWALK', 'Photography'] });
const recommended = await store.getRecommendedUsers(20);
const ids = recommended.items.map(user => user.id);
assert.ok(ids.indexOf('u07') > -1 && ids.indexOf('u05') > -1);
assert.ok(ids.indexOf('u07') < ids.indexOf('u05'));
const u07 = recommended.items.find(user => user.id === 'u07');
const u05 = recommended.items.find(user => user.id === 'u05');
assert.deepEqual(u07.commonTags, ['Citywalk', 'Photography']);
assert.equal(u07.reason, 'Common interest: Citywalk · Photography');
assert.deepEqual(u05.commonTags, []);
store.logout();
assert.equal((await store.getRecommendedUsers(0)).items.length, 3);
assert.equal((await store.getRecommendedUsers(-5)).items.length, 3);
assert.equal((await store.getRecommendedUsers('2abc')).items.length, 3);
assert.equal((await store.getRecommendedUsers(999)).items.length, 7);
assert.equal((await store.getRecommendedUsers(1)).items.length, 1);
assert.ok((await store.getRecommendedUsers(20)).items.every(user => user.role !== 'admin'));
assert.ok((await store.search('Gu Bei')).users.some(user => user.id === 'u07'));
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
assert.equal((await store.banUser('u07', '推荐过滤测试', 1)).ok, true);
store.logout();
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
const afterBan = await store.getRecommendedUsers(20);
assert.equal(afterBan.items.some(user => user.id === 'u07'), false);
assert.equal((await store.search('Gu Bei')).users.some(user => user.id === 'u07'), false);
store.logout();
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
assert.equal((await store.unbanUser('u07')).ok, true);
store.logout();
assert.equal((await store.login({ studentId: '2024150101', password: 'abc123' })).ok, true);
assert.ok((await store.search('Gu Bei')).users.some(user => user.id === 'u07'));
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

test('后台封禁严格区分永久与临时天数，可控时钟验证到期且治理操作幂等', async () => {
  const result = await runNode(`
let fixedNow = 1766000000000;
Date.now = () => fixedNow;
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
const { createLocalDbAdapter } = await import('./src/core/storage.js');
const currentRevision = async () => (await createLocalDbAdapter().load()).meta.revision;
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
let revision = await currentRevision();
assert.equal((await store.restorePost('p01')).ok, true);
assert.equal((await store.unbanUser('u02')).ok, true);
assert.equal(await currentRevision(), revision);
for (const days of [0, -1, 1.5, '', true, false, 'abc', NaN, Infinity, -Infinity, 5000]) {
  assert.equal((await store.banUser('u02', '非法天数', days)).error, 'Invalid ban duration');
}
assert.equal(await currentRevision(), revision);
const banned = await store.banUser('u02', '   ');
assert.equal(banned.ok, true);
assert.equal(banned.user.banned.reason, 'Violation of community guidelines');
assert.equal(banned.user.banned.until, 0);
assert.equal((await store.unbanUser('u02')).ok, true);
const nullBanned = await store.banUser('u02', '永久封禁', null);
assert.equal(nullBanned.ok, true);
assert.equal(nullBanned.user.banned.until, 0);
assert.equal((await store.unbanUser('u02')).ok, true);
const stringDaysBanned = await store.banUser('u02', '数字字符串兼容', '7');
assert.equal(stringDaysBanned.ok, true);
assert.equal(stringDaysBanned.user.banned.until, fixedNow + 7 * 24 * 3600 * 1000);
assert.equal((await store.unbanUser('u02')).ok, true);
revision = await currentRevision();
await store.unbanUser('u02');
assert.equal(await currentRevision(), revision);
assert.equal((await store.takeDownPost('p01', '  ')).ok, true);
revision = await currentRevision();
await store.takeDownPost('p01', '');
assert.equal(await currentRevision(), revision);
await store.restorePost('p01');
const temporaryBan = await store.banUser('u03', '短封禁', 1);
assert.equal(temporaryBan.ok, true);
assert.equal(temporaryBan.user.banned.until, fixedNow + 24 * 3600 * 1000);
fixedNow += 24 * 3600 * 1000 + 1;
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
assert.equal((await store.banUser('u02', '同毫秒封禁')).ok, true);
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(bannedOldSession));
assert.equal(store.currentUser(), null);
globalThis.sessionStorage.setItem('sy_session', JSON.stringify(adminSession));
assert.equal((await store.unbanUser('u02')).ok, true);
assert.equal((await store.login({ studentId: '2024150102', password: 'abc123' })).ok, true);
store.logout();
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
await store.banUser('u03', '封禁期重置', 1);
assert.equal((await store.resetPasswordByStudentId('2024150103', 'abc123')).error, 'This account is banned and cannot reset its password');
console.log(JSON.stringify({ sessionRevocation: true }));
`);
  assert.equal(result.sessionRevocation, true);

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

test('getPost 返回 canInteract 与失败原因码 code', async () => {
  const result = await runNode(`
const { initStore } = await import('./src/core/store-core.js');
const { store } = await import('./src/core/index.js');
await initStore({ storageMode: 'localStorage' });
const missing = await store.getPost('p_missing');
assert.equal(missing.ok, false);
assert.equal(missing.code, 'POST_NOT_FOUND');
const guestPrivate = await store.getPost('p17');
assert.equal(guestPrivate.ok, false);
assert.equal(guestPrivate.code, 'POST_FORBIDDEN');
assert.equal(guestPrivate.forbidden, true);
const guestPublic = await store.getPost('p01');
assert.equal(guestPublic.ok, true);
assert.equal(guestPublic.canInteract, true);
assert.equal((await store.login({ studentId: 'admin', password: 'Campus@2027' })).ok, true);
const adminPrivate = await store.getPost('p17');
assert.equal(adminPrivate.ok, true);
assert.equal(adminPrivate.canInteract, false);
assert.equal((await store.takeDownPost('p01', 'canInteract 验证')).ok, true);
const adminTakenDown = await store.getPost('p01');
assert.equal(adminTakenDown.ok, true);
assert.equal(adminTakenDown.canInteract, false);
store.logout();
const guestTakenDown = await store.getPost('p01');
assert.equal(guestTakenDown.ok, false);
assert.equal(guestTakenDown.code, 'POST_TAKEN_DOWN');
assert.equal(guestTakenDown.forbidden, true);
console.log(JSON.stringify({ postDetailContract: true }));
`);
  assert.equal(result.postDetailContract, true);
});
