import { test, expect } from '@playwright/test';
import {
  login, loginAndOpen, openStorePage, openSessionStorePage, callStore, currentUser
} from './helpers.js';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZrXsAAAAASUVORK5CYII=',
  'base64'
);

async function fillContent(page, value) {
  await page.locator('#publish-content').fill(value);
}

async function addTopic(page, value, useEnter = false) {
  const input = page.locator('#publish-topic-input');
  await input.fill(value);
  if (useEnter) await input.press('Enter');
  else await page.locator('#publish-add-topic').click();
}

test('未登录访问发布页与编辑页都会跳登录并保留回跳地址', async ({ page }) => {
  await page.goto('/publish.html');
  await expect(page).toHaveURL(/\/login\.html\?next=publish\.html$/);
  await page.goto('/publish.html?id=p01');
  await expect(page).toHaveURL(/\/login\.html\?next=publish\.html%3Fid%3Dp01$/);
});

test('发布纯文本后跳详情页，话题与首页可见内容一致', async ({ page }) => {
  await loginAndOpen(page, '/publish.html');
  const content = '浏览器纯文本发布';
  await fillContent(page, content);
  await addTopic(page, '校园晚霞');
  await addTopic(page, '校园晚霞');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveCount(1);
  await addTopic(page, '散步', true);
  await expect(page.locator('#publish-count')).toHaveText(`${content.length}/1000`);
  await expect(page.locator('#publish-topics .cl-chip')).toHaveText(['校园晚霞', '散步']);
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  await expect(page.locator('.post-detail-body')).toHaveText(content);
  await expect(page.locator('.post-detail-topics .cl-chip')).toHaveText(['校园晚霞', '散步']);

  await page.goto('/index.html');
  await expect(page.locator('#feed-list')).toContainText('浏览器纯文本发布');
  await expect(page.locator('#feed-list [data-post-id]').first().locator('.feed-card-topic')).toHaveText(['校园晚霞', '散步']);
});

test('上传图与链接图都能发布，封面调序跟随且键盘焦点恢复', async ({ page }) => {
  await loginAndOpen(page, '/publish.html');
  await page.locator('#publish-files').setInputFiles({
    name: 'one.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG
  });
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(1);
  const badImageUrl = new URL('/assets/seed/not-found.jpg', page.url()).href;
  await page.locator('#publish-link-input').fill(badImageUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('#publish-image-message')).toContainText('could not be loaded');
  await expect(page.locator('.pub-image-item')).toHaveCount(1);
  await expect(page.locator('#publish-link-input')).toHaveValue(badImageUrl);

  const imageUrl = new URL('/assets/seed/s01.jpg', page.url()).href;
  await page.locator('#publish-link-input').fill(imageUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(2);

  const second = page.locator('.pub-image-item').nth(1);
  await second.locator('[data-image-action="cover"]').click();
  await expect(second.locator('.pub-image-cover')).toHaveText('Cover');
  await second.locator('[data-image-action="move-left"]').click();
  const first = page.locator('.pub-image-item').first();
  await expect(first.locator('.pub-image-cover')).toHaveText('Cover');
  await expect(first.locator('[data-image-action="remove"]')).toBeFocused();

  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  await expect(page.locator('.post-detail-images img')).toHaveCount(2);
  await expect(page.locator('.post-detail-images img').first()).toHaveAttribute('src', imageUrl);
});

test('草稿刷新恢复，检测外部修改后暂停，切号清空页面并只冲刷到旧账号', async ({ page }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  await fillContent(page, '刷新后恢复的草稿');
  await addTopic(page, '阅读');
  await expect(page.locator('#publish-draft-status')).toHaveText('Draft saved');
  await page.reload();
  await expect(page.locator('#publish-content')).toHaveValue('刷新后恢复的草稿');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveText(['阅读']);

  expect((await callStore(page, 'saveDraft', 'u01', {
    content: '另一标签页的新版本', topics: [], visibility: 'private'
  }))).toBe(true);
  await fillContent(page, '本页不能覆盖另一标签页');
  await expect(page.locator('#publish-draft-notice')).toContainText('autosave is paused');
  expect((await callStore(page, 'getDraft', 'u01')).content).toBe('另一标签页的新版本');

  await page.reload();
  await expect(page.locator('#publish-content')).toHaveValue('另一标签页的新版本');
  await fillContent(page, '切号前写入旧账号的草稿');
  await expect(page.locator('#publish-draft-status')).toHaveText('Draft saved');
  const switched = await callStore(page, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  });
  expect(switched.ok).toBe(true);
  await expect(page).toHaveURL(/\/publish\.html$/);
  await expect(page.locator('#publish-account-notice')).toBeVisible();
  await expect(page.locator('#publish-content')).toHaveValue('');
  await expect(page.locator('#publish-submit')).toBeDisabled();
  expect((await currentUser(page))?.id).toBe('u02');
  expect((await callStore(page, 'getDraft', 'u01')).content).toBe('切号前写入旧账号的草稿');
});

test('编辑模式回填并保存，无改动时直接返回且不写 updatedAt', async ({ page }) => {
  await loginAndOpen(page, '/post.html?id=p01');
  await expect(page.locator('.post-detail-edit')).toBeVisible();
  await page.locator('.post-detail-edit').click();
  await expect(page).toHaveURL(/\/publish\.html\?id=p01$/);
  await expect(page.locator('#publish-form')).toBeVisible();
  await expect(page.locator('#publish-content')).not.toHaveValue('');
  await fillContent(page, '编辑模式浏览器回归 #更新#');
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=p01$/);
  await expect(page.locator('.post-detail-body')).toHaveText('编辑模式浏览器回归 #更新#');
  await expect(page.locator('.post-detail-head')).toContainText('Edited');
  const afterEdit = await callStore(page, 'getPost', 'p01');

  await page.locator('.post-detail-edit').click();
  await expect(page.locator('#publish-content')).toHaveValue('编辑模式浏览器回归 #更新#');
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=p01$/);
  await expect(page.locator('.post-detail-edit')).toBeVisible();
  const after = await callStore(page, 'getPost', 'p01');
  expect(after.post.updatedAt).toBe(afterEdit.post.updatedAt);
});

test('编辑保存失败保留输入，重新载入最新内容需要二次确认', async ({ page }) => {
  await loginAndOpen(page, '/publish.html?id=p01');
  await expect(page.locator('#publish-form')).toBeVisible();
  const latest = await page.locator('#publish-content').inputValue();
  await page.evaluate(() => {
    window.SY.store.updatePost = async () => ({ ok: false, error: '注入编辑保存失败' });
  });
  await fillContent(page, '失败时仍需保留的修改');
  await page.locator('#publish-submit').click();
  await expect(page.locator('#publish-submit-error')).toContainText('注入编辑保存失败');
  await expect(page.locator('#publish-content')).toHaveValue('失败时仍需保留的修改');

  await page.locator('#publish-reload-latest').click();
  await expect(page.getByRole('dialog', { name: 'Reload the latest content?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('#publish-content')).toHaveValue('失败时仍需保留的修改');
  await page.locator('#publish-reload-latest').click();
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.locator('#publish-content')).toHaveValue(latest);
});

test('非作者与已下架动态不能进入编辑器', async ({ page }) => {
  await loginAndOpen(page, '/publish.html?id=p01', '2024150102');
  await expect(page.locator('.cl-empty-title')).toHaveText('You cannot edit this post');
  await expect(page.locator('#publish-form')).toBeHidden();

  const created = await callStore(page, 'createPost', { content: '等待下架的编辑权限回归' });
  expect(created.ok).toBe(true);
  await callStore(page, 'logout');
  await login(page, 'admin');
  expect((await callStore(page, 'takeDownPost', created.post.id, '测试下架')).ok).toBe(true);
  await callStore(page, 'logout');
  await login(page, '2024150102');
  await page.goto(`/publish.html?id=${created.post.id}`);
  await expect(page.locator('.cl-empty-title')).toHaveText('Taken-down posts cannot be edited');
  await expect(page.locator('#publish-form')).toBeHidden();
});

test('重复提交只创建一条动态，忙碌期间按钮同步禁用', async ({ page }) => {
  await loginAndOpen(page, '/publish.html');
  const content = '重复点击只提交一次浏览器回归';
  await fillContent(page, content);
  await page.evaluate(() => {
    const store = window.SY.store;
    const original = store.createPost;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    window.__publishCreateProbe = { calls: 0, release };
    store.createPost = async function (...args) {
      window.__publishCreateProbe.calls += 1;
      await gate;
      return original.apply(this, args);
    };
    const form = document.getElementById('publish-form');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#publish-submit')).toBeDisabled();
  await expect(page.locator('#publish-submit')).toHaveText('Publishing…');
  expect(await page.evaluate(() => window.__publishCreateProbe.calls)).toBe(1);
  await page.evaluate(() => window.__publishCreateProbe.release());
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  const list = await callStore(page, 'listPosts', { keyword: content, size: 50 });
  expect(list.total).toBe(1);
});

test('空白发布页离页不写草稿，另一标签页首次输入不误判冲突', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  const second = await context.newPage();
  await openStorePage(second, '/publish.html');
  await expect(second.locator('#publish-form')).toBeVisible();

  await page.goto('/index.html');
  expect(await callStore(page, 'getDraft', 'u01')).toBeNull();
  await fillContent(second, '另一标签页第一次输入');
  await expect(second.locator('#publish-draft-status')).toHaveText('Draft saved');
  await expect(second.locator('#publish-draft-notice')).toBeHidden();
  expect((await callStore(second, 'getDraft', 'u01')).content).toBe('另一标签页第一次输入');

  await fillContent(second, '');
  await expect(second.locator('#publish-draft-status')).toHaveText('Draft is saved automatically as you type');
  expect(await callStore(second, 'getDraft', 'u01')).toBeNull();
  await second.close();
});

test('编辑保存失败后切号会露出锁定表单并清除错误恢复区', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html?id=p01', '2024150101', { remember: true });
  await expect(page.locator('#publish-form')).toBeVisible();
  await page.evaluate(() => {
    window.SY.store.updatePost = async () => ({ ok: false, error: '切号前的保存失败' });
  });
  await fillContent(page, '切号后不能残留的失败修改');
  await page.locator('#publish-submit').click();
  await expect(page.locator('#publish-submit-error')).toBeVisible();
  await expect(page.locator('#publish-reload-latest')).toBeVisible();

  const second = await context.newPage();
  await openSessionStorePage(second);
  const switched = await callStore(second, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  });
  expect(switched.ok).toBe(true);
  await expect(page).toHaveURL(/\/publish\.html\?id=p01$/);
  await expect(page.locator('#publish-account-notice')).toBeVisible();
  await expect(page.locator('#publish-form')).toBeVisible();
  await expect(page.locator('#publish-submit-error')).toBeHidden();
  await expect(page.locator('#publish-reload-latest')).toBeHidden();
  await expect(page.locator('#publish-draft-notice')).toBeHidden();
  await expect(page.locator('#pub-stage')).toBeEmpty();
  await expect(page.locator('#publish-content')).toBeDisabled();
  await expect(page.locator('input[name="visibility"]').first()).toBeDisabled();
  await second.close();
});

test('提交前发现未广播的会话变化时锁定页面且不创建动态', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined, configurable: true });
    window.addEventListener('storage', event => {
      if (event.key === 'sy_session' || event.key === 'sy_db_rev') event.stopImmediatePropagation();
    }, true);
  });
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  const content = '会话已变化但不能发到新账号';
  await fillContent(page, content);
  const second = await context.newPage();
  await openSessionStorePage(second);
  const switched = await callStore(second, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  });
  expect(switched.ok).toBe(true);
  await expect(page.locator('#publish-account-notice')).toBeHidden();

  await page.locator('#publish-submit').click();
  await expect(page.locator('#publish-account-notice')).toBeVisible();
  await expect(page.locator('#publish-content')).toHaveValue('');
  expect((await currentUser(page))?.id).toBe('u02');
  const list = await callStore(page, 'listPosts', { keyword: content, size: 50 });
  expect(list.total).toBe(0);
  await second.close();
});

test('编辑种子动态只改可见范围仍保留原话题', async ({ page }) => {
  await loginAndOpen(page, '/publish.html?id=p01');
  await expect(page.locator('#publish-form')).toBeVisible();
  const content = await page.locator('#publish-content').inputValue();
  const before = await callStore(page, 'getPost', 'p01');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveText(before.post.topics);
  await page.locator('input[name="visibility"][value="private"]').check();
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=p01$/);
  const result = await callStore(page, 'getPost', 'p01');
  expect(result.ok).toBe(true);
  expect(result.post.content).toBe(content.trim());
  expect(result.post.visibility).toBe('private');
  expect(result.post.topics).toEqual(['CampusSunset', 'Snapshots']);
});

test('话题最多 5 个，第 6 个被拒绝且不入列', async ({ page }) => {
  await loginAndOpen(page, '/publish.html');
  for (const topic of ['阅读', '摄影', '运动', '音乐', '电影']) await addTopic(page, topic);
  await expect(page.locator('#publish-topics .cl-chip')).toHaveCount(5);
  await addTopic(page, '旅行');
  await expect(page.locator('#publish-topic-message')).toHaveText('You can add up to 5 topics');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveCount(5);
  await expect(page.locator('#publish-topic-count')).toHaveText('5/5');
});

test('话题拒绝超长与非法字符，重复话题忽略大小写', async ({ page }) => {
  await loginAndOpen(page, '/publish.html');
  await addTopic(page, 'Citywalk');
  await addTopic(page, 'citywalk');
  await expect(page.locator('#publish-topic-message')).toHaveText('This topic has already been added');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveCount(1);

  await addTopic(page, '😀'.repeat(13));
  await expect(page.locator('#publish-topic-message')).toHaveText('Each topic must be at most 12 characters');
  await addTopic(page, '校园 晚霞');
  await expect(page.locator('#publish-topic-message')).toHaveText('Topics cannot contain spaces, commas or #');
  await addTopic(page, '#校园');
  await expect(page.locator('#publish-topic-message')).toHaveText('Topics cannot contain spaces, commas or #');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveCount(1);
});

test('删除话题 chip 后提交不再包含被删话题', async ({ page }) => {
  await loginAndOpen(page, '/publish.html');
  await fillContent(page, '删除话题后的提交结果');
  await addTopic(page, '保留话题');
  await addTopic(page, '删除我');
  await page.getByRole('button', { name: 'Remove topic 删除我', exact: true }).click();
  await expect(page.locator('#publish-topics .cl-chip')).toHaveText(['保留话题']);
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  const postId = new URL(page.url()).searchParams.get('id');
  const result = await callStore(page, 'getPost', postId);
  expect(result.post.topics).toEqual(['保留话题']);
});

test('正文中的井号文本不会生成话题', async ({ page }) => {
  await loginAndOpen(page, '/publish.html');
  await fillContent(page, '正文只写 #校园晚霞# 不代表选择话题');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveCount(0);
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  const postId = new URL(page.url()).searchParams.get('id');
  const result = await callStore(page, 'getPost', postId);
  expect(result.post.topics).toEqual([]);
});

test('带图草稿刷新后保持图片顺序与封面，发布成功清除草稿', async ({ page }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  await fillContent(page, '带图草稿恢复后发布');
  await page.locator('#publish-files').setInputFiles({
    name: 'draft.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG
  });
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(1);
  const imageUrl = new URL('/assets/seed/s02.jpg', page.url()).href;
  await page.locator('#publish-link-input').fill(imageUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(2);

  await page.locator('.pub-image-item').nth(1).locator('[data-image-action="cover"]').click();
  await page.locator('.pub-image-item').first().locator('[data-image-action="move-right"]').click();
  await expect(page.locator('.pub-image-item').first().locator('.pub-image-cover')).toHaveText('Cover');
  await expect(page.locator('#publish-draft-status')).toHaveText('Draft saved');
  const before = await page.locator('.pub-image-item img').evaluateAll(images => images.map(image => image.getAttribute('src')));
  const disk = await callStore(page, 'getDraft', 'u01');
  expect(disk.images.map(image => image.src)).toEqual(before);
  expect(disk.coverIndex).toBe(0);
  expect(typeof disk.updatedAt).toBe('number');

  await page.reload();
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(2);
  await expect(page.locator('#publish-content')).toHaveValue('带图草稿恢复后发布');
  expect(await page.locator('.pub-image-item img').evaluateAll(images => images.map(image => image.getAttribute('src')))).toEqual(before);
  await expect(page.locator('.pub-image-item').first().locator('.pub-image-cover')).toHaveText('Cover');
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  await expect.poll(() => page.locator('.post-detail-images img').evaluateAll(images => images.map(image => image.getAttribute('src')))).toEqual(before);
  expect(await callStore(page, 'getDraft', 'u01')).toBeNull();
});

test('纯图片、旧格式与含非法图片的草稿都能按归一化结果恢复', async ({ page }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  const imageUrl = new URL('/assets/seed/s03.jpg', page.url()).href;
  await page.locator('#publish-link-input').fill(imageUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(1);
  await expect(page.locator('#publish-draft-status')).toHaveText('Draft saved');
  await page.reload();
  await expect(page.locator('#publish-content')).toHaveValue('');
  await expect(page.locator('.pub-image-item[data-status="ready"] img')).toHaveAttribute('src', imageUrl);
  await expect(page.locator('#publish-submit')).toBeEnabled();

  expect(await callStore(page, 'saveDraft', 'u01', {
    content: '旧版文字草稿', topics: ['阅读'], visibility: 'friends'
  })).toBe(true);
  await page.reload();
  await expect(page.locator('#publish-content')).toHaveValue('旧版文字草稿');
  await expect(page.locator('#publish-topics .cl-chip')).toHaveText(['阅读']);
  await expect(page.locator('input[name="visibility"][value="friends"]')).toBeChecked();
  await expect(page.locator('.pub-image-item')).toHaveCount(0);

  expect(await callStore(page, 'saveDraft', 'u01', {
    content: '清洗图片草稿',
    images: [
      { src: 'assets/seed/s01.jpg', kind: 'upload' },
      { src: 'javascript:alert(1)', kind: 'link' },
      { src: 'assets/seed/s02.jpg', kind: 'link' },
      { src: 'assets/seed/s04.jpg', kind: 'upload' }
    ],
    coverIndex: 2,
    topics: [],
    visibility: 'public',
    updatedAt: 1
  })).toBe(true);
  await page.reload();
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(3);
  expect(await page.locator('.pub-image-item img').evaluateAll(images => images.map(image => image.getAttribute('src')))).toEqual([
    'assets/seed/s01.jpg', 'assets/seed/s02.jpg', 'assets/seed/s04.jpg'
  ]);
  await expect(page.locator('.pub-image-item').nth(1).locator('.pub-image-cover')).toHaveText('Cover');
});

test('草稿配额不足时降级保正文，连续保存不误报冲突且发布后清空', async ({ page }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  await page.evaluate(() => {
    const store = window.SY.store;
    const original = store.saveDraft;
    window.__restoreDraftSave = () => { store.saveDraft = original; };
    store.saveDraft = function (uid, draft) {
      if (draft.images?.length) return false;
      return original.call(this, uid, draft);
    };
  });
  await fillContent(page, '配额不足时保留正文');
  const imageUrl = new URL('/assets/seed/s05.jpg', page.url()).href;
  await page.locator('#publish-link-input').fill(imageUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(1);
  await expect(page.locator('#publish-draft-status')).toHaveText('Text draft saved; images were not saved because storage is full');
  let disk = await callStore(page, 'getDraft', 'u01');
  expect(disk.content).toBe('配额不足时保留正文');
  expect(disk.images).toEqual([]);
  await expect(page.locator('.pub-image-item[data-status="ready"] img')).toHaveAttribute('src', imageUrl);

  await fillContent(page, '配额不足时保留正文，继续编辑');
  await expect(page.locator('#publish-draft-status')).toHaveText('Text draft saved; images were not saved because storage is full');
  await expect(page.locator('#publish-draft-notice')).toBeHidden();
  disk = await callStore(page, 'getDraft', 'u01');
  expect(disk.content).toBe('配额不足时保留正文，继续编辑');
  expect(disk.images).toEqual([]);

  await page.evaluate(() => window.__restoreDraftSave());
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  await expect(page.locator('.post-detail-body')).toHaveText('配额不足时保留正文，继续编辑');
  expect(await callStore(page, 'getDraft', 'u01')).toBeNull();
});

test('纯图片草稿配额不足时不写空壳降级草稿，也不覆盖既有图片草稿', async ({ page }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  const firstUrl = new URL('/assets/seed/s06.jpg', page.url()).href;
  const secondUrl = new URL('/assets/seed/s07.jpg', page.url()).href;

  // 先正常落盘第一张图片草稿，再加第二张图触发配额失败：旧草稿不能被空文字降级覆盖
  await page.locator('#publish-link-input').fill(firstUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('#publish-draft-status')).toHaveText('Draft saved');
  await page.evaluate(() => {
    const store = window.SY.store;
    const original = store.saveDraft;
    window.__restoreDraftSave = () => { store.saveDraft = original; };
    store.saveDraft = function (uid, draft) {
      if (draft.images?.length) return false;
      return original.call(this, uid, draft);
    };
  });
  await page.locator('#publish-link-input').fill(secondUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('#publish-draft-status')).toHaveText('Failed to save the draft');
  await expect(page.locator('.pub-image-item[data-status="ready"]')).toHaveCount(2);
  const disk = await callStore(page, 'getDraft', 'u01');
  expect(disk.images.map(image => image.src)).toEqual([firstUrl]);

  await page.evaluate(() => window.__restoreDraftSave());
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  expect(await callStore(page, 'getDraft', 'u01')).toBeNull();

  // 全新发布页上纯图片草稿遇配额失败：不写入空壳降级记录
  await openStorePage(page, '/publish.html');
  await page.evaluate(() => {
    const store = window.SY.store;
    store.saveDraft = () => false;
  });
  await page.locator('#publish-link-input').fill(firstUrl);
  await page.locator('#publish-add-link').click();
  await expect(page.locator('#publish-draft-status')).toHaveText('Failed to save the draft');
  expect(await callStore(page, 'getDraft', 'u01')).toBeNull();
});
