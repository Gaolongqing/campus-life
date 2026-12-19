import test from 'node:test';
import assert from 'node:assert/strict';
import { core } from '../src/core/store-core.js';
import { normalizeWordList, splitWords } from '../src/core/words.js';
import {
  MAX_TAGS, MAX_TAG_LEN, parseTags, validateTag, validateTagList,
  validateStudentId, validatePassword, validateNicknameFormat
} from '../src/modules/auth/rules.js';

test('兴趣标签与数据层共用分隔符，页面接受集合和归一化入库结果一致', () => {
  const input = '摄影, Citywalk，读书、音乐;电影';
  const accepted = parseTags(input);
  assert.deepEqual(accepted, ['摄影', 'Citywalk', '读书', '音乐', '电影']);
  assert.equal(validateTagList(accepted), '');
  assert.deepEqual(core.normalizeTags(accepted), accepted);
  assert.deepEqual(core.normalizeTags(input), accepted);
  assert.deepEqual(splitWords(['#C##', 'C#', '校园晚霞#', 42, null, {}]), ['C#', 'C#', '校园晚霞', '42']);
  assert.deepEqual(normalizeWordList('#Citywalk# #CITYWALK#', MAX_TAGS), ['Citywalk']);
});

test('标签按码点处理 Emoji，页面拒绝超长输入而数据层保留 12 码点截断兜底', () => {
  const twelve = '😀'.repeat(12);
  const thirteen = '😀'.repeat(13);
  assert.equal(MAX_TAG_LEN, 12);
  assert.equal(validateTag(twelve), '');
  assert.equal(validateTag(thirteen), '单个标签不超过 12 个字符');
  assert.deepEqual(core.normalizeTags([thirteen]), [twelve]);
  assert.equal(validateTagList([twelve]), '');
  assert.equal(validateTagList([thirteen]), '单个标签不超过 12 个字符');
});

test('auth/rules 标签数量、空值、大小写去重与原有账号规则边界不变', () => {
  assert.equal(MAX_TAGS, 5);
  assert.equal(validateTagList([]), '');
  assert.equal(validateTagList(['a', 'b', 'c', 'd', 'e']), '');
  assert.equal(validateTagList(['a', 'b', 'c', 'd', 'e', 'f']), '最多选择 5 个兴趣标签');
  assert.equal(validateTagList(['Citywalk', 'CITYWALK']), '该标签已添加');
  assert.equal(validateTag(''), '请输入标签内容');
  assert.equal(validateTagList(null), '标签格式不合法');
  assert.equal(validateStudentId('a1234', true), '');
  assert.equal(validateStudentId('a123', true), '学号需为 5–20 位字母或数字');
  assert.equal(validateStudentId('a'.repeat(20), true), '');
  assert.equal(validateStudentId('a'.repeat(21), true), '学号需为 5–20 位字母或数字');
  assert.equal(validateStudentId('admin', true), '该学号已被占用');
  assert.equal(validateStudentId('admin', false), '');
  assert.equal(validatePassword('a1'), '密码长度需为 6–32 位');
  assert.equal(validatePassword('abc123'), '');
  assert.equal(validatePassword('a1'.repeat(16)), '');
  assert.equal(validatePassword('a1'.repeat(16) + 'x'), '密码长度需为 6–32 位');
  assert.equal(validatePassword('abcdef'), '密码需同时包含字母和数字');
  assert.equal(validateNicknameFormat('小明'), '');
  assert.equal(validateNicknameFormat('小'), '昵称长度需为 2–16 个字符');
  assert.equal(validateNicknameFormat('小'.repeat(16)), '');
  assert.equal(validateNicknameFormat('小'.repeat(17)), '昵称长度需为 2–16 个字符');
});

test('search 在一次 prepareRead 快照上同时计算动态、用户与话题', async () => {
  const snapshot = {
    users: [{
      id: 'u01', studentId: '202400001', nickname: '校园同学', avatar: '', bio: '', tags: ['摄影'],
      role: 'student', createdAt: 1, lastActiveAt: 1, visitCount: 0, banned: null
    }],
    posts: [{
      id: 'p01', authorId: 'u01', content: '校园晚霞', images: [], topics: ['校园日常'], visibility: 'public',
      createdAt: 10, updatedAt: 10, likes: [], favorites: [], reposts: [], comments: [], status: 'normal'
    }],
    follows: [], checkins: {}, meta: { revision: 1 }
  };
  const originalPrepareRead = core.prepareRead;
  let reads = 0;
  core.prepareRead = async function () {
    reads++;
    return snapshot;
  };
  try {
    const { search } = await import('../src/modules/discover-admin/discover-data.js');
    const result = await search('校园', { viewerId: null });
    assert.equal(result.ok, true);
    assert.equal(reads, 1);
    assert.deepEqual(result.posts.items.map(post => post.id), ['p01']);
    assert.deepEqual(result.users.map(user => user.id), ['u01']);
    assert.deepEqual(result.topics, [{ topic: '校园日常', count: 1 }]);
  } finally {
    core.prepareRead = originalPrepareRead;
  }
});
