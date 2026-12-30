import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeNext, currentNext, loginHref } from '../src/components/routing.js';
import { formatDateTime, timeAgo, avatar } from '../src/components/format.js';
import { imageList, postCard } from '../src/components/post-card.js';
import { store } from '../src/core/index.js';

const APP_PAGES = ['index.html', 'publish.html', 'post.html', 'profile.html', 'user.html', 'discover.html', 'admin.html'];

function student(id = 'u01', nickname = '林同学') {
  return { id, role: 'student', nickname, avatar: '', studentId: '2024150101' };
}

function withCurrentUser(user, run) {
  const original = store.currentUser;
  store.currentUser = () => user;
  try {
    return run();
  } finally {
    store.currentUser = original;
  }
}

test('sanitizeNext 只保留七个应用页及查询锚点，兼容同级相对路径与长中文参数', () => {
  for (const page of APP_PAGES) assert.equal(sanitizeNext(page), page);
  assert.equal(sanitizeNext(' post.html?id=p01#c1 '), 'post.html?id=p01#c1');
  assert.equal(sanitizeNext('./post.html?id=p01#c1'), 'post.html?id=p01#c1');
  assert.equal(sanitizeNext('index.html?q=1'), 'index.html?q=1');
  const long = 'discover.html?q=' + encodeURIComponent('荔园'.repeat(15));
  assert.ok(long.length > 200 && long.length < 1024);
  assert.equal(sanitizeNext(long), long);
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
  for (const value of rejected) assert.equal(sanitizeNext(value), '', String(value));
});

test('currentNext 与 loginHref 归一目录根、认证页回跳和默认首页 canonical 链接', () => {
  assert.equal(currentNext(null), 'index.html');
  assert.equal(currentNext({ pathname: '/campus-life/', search: '?q=abc', hash: '#top' }), 'index.html?q=abc#top');
  assert.equal(currentNext({ pathname: '/', search: '', hash: '' }), 'index.html');
  assert.equal(currentNext({ pathname: '/campus-life/login.html', search: '?next=post.html%3Fid%3Dp05', hash: '' }), 'post.html?id=p05');
  assert.equal(currentNext({ pathname: '/campus-life/LOGIN.HTML', search: '?next=login.html', hash: '' }), 'index.html');
  assert.equal(currentNext({ pathname: '/campus-life/foo.html', search: '?x=1', hash: '' }), 'index.html');
  assert.equal(loginHref('index.html'), 'login.html');
  assert.equal(loginHref('index.html?from=nav'), 'login.html?next=index.html%3Ffrom%3Dnav');
  assert.equal(loginHref('profile.html?tab=favorites'), 'login.html?next=profile.html%3Ftab%3Dfavorites');
  assert.equal(loginHref('https://evil.example'), 'login.html');
});

test('时间、头像与图片列表对非法输入安全退化，Emoji 首字完整且资源路径归一', () => {
  withCurrentUser(null, () => {
    for (const invalid of [undefined, NaN, 'bad', 1e20, null, {}]) {
      assert.equal(formatDateTime(invalid), 'Unknown time');
      assert.equal(timeAgo(invalid), 'Unknown time');
      assert.doesNotThrow(() => postCard({ id: 'p_bad', authorId: 'u02', createdAt: invalid, likes: {}, favorites: null, topics: '', comments: {}, images: {} }));
    }
  });
  assert.match(formatDateTime('2026-01-02T03:04:00.000Z'), /^2026-01-02 \d{2}:\d{2}$/);
  assert.match(avatar({ nickname: '🌸小满', avatar: '' }), />🌸</);
  assert.doesNotMatch(avatar({ nickname: '🌸小满', avatar: '' }), /�/);
  assert.match(avatar({ nickname: '同学', avatar: '/assets/a.jpg' }), /src="assets\/a.jpg"/);
  assert.match(avatar({ nickname: '同学', avatar: './assets/a.jpg' }), /src="assets\/a.jpg"/);
  assert.match(avatar({ nickname: '同学', avatar: 'javascript:alert(1)' }), /<span/);
  const images = imageList({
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
  assert.deepEqual(imageList({ images: ['assets/'], coverIndex: 0 }), []);
  assert.deepEqual(imageList({ images: {}, coverIndex: 'bad' }), []);
});

test('postCard 输出合法 ISO 与已编辑标记，本人和他人链接分流，脏数组不崩溃', () => {
  withCurrentUser(student('u01'), () => {
    const createdAt = Date.UTC(2026, 0, 2, 3, 4, 5);
    const own = postCard({
      id: 'p01', authorId: 'u01', author: student('u01'), createdAt, updatedAt: createdAt + 6001,
      content: '测试', likes: ['u01'], favorites: [], topics: ['摄影'], comments: [{}], images: []
    });
    assert.match(own, new RegExp('datetime="' + new Date(createdAt).toISOString().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'));
    assert.match(own, /Edited/);
    assert.match(own, /cl-post-avatar-link" href="profile.html"/);
    assert.match(own, /cl-post-name" href="profile.html"/);
    assert.doesNotMatch(own, /NaN|Invalid Date/);
    const other = postCard({ id: 'p02', authorId: 'u02', createdAt: 'bad', updatedAt: 'bad', likes: {}, favorites: {}, topics: {}, comments: {}, images: {} });
    assert.match(other, /user.html\?id=u02/);
    assert.match(other, /Unknown time/);
    assert.doesNotMatch(other, /datetime=|Edited|NaN|Invalid Date/);
  });
});
