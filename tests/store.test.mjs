/* 数据层与存储适配器单元测试（npm test）
   使用 fake-indexeddb 在 Node 中模拟浏览器 IndexedDB。 */
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k) { return this.map.has(String(k)) ? this.map.get(String(k)) : null; }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(String(k)); }
  clear() { this.map.clear(); }
}

globalThis.window = globalThis;
globalThis.localStorage = new MemoryStorage();
globalThis.sessionStorage = new MemoryStorage();
globalThis.indexedDB = new IDBFactory();

const { store } = await import('../src/core/index.js');
const { createStorageAdapter, createIndexedDbAdapter } = await import('../src/core/storage.js');
let createdPostId = null;

before(async () => {
  await store.ready();
});

test('启动：优先使用 IndexedDB 并写入种子数据', async () => {
  assert.equal(await store.ready(), undefined);
  assert.equal(store.storageMode(), 'indexeddb');
  const listed = await store.listPosts({ size: 50 });
  assert.equal(listed.ok, true);
  assert.ok(listed.total >= 10);

  const adapter = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB });
  const loaded = await adapter.load();
  assert.ok(loaded && loaded.meta);
  assert.ok(Array.isArray(loaded.users) && loaded.users.length >= 8);
  assert.ok(Array.isArray(loaded.posts) && loaded.posts.length >= 10);
});

test('存储适配器：IndexedDB 持久化与 localStorage 回退', async () => {
  const idb = createIndexedDbAdapter({ indexedDB: globalThis.indexedDB, dbName: 'campus-life-test', key: 'demo' });
  await idb.save({ hello: 'world', list: [1, 2, 3] });
  const got = await idb.load();
  assert.deepEqual(got, { hello: 'world', list: [1, 2, 3] });
  await idb.clear();
  assert.equal(await idb.load(), null);

  const local = createStorageAdapter({ mode: 'localStorage', key: 'sy_test_fallback' });
  await local.save({ fallback: true });
  assert.deepEqual(await local.load(), { fallback: true });
  await local.clear();
  assert.equal(await local.load(), null);
});

test('账号：注册、登录冻结计数、记住我与退出', async () => {
  const reg = await store.register({ studentId: '202499901', password: 'Test1234', nickname: '测试同学', tags: ['测试', '校园'] });
  assert.equal(reg.ok, true, reg.error);
  assert.equal(store.currentUser().nickname, '测试同学');

  store.logout();
  assert.equal(store.currentUser(), null);

  const wrong = await store.login({ studentId: '202499901', password: 'Wrong1234' });
  assert.equal(wrong.ok, false);
  assert.match(wrong.error, /attempts left/);

  const remembered = await store.login({ studentId: '202499901', password: 'Test1234', remember: true });
  assert.equal(remembered.ok, true, remembered.error);
  assert.ok(globalThis.localStorage.getItem('sy_session'));
  assert.equal(store.currentUser().studentId, '202499901');

  store.logout();
  assert.equal(globalThis.localStorage.getItem('sy_session'), null);

  const temp = await store.login({ studentId: '202499901', password: 'Test1234', remember: false });
  assert.equal(temp.ok, true, temp.error);
  assert.ok(globalThis.sessionStorage.getItem('sy_session'));
});

test('会话：记住我 7 天有效，超过 7 天自动失效并清除', async () => {
  const day = 24 * 3600 * 1000;
  const remembered = await store.login({ studentId: '202499901', password: 'Test1234', remember: true });
  assert.equal(remembered.ok, true, remembered.error);
  const uid = store.currentUser().id;
  assert.ok(globalThis.localStorage.getItem('sy_session'));

  // 6 天内仍保持登录
  globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: uid, loginAt: Date.now() - 6 * day, remember: true }));
  assert.equal(store.currentUser().id, uid);

  // 超过 7 天自动失效，且清除本地会话
  globalThis.localStorage.setItem('sy_session', JSON.stringify({ userId: uid, loginAt: Date.now() - 8 * day, remember: true }));
  assert.equal(store.currentUser(), null);
  assert.equal(globalThis.localStorage.getItem('sy_session'), null);

  // 重新登录，保证后续用例处于登录态
  const again = await store.login({ studentId: '202499901', password: 'Test1234', remember: false });
  assert.equal(again.ok, true, again.error);
  assert.equal(store.currentUser().id, uid);
});

test('动态：发布、详情、点赞、收藏、转发、评论与关注', async () => {
  const created = await store.createPost({
    content: '测试动态：今天在荔园散步 #校园日常',
    topics: ['校园日常'],
    visibility: 'public'
  });
  assert.equal(created.ok, true, created.error);
  const postId = created.post.id;
  createdPostId = postId;

  const detail = await store.getPost(postId);
  assert.equal(detail.ok, true, detail.error);
  assert.equal(detail.post.content, '测试动态：今天在荔园散步 #校园日常');
  assert.equal(detail.post.author.nickname, '测试同学');

  const liked = await store.toggleLike(postId);
  assert.equal(liked.ok, true);
  assert.equal(liked.liked, true);
  assert.equal(liked.likeCount, 1);

  const fav = await store.toggleFavorite(postId);
  assert.equal(fav.ok, true);
  assert.equal(fav.favorited, true);

  const rep = await store.repost(postId);
  assert.equal(rep.ok, true);
  assert.equal(rep.reposted, true);

  const comment = await store.addComment(postId, '第一条评论');
  assert.equal(comment.ok, true, comment.error);
  assert.equal(comment.commentCount, 1);

  const listed = await store.listPosts({ scope: 'all', keyword: '测试动态', page: 1, size: 10 });
  assert.equal(listed.ok, true);
  assert.ok(listed.items.some(p => p.id === postId));

  const me = store.currentUser();
  const recommended = await store.getRecommendedUsers(20);
  assert.equal(recommended.ok, true);
  const other = recommended.items.find(u => u.id !== me.id);
  assert.ok(other);
  const followed = await store.follow(other.id);
  assert.equal(followed.ok, true, followed.error);
  assert.equal(store.isFollowing(other.id), true);
  const stats = await store.getFollowStats(other.id);
  assert.equal(stats.ok, true);
  assert.equal(stats.isFollowing, true);
  const myStats = await store.getFollowStats(me.id);
  assert.equal(myStats.following, 1);
});

test('个人资料：updateProfile 校验失败不修改内存，也不会被后续持久化写入', async () => {
  const before = store.currentUser();
  const failed = await store.updateProfile({ nickname: '新的昵称', bio: 'x'.repeat(121) });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /120/);
  assert.equal(store.currentUser().nickname, before.nickname);

  // 触发一次其他写操作，确认失败请求没有污染后续落库结果
  const liked = await store.toggleLike(createdPostId);
  assert.equal(liked.ok, true);
  const persisted = await createIndexedDbAdapter({ indexedDB: globalThis.indexedDB }).load();
  assert.equal(persisted.users.find(u => u.id === before.id).nickname, before.nickname);

  const updated = await store.updateProfile({ nickname: '新昵称OK', bio: '合法签名' });
  assert.equal(updated.ok, true, updated.error);
  assert.equal(store.currentUser().nickname, '新昵称OK');
  const restored = await store.updateProfile({ nickname: before.nickname, bio: before.bio });
  assert.equal(restored.ok, true, restored.error);
});

test('访问量：visitUser 给被访问用户 +1，touchVisit 只给自己 +1', async () => {
  const me = store.currentUser();
  const recommended = await store.getRecommendedUsers(20);
  assert.equal(recommended.ok, true);
  const target = recommended.items.find(u => u.id !== me.id);
  assert.ok(target);
  const beforeTarget = target.visitCount || 0;
  const beforeMe = me.visitCount || 0;

  const visited = await store.visitUser(target.id);
  assert.equal(visited.ok, true, visited.error);
  assert.equal(visited.visitCount, beforeTarget + 1);
  assert.equal(store.getUser(target.id).visitCount, beforeTarget + 1);
  assert.equal(store.currentUser().visitCount, beforeMe);
  const persisted = await createIndexedDbAdapter({ indexedDB: globalThis.indexedDB }).load();
  assert.equal(persisted.users.find(u => u.id === target.id).visitCount, beforeTarget + 1);

  const missing = await store.visitUser('u_not_exist');
  assert.equal(missing.ok, false);
  const empty = await store.visitUser('');
  assert.equal(empty.ok, false);

  assert.equal(store.touchVisit(), true);
  assert.equal(store.currentUser().visitCount, beforeMe + 1);
});

test('发现与后台：搜索、热门话题、签到、草稿、重置演示', async () => {
  const searched = await store.search('测试动态', { page: 1, size: 10 });
  assert.equal(searched.ok, true);
  assert.ok(searched.posts.items.length >= 1);

  const topics = await store.getHotTopics(6);
  assert.equal(topics.ok, true);
  assert.ok(topics.items.some(t => t.topic === '校园日常'));

  const first = await store.checkin();
  assert.equal(first.ok, true, first.error);
  assert.equal(first.checkedToday, true);
  const second = await store.checkin();
  assert.equal(second.ok, true);
  assert.equal(second.already, true);

  const uid = store.currentUser().id;
  assert.equal(store.saveDraft(uid, { content: '草稿内容' }), true);
  assert.deepEqual(store.getDraft(uid), { content: '草稿内容' });
  store.clearDraft(uid);
  assert.equal(store.getDraft(uid), null);

  const denied = await store.adminStats();
  assert.equal(denied.ok, false);

  const reset = await store.resetDemo();
  assert.equal(reset.ok, true);
  assert.equal(await store.ready(), undefined);
  assert.equal((await store.getPost(createdPostId)).ok, false);
  const persisted = await createIndexedDbAdapter({ indexedDB: globalThis.indexedDB }).load();
  assert.equal(persisted.posts.some(p => p.id === createdPostId), false);
});