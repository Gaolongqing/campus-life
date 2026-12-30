import { test, expect } from '@playwright/test';
import {
  login, loginAndOpen, openStorePage, openSessionStorePage, callStore, currentUser
} from './helpers.js';

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZrXsAAAAASUVORK5CYII=',
  'base64'
);

async function openDetail(page, postId = 'p01', studentId) {
  if (studentId) await loginAndOpen(page, `/post.html?id=${postId}`, studentId, { remember: true });
  else await openStorePage(page, `/post.html?id=${postId}`);
  await expect(page.locator('.post-detail-card')).toBeVisible();
}

async function addCommentImage(page) {
  await page.locator('[data-comment-file]').setInputFiles({
    name: 'comment.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG
  });
  await expect(page.locator('.post-comment-image-item[data-status="ready"]')).toBeVisible();
}

function commentArticle(page, commentId) {
  return page.locator(`article.post-comment[data-comment-id="${commentId}"]`);
}

// 切换账号不要经过 /login.html：已有会话时壳层的 guest 守卫会 location.replace() 跳到首页，
// 这个应用自发导航可能打断紧随其后的 page.goto（CI 上出现过 net::ERR_ABORTED）。
// 改在中性页面（无壳层、无守卫）里登录，再打开目标页，这条路径上没有任何应用自发导航。
async function switchAccountAndOpen(page, studentId, path) {
  await openSessionStorePage(page);
  const result = await callStore(page, 'login', {
    studentId,
    password: 'Campus@2027',
    remember: true
  });
  if (!result?.ok) throw new Error(`Login failed: ${result?.error || studentId}`);
  await openStorePage(page, path);
}

test('游客只看公开动态与登录评论入口，登录回跳保留详情地址', async ({ page }) => {
  await openDetail(page);
  await expect(page.getByRole('button', { name: 'Log in to comment', exact: true })).toBeVisible();
  await expect(page.locator('[data-comment-form]')).toBeHidden();
  await expect(page.locator('[data-action="delete-post"]')).toHaveCount(0);
  await expect(page.locator('[data-post-act="take-down"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Log in to comment', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Log in to continue' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Go to login' })).toHaveAttribute(
    'href', 'login.html?next=post.html%3Fid%3Dp01'
  );
});

test('文字、光标 emoji、换行与纯图片评论都可发表，成功后清空并保留焦点', async ({ page }) => {
  await openDetail(page, 'p01', '2024150102');
  const input = page.locator('#post-comment-input');
  const submit = page.locator('[data-comment-submit]');
  await input.fill('   ');
  await expect(submit).toBeDisabled();
  await input.press('Control+Enter');
  await expect(page.locator('[data-comment-error]')).toContainText('Write a comment or choose an image');

  await input.fill('第一行');
  await input.press('Enter');
  await input.type('第二行');
  await expect(page.locator('[data-comment-total]')).toHaveText('2');
  await input.fill('晚霞');
  await input.evaluate(element => {
    element.focus();
    element.setSelectionRange(2, 2);
  });
  const emojiToggle = page.getByRole('button', { name: 'Emoji', exact: true });
  await emojiToggle.click();
  await expect(emojiToggle).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Insert Grin', exact: true }).click();
  await expect(input).toHaveValue('晚霞😀');
  await input.press('Escape');
  await expect(emojiToggle).toBeFocused();
  await expect(emojiToggle).toHaveAttribute('aria-expanded', 'false');
  await input.press('Control+Enter');
  await expect(page.locator('[data-comment-total]')).toHaveText('3');
  await expect(page.locator('.post-comment-body').last()).toHaveText('晚霞😀');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();

  await addCommentImage(page);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.locator('[data-comment-total]')).toHaveText('4');
  await expect(page.locator('.post-comment-image-btn')).toHaveCount(1);
  await expect(page.locator('[data-comment-image]')).toBeEmpty();
  await expect(input).toHaveValue('');
});

test('无图 300/301 字与带图 150/151 字只提示并禁提交，不截断文字', async ({ page }) => {
  await openDetail(page, 'p01', '2024150102');
  const input = page.locator('#post-comment-input');
  const submit = page.locator('[data-comment-submit]');
  await input.fill('文'.repeat(300));
  await expect(page.locator('[data-comment-count-input]')).toHaveText('300/300');
  await expect(submit).toBeEnabled();
  await input.fill('文'.repeat(301));
  await expect(input).toHaveValue('文'.repeat(301));
  await expect(page.locator('[data-comment-count-input]')).toHaveText('301/300');
  await expect(submit).toBeDisabled();
  await expect(page.locator('[data-comment-error]')).toContainText('Please shorten');

  await input.fill('图'.repeat(150));
  await addCommentImage(page);
  await expect(page.locator('[data-comment-count-input]')).toHaveText('150/150');
  await expect(submit).toBeEnabled();
  await input.fill('图'.repeat(151));
  await expect(page.locator('[data-comment-count-input]')).toHaveText('151/150');
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: 'Remove comment image', exact: true }).click();
  await expect(page.locator('[data-comment-count-input]')).toHaveText('151/300');
  await expect(submit).toBeEnabled();
});

test('压缩失败保留文字且可重试，接口失败保留文字图片并解锁', async ({ page }) => {
  await openDetail(page, 'p01', '2024150102');
  const input = page.locator('#post-comment-input');
  await input.fill('图片失败时保留这段文字');
  await page.evaluate(() => {
    window.__commentOriginalDataUrl = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = () => { throw new Error('注入压缩失败'); };
  });
  await page.locator('[data-comment-file]').setInputFiles({
    name: 'retry.png', mimeType: 'image/png', buffer: ONE_PIXEL_PNG
  });
  await expect(page.locator('.post-comment-image-item[data-status="error"]')).toBeVisible();
  await expect(input).toHaveValue('图片失败时保留这段文字');
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toDataURL = window.__commentOriginalDataUrl;
  });
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('.post-comment-image-item[data-status="ready"]')).toBeVisible();

  await page.evaluate(() => {
    window.SY.store.addComment = async () => ({ ok: false, error: '注入评论接口失败' });
  });
  await page.locator('[data-comment-submit]').click();
  await expect(page.locator('[data-comment-error]')).toHaveText('注入评论接口失败');
  await expect(input).toHaveValue('图片失败时保留这段文字');
  await expect(page.locator('.post-comment-image-item[data-status="ready"]')).toBeVisible();
  await expect(input).toBeEnabled();
  await expect(page.locator('[data-comment-submit]')).toBeEnabled();
  await expect(input).toBeFocused();
});

test('连点两次提交只产生一条评论，忙碌期间输入与按钮锁定', async ({ page }) => {
  await openDetail(page, 'p01', '2024150102');
  const content = '重复提交只产生这一条评论';
  await page.locator('#post-comment-input').fill(content);
  await page.evaluate(() => {
    const store = window.SY.store;
    const original = store.addComment;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    window.__detailCommentProbe = { calls: 0, release };
    store.addComment = async function (...args) {
      window.__detailCommentProbe.calls += 1;
      await gate;
      return original.apply(this, args);
    };
    const form = document.querySelector('[data-comment-form]');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await expect(page.locator('[data-comment-submit]')).toBeDisabled();
  await expect(page.locator('[data-comment-submit]')).toHaveText('Posting…');
  await expect(page.locator('#post-comment-input')).toBeDisabled();
  expect(await page.evaluate(() => window.__detailCommentProbe.calls)).toBe(1);
  await page.evaluate(() => window.__detailCommentProbe.release());
  await expect(page.locator('[data-comment-total]')).toHaveText('3');
  const detail = await callStore(page, 'getPost', 'p01');
  expect(detail.post.comments.filter(comment => comment.content === content)).toHaveLength(1);
});

test('评论删除权限矩阵正确，取消不删，确认只删目标评论并恢复焦点', async ({ page }) => {
  await openDetail(page, 'p01', '2024150102');
  await expect(commentArticle(page, 'c_p01_1').locator('[data-post-act="delete-comment"]')).toHaveCount(1);
  await expect(commentArticle(page, 'c_p01_2').locator('[data-post-act="delete-comment"]')).toHaveCount(0);

  await switchAccountAndOpen(page, '2024150101', '/post.html?id=p01');
  await expect(commentArticle(page, 'c_p01_1').locator('[data-post-act="delete-comment"]')).toHaveCount(1);
  await expect(commentArticle(page, 'c_p01_2').locator('[data-post-act="delete-comment"]')).toHaveCount(1);

  await switchAccountAndOpen(page, '2024150103', '/post.html?id=p01');
  await expect(page.locator('[data-post-act="delete-comment"]')).toHaveCount(0);

  await switchAccountAndOpen(page, 'admin', '/post.html?id=p01');
  await expect(page.locator('[data-post-act="delete-comment"]')).toHaveCount(2);

  await switchAccountAndOpen(page, '2024150101', '/post.html?id=p01');
  const targetButton = page.getByRole('button', { name: 'Delete the comment by Chen Yu', exact: true });
  await targetButton.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(commentArticle(page, 'c_p01_1')).toBeVisible();
  await expect(targetButton).toBeFocused();
  await targetButton.click();
  await page.getByRole('dialog', { name: 'Delete this comment?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(commentArticle(page, 'c_p01_1')).toHaveCount(0);
  await expect(commentArticle(page, 'c_p01_2')).toBeVisible();
  await expect(page.locator('[data-comment-total]')).toHaveText('1');
  await expect(page.locator('#post-comment-input')).toBeFocused();
});

test('作者可编辑删除动态，取消保留，确认后留在原页显示不存在空态', async ({ page }) => {
  await openDetail(page, 'p04', '2024150101');
  await expect(page.locator('.post-detail-edit')).toBeVisible();
  await expect(page.locator('[data-action="delete-post"]')).toBeVisible();
  await expect(page.locator('[data-post-act="take-down"]')).toHaveCount(0);
  await page.locator('[data-action="delete-post"]').click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.post-detail-card')).toBeVisible();
  await page.locator('[data-action="delete-post"]').click();
  await page.getByRole('dialog', { name: 'Delete this post?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.cl-empty-title')).toHaveText('This post does not exist or has been deleted');
  await expect(page).toHaveURL(/\/post\.html\?id=p04$/);
});

test('管理员下架原因必填，下架后只读且焦点合理，恢复后互动入口回来', async ({ page }) => {
  await openDetail(page, 'p01', 'admin');
  await page.locator('[data-post-act="take-down"]').click();
  const confirm = page.getByRole('button', { name: 'Confirm take-down', exact: true });
  const reason = page.locator('#post-takedown-reason');
  await expect(confirm).toBeDisabled();
  await reason.fill('   ');
  await expect(confirm).toBeDisabled();
  await expect(page.locator('#post-takedown-error')).toContainText('spaces alone are not accepted');
  await reason.fill('包含不实信息');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.locator('.post-notice--takedown')).toContainText('Reason: 包含不实信息');
  await expect(page.locator('[data-comment-form]')).toBeHidden();
  await expect(page.locator('[data-action-group="readonly"]')).toBeVisible();
  await expect(page.locator('[data-post-act="restore-post"]')).toBeVisible();
  await expect(page.locator('#post-comments-title')).toBeFocused();

  await page.locator('[data-post-act="restore-post"]').click();
  await page.getByRole('dialog', { name: 'Restore this post?' }).getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('.post-notice--takedown')).toHaveCount(0);
  await expect(page.locator('[data-action-group="interactive"]')).toBeVisible();
  await expect(page.locator('[data-comment-form]')).toBeVisible();
  await expect(page.locator('[data-post-act="take-down"]')).toBeVisible();
});

test('已下架动态对作者不可见，管理员仍可删评论、恢复或删除', async ({ page }) => {
  await openDetail(page, 'p01', 'admin');
  expect((await callStore(page, 'takeDownPost', 'p01', '审核回归')).ok).toBe(true);
  await switchAccountAndOpen(page, '2024150101', '/post.html?id=p01');
  await expect(page.locator('.cl-empty-title')).toHaveText('Post taken down');
  await expect(page.locator('.cl-empty-desc')).toHaveText('This post has been taken down by an administrator and is not available.');
  await expect(page.locator('[data-action="delete-post"]')).toHaveCount(0);

  await openSessionStorePage(page);
  expect((await callStore(page, 'logout')).ok).toBe(true);
  await openStorePage(page, '/post.html?id=p01');
  await expect(page.locator('.cl-empty-title')).toHaveText('Post taken down');
  await expect(page.getByRole('link', { name: 'Go to login', exact: true })).toHaveCount(0);
  await openStorePage(page, '/post.html?id=p17');
  await expect(page.locator('.cl-empty-title')).toHaveText('No permission to view');
  await expect(page.getByRole('link', { name: 'Go to login', exact: true })).toBeVisible();
  await switchAccountAndOpen(page, '2024150103', '/post.html?id=p17');
  await expect(page.locator('.cl-empty-title')).toHaveText('No permission to view');
  await expect(page.getByRole('link', { name: 'Go to login', exact: true })).toHaveCount(0);

  await switchAccountAndOpen(page, 'admin', '/post.html?id=p01');
  await expect(page.locator('.post-notice--takedown')).toBeVisible();
  await expect(page.locator('[data-comment-form]')).toBeHidden();
  await expect(page.locator('[data-post-act="restore-post"]')).toBeVisible();
  await expect(page.locator('[data-action="delete-post"]')).toBeVisible();
  await page.getByRole('button', { name: 'Delete the comment by Chen Yu', exact: true }).click();
  await page.getByRole('dialog', { name: 'Delete this comment?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(commentArticle(page, 'c_p01_1')).toHaveCount(0);
  await expect(commentArticle(page, 'c_p01_2')).toBeVisible();
  await expect(page.locator('#post-comments-title')).toBeFocused();
});

test('管理员审阅他人私密动态不能评论，但管理入口仍在', async ({ page }) => {
  await openDetail(page, 'p17', 'admin');
  await expect(page.locator('.post-detail-body')).toContainText('ancient city wall');
  await expect(page.locator('[data-comment-form]')).toBeHidden();
  await expect(page.locator('[data-comment-login]')).toBeHidden();
  await expect(page.locator('[data-action-group="readonly"]')).toBeVisible();
  await expect(page.locator('[data-action="delete-post"]')).toBeVisible();
  await expect(page.locator('[data-post-act="take-down"]')).toBeVisible();
});

test('另一标签页增删评论只刷列表，本页文字与已选图片保持不动', async ({ page, context }) => {
  await openDetail(page, 'p01', '2024150101');
  const second = await context.newPage();
  await openSessionStorePage(second);
  const draft = '另一标签页刷新时不能打断这段输入';
  await page.locator('#post-comment-input').fill(draft);
  await addCommentImage(page);
  const added = await callStore(second, 'addComment', 'p01', '跨标签页新增评论', '');
  expect(added.ok).toBe(true);
  await expect(page.locator('.post-comment-body').last()).toHaveText('跨标签页新增评论');
  await expect(page.locator('#post-comment-input')).toHaveValue(draft);
  await expect(page.locator('.post-comment-image-item[data-status="ready"]')).toBeVisible();

  expect((await callStore(second, 'deleteComment', 'p01', added.comment.id)).ok).toBe(true);
  await expect(commentArticle(page, added.comment.id)).toHaveCount(0);
  await expect(page.locator('#post-comment-input')).toHaveValue(draft);
  await expect(page.locator('.post-comment-image-item[data-status="ready"]')).toBeVisible();
  await second.close();
});

test('跨标签页切号清空未提交文字图片，旧内容不能以新账号提交', async ({ page, context }) => {
  await openDetail(page, 'p01', '2024150101');
  const second = await context.newPage();
  await openSessionStorePage(second);
  await page.locator('#post-comment-input').fill('旧账号尚未提交的评论');
  await addCommentImage(page);
  expect((await callStore(second, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  })).ok).toBe(true);
  await expect.poll(async () => (await currentUser(page))?.id).toBe('u02');
  await expect(page.locator('#post-comment-input')).toHaveValue('');
  await expect(page.locator('[data-comment-image]')).toBeEmpty();
  await expect(page.locator('[data-comment-submit]')).toBeDisabled();
  await page.locator('#post-comment-input').fill('新账号重新填写的评论');
  await page.locator('[data-comment-submit]').click();
  await expect(page.locator('.post-comment-body').last()).toHaveText('新账号重新填写的评论');
  const detail = await callStore(page, 'getPost', 'p01');
  expect(detail.post.comments.at(-1).authorId).toBe('u02');
  expect(detail.post.comments.some(comment => comment.content === '旧账号尚未提交的评论')).toBe(false);
  await second.close();
});

test('评论提交窗口内切号，署名保证拒绝写入新账号', async ({ page, context }) => {
  await openDetail(page, 'p01', '2024150101');
  const second = await context.newPage();
  await openSessionStorePage(second);
  const content = '切号窗口内不能写到新账号的评论';
  await page.locator('#post-comment-input').fill(content);
  await page.evaluate(() => {
    const store = window.SY.store;
    const original = store.addComment;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    window.__commentIdentityProbe = { calls: 0, args: null, result: null, release };
    store.addComment = async function (...args) {
      window.__commentIdentityProbe.calls += 1;
      window.__commentIdentityProbe.args = args;
      await gate;
      const result = await original.apply(this, args);
      window.__commentIdentityProbe.result = result;
      return result;
    };
  });
  await page.locator('[data-comment-submit]').click();
  await expect.poll(() => page.evaluate(() => window.__commentIdentityProbe.calls)).toBe(1);
  expect((await callStore(second, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  })).ok).toBe(true);
  await page.evaluate(() => window.__commentIdentityProbe.release());
  await expect.poll(() => page.evaluate(() => window.__commentIdentityProbe.result?.error)).toBe('Your account changed, please submit again');
  expect(await page.evaluate(() => window.__commentIdentityProbe.args[3])).toBe('u01');
  const detail = await callStore(page, 'getPost', 'p01');
  expect(detail.post.comments.some(comment => comment.content === content)).toBe(false);
  await second.close();
});

test('新动态提交窗口内切号，署名保证拒绝创建动态', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  const second = await context.newPage();
  await openSessionStorePage(second);
  const content = '切号窗口内不能创建到新账号的动态';
  await page.locator('#publish-content').fill(content);
  await page.evaluate(() => {
    const store = window.SY.store;
    const original = store.createPost;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    window.__postIdentityProbe = { calls: 0, args: null, result: null, release };
    store.createPost = async function (...args) {
      window.__postIdentityProbe.calls += 1;
      window.__postIdentityProbe.args = args;
      await gate;
      const result = await original.apply(this, args);
      window.__postIdentityProbe.result = result;
      return result;
    };
  });
  await page.locator('#publish-submit').click();
  await expect.poll(() => page.evaluate(() => window.__postIdentityProbe.calls)).toBe(1);
  expect((await callStore(second, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  })).ok).toBe(true);
  await page.evaluate(() => window.__postIdentityProbe.release());
  await expect.poll(() => page.evaluate(() => window.__postIdentityProbe.result?.error)).toBe('Your account changed, please submit again');
  expect(await page.evaluate(() => window.__postIdentityProbe.args[0].expectedAuthorId)).toBe('u01');
  const list = await callStore(page, 'listPosts', { keyword: content, size: 50 });
  expect(list.total).toBe(0);
  await second.close();
});

test('跨标签页变更不重建管理栏，取消下架弹窗后焦点回到触发按钮', async ({ page, context }) => {
  await openDetail(page, 'p01', 'admin');
  const takeDown = page.locator('[data-post-act="take-down"]');
  await takeDown.click();
  const dialog = page.getByRole('dialog', { name: 'Take down this post?' });
  await expect(dialog).toBeVisible();

  const second = await context.newPage();
  await openSessionStorePage(second);
  const added = await callStore(second, 'addComment', 'p01', '管理栏稳定性回归', '');
  expect(added.ok).toBe(true);
  await expect(page.locator('.post-comment-body').last()).toHaveText('管理栏稳定性回归');

  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(takeDown).toBeFocused();
  await second.close();
});

test('详情九宫格按原图序渲染，灯箱关闭恢复焦点，图片更新时关闭灯箱并回退焦点', async ({ page }) => {
  await login(page, '2024150101');
  const sources = [1, 2, 3, 4, 5, 6].map(number => `assets/seed/s${String(number).padStart(2, '0')}.jpg`);
  const created = [];
  for (const count of [1, 2, 3, 4, 5]) {
    const result = await callStore(page, 'createPost', {
      content: `详情 ${count} 图网格回归`,
      images: sources.slice(0, count).map(src => ({ src, kind: 'upload' })),
      coverIndex: count - 1
    });
    expect(result.ok).toBe(true);
    created.push({ id: result.post.id, count });
  }

  for (const post of created) {
    await openStorePage(page, `/post.html?id=${post.id}`);
    const grid = page.locator('.post-detail-images');
    const modifier = post.count === 1 ? 'cl-imgrid--1'
      : post.count === 2 ? 'cl-imgrid--2'
      : post.count === 4 ? 'cl-imgrid--4'
      : 'cl-imgrid--multi';
    await expect(grid).toHaveClass(new RegExp(`\\b${modifier}\\b`));
    await expect(grid.locator('img')).toHaveCount(post.count);
    await expect(grid.locator('img').first()).toHaveCSS('object-fit', post.count === 1 ? 'contain' : 'cover');
    const expectedColumns = post.count === 1 ? 0 : post.count === 2 || post.count === 4 ? 2 : 3;
    expect(await grid.evaluate(element => {
      const columns = getComputedStyle(element).gridTemplateColumns;
      return columns === 'none' ? 0 : columns.split(' ').length;
    })).toBe(expectedColumns);
    expect(await grid.locator('img').evaluateAll(images => images.map(image => image.getAttribute('src')))).toEqual(sources.slice(0, post.count));
  }

  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }

  const firstImage = page.getByRole('button', { name: 'View image 1 full size', exact: true });
  await firstImage.click();
  const lightbox = page.getByRole('dialog', { name: 'View image', exact: true });
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toHaveCount(0);
  await expect(firstImage).toBeFocused();

  await firstImage.click();
  await expect(lightbox).toBeVisible();
  const reordered = [sources[5], ...sources.slice(0, 4)];
  expect((await callStore(page, 'updatePost', created.at(-1).id, {
    images: reordered.map(src => ({ src, kind: 'upload' })),
    coverIndex: 0
  })).ok).toBe(true);
  await expect(lightbox).toHaveCount(0);
  expect(await page.locator('.post-detail-images img').evaluateAll(images => images.map(image => image.getAttribute('src')))).toEqual(reordered);
  await expect(page.locator('#post-comment-input')).toBeFocused();
});
