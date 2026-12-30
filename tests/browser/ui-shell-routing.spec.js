import { test, expect } from '@playwright/test';
import {
  openStorePage, openSessionStorePage, login, loginAndOpen, callStore, currentUser, makeMainInputDirty
} from './helpers.js';

test('本地登录由表单延时回跳，跨标签页远端登录立即回跳', async ({ page, context }) => {
  await openStorePage(page, '/login.html?next=publish.html');
  await page.locator('[data-demo-student="2024150101"]').click();
  await page.locator('#login-submit').click();
  await expect(page.locator('#login-alert')).toContainText('Logged in');
  await expect(page).toHaveURL(/\/publish\.html$/);
  await expect(page.locator('#cl-sidebar')).toContainText('Lin Xiaoman');
  const second = await context.newPage();
  await openSessionStorePage(second);
  expect((await callStore(second, 'logout')).ok).toBe(true);
  await page.waitForURL(/\/login\.html\?next=publish\.html$/);

  await openStorePage(page, '/login.html?next=publish.html');
  const result = await callStore(second, 'login', {
    studentId: '2024150101', password: 'Campus@2027', remember: true
  });
  expect(result.ok).toBe(true);
  await expect(page).toHaveURL(/\/publish\.html$/);
  await second.close();
});

test('mountShell 初始 guest 守卫让已登录用户直接离开登录页', async ({ page }) => {
  await login(page, '2024150101');
  await page.goto('/login.html?next=publish.html');
  await expect(page).toHaveURL(/\/publish\.html$/);
  await expect(page.locator('#cl-sidebar')).toContainText('Lin Xiaoman');
});

test('guest、authenticated、admin 守卫与无权限提示在真实页面生效', async ({ page, context }) => {
  await page.goto('/publish.html?id=p01');
  await expect(page).toHaveURL(/\/login\.html\?next=publish\.html%3Fid%3Dp01$/);

  await page.goto('/admin.html');
  await expect(page).toHaveURL(/\/login\.html\?next=admin\.html$/);

  await login(page, '2024150101');
  await page.goto('/admin.html');
  await expect(page.locator('#cl-main')).toContainText('No access');
  await expect(page.locator('#cl-main')).toContainText('Only administrators can access the Admin Console');
  await expect(page.locator('#cl-sidebar .cl-nav-item')).not.toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\.html$/);

  const helper = await context.newPage();
  await openSessionStorePage(helper);
  expect((await callStore(helper, 'logout')).ok).toBe(true);
  await helper.close();
  await page.waitForURL(/\/login\.html\?next=admin\.html$/);
  await login(page, 'admin');
  await page.goto('/admin.html');
  await expect(page.locator('html')).toHaveClass(/cl-shell-ready/);
  await expect(page.locator('#cl-main')).not.toContainText('No access');
  await expect(page.locator('#cl-sidebar')).toContainText('Administrator');
});

test('导航高亮、active 空值与收藏 Tab 由真实页面状态派生', async ({ page }) => {
  await openStorePage(page, '/post.html?id=p01');
  await expect(page.locator('#cl-sidebar [aria-current="page"]')).toHaveCount(0);
  await expect(page.locator('#cl-bottomnav [aria-current="page"]')).toHaveCount(0);
  await expect(page.locator('#cl-sidebar .cl-side-auth a').first()).toHaveAttribute('href', 'login.html?next=post.html%3Fid%3Dp01');
  await expect(page.locator('#cl-topbar .cl-topbar-register')).toHaveAttribute('href', 'register.html?next=post.html%3Fid%3Dp01');
  await expect(page.locator('#cl-bottomnav a').last()).toHaveAttribute('href', 'login.html?next=profile.html');

  await page.goto('/user.html?id=u02');
  await expect(page.locator('#cl-bottomnav [aria-current="page"]')).toHaveCount(0);

  await login(page, '2024150101');
  await page.goto('/profile.html?tab=favorites');
  await expect(page.locator('#cl-sidebar a[title="My favorites"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#cl-bottomnav a').last()).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#cl-bottomnav a').last()).toContainText('Me');
});

test('同账号资料更新保留搜索值、焦点、选区与当前文档', async ({ page }) => {
  await loginAndOpen(page, '/index.html');
  const search = page.getByRole('searchbox', { name: 'Search the site' });
  await search.fill('library');
  await search.focus();
  await search.evaluate(input => input.setSelectionRange(1, 3));
  await page.evaluate(() => { window.__shellDocumentMarker = 'same-document'; });

  const result = await callStore(page, 'updateProfile', { nickname: '新昵称' });
  expect(result.ok).toBe(true);
  await expect(page.locator('#cl-sidebar')).toContainText('新昵称');
  await expect(page.locator('#cl-topbar')).toContainText('新昵称');
  await expect(search).toHaveValue('library');
  await expect(search).toBeFocused();
  expect(await search.evaluate(input => [input.selectionStart, input.selectionEnd])).toEqual([1, 3]);
  expect(await page.evaluate(() => window.__shellDocumentMarker)).toBe('same-document');
});

test('profile 有输入时远端登出仍离开，避免旧账号内容滞留', async ({ page, context }) => {
  await loginAndOpen(page, '/profile.html', '2024150101', { remember: true });
  await makeMainInputDirty(page, '账号 A 的预填资料');
  const second = await context.newPage();
  await openSessionStorePage(second);

  expect((await callStore(second, 'logout')).ok).toBe(true);
  await expect(page).toHaveURL(/\/login\.html\?next=profile\.html$/);
  await second.close();
});

test('profile 远端切号刷新真实文档，不保留旧账号视图', async ({ page, context }) => {
  await loginAndOpen(page, '/profile.html', '2024150101', { remember: true });
  await makeMainInputDirty(page, '账号 A 的预填资料');
  await page.evaluate(() => { window.__profileDocumentMarker = 'before-switch'; });
  const second = await context.newPage();
  await openSessionStorePage(second);

  const switched = await callStore(second, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  });
  expect(switched.ok).toBe(true);
  await page.waitForFunction(() => window.__profileDocumentMarker !== 'before-switch');
  await expect(page).toHaveURL(/\/profile\.html$/);
  await expect(page.locator('#cl-sidebar')).toContainText('Chen Yu');
  expect((await currentUser(page))?.id).toBe('u02');
  await second.close();
});

test('publish 有草稿时远端登出保留正文与焦点，刷新壳层并提示', async ({ page, context }) => {
  await loginAndOpen(page, '/publish.html', '2024150101', { remember: true });
  await makeMainInputDirty(page);
  await page.evaluate(() => { window.__publishDocumentMarker = 'keep-draft'; });
  const second = await context.newPage();
  await openSessionStorePage(second);

  expect((await callStore(second, 'logout')).ok).toBe(true);
  await expect(page.locator('#cl-toast-wrap')).toContainText('Save your draft or log in again first');
  await expect(page).toHaveURL(/\/publish\.html$/);
  await expect(page.locator('#browser-test-draft')).toHaveValue('尚未提交的草稿');
  await expect(page.locator('#browser-test-draft')).toBeFocused();
  await expect(page.locator('#cl-sidebar')).toContainText('Log in');
  expect(await page.evaluate(() => window.__publishDocumentMarker)).toBe('keep-draft');
  await second.close();
});

test('跨标签页切号关闭挂起确认框并 resolve false，公开页随后刷新', async ({ page, context }) => {
  await loginAndOpen(page, '/post.html?id=p01', '2024150101', { remember: true });
  await page.evaluate(async () => {
    const { confirmDialog } = await import('/src/components/overlay.js');
    window.__publicDocumentMarker = 'before-remote-switch';
    confirmDialog({ title: '删除动态？', message: '请确认' }).then(value => {
      sessionStorage.setItem('browser_confirm_result', String(value));
      return value;
    });
  });
  await expect(page.getByRole('dialog', { name: '删除动态？' })).toBeVisible();
  const second = await context.newPage();
  await openSessionStorePage(second);

  const switched = await callStore(second, 'login', {
    studentId: '2024150102', password: 'Campus@2027', remember: true
  });
  expect(switched.ok).toBe(true);
  await page.waitForFunction(() => sessionStorage.getItem('browser_confirm_result') === 'false');
  await expect(page.locator('.cl-modal-backdrop')).toHaveCount(0);
  await page.waitForFunction(() => window.__publicDocumentMarker !== 'before-remote-switch');
  await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
  expect(await page.locator('.cl-app').evaluate(app => app.inert)).toBe(false);
  await second.close();
});

test('叠层 Modal 处理 Escape、输入法、焦点陷阱与遮罩拖拽，并清理滚动和 inert', async ({ page }) => {
  await loginAndOpen(page, '/index.html');
  await page.evaluate(async () => {
    const { modal, confirmDialog } = await import('/src/components/overlay.js');
    window.__parentModal = modal({
      title: '编辑资料',
      bodyHtml: '<input aria-label="草稿" value="草稿">',
      actionsHtml: '<button type="button" data-act="ok">保存</button>'
    });
    confirmDialog({ title: '放弃修改？' }).then(value => { window.__childResult = value; });
  });
  await expect(page.locator('.cl-modal-backdrop')).toHaveCount(2);
  expect(await page.evaluate(() => window.__parentModal.el.inert)).toBe(true);
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
  expect(await page.locator('.cl-app').evaluate(app => app.inert)).toBe(true);

  await page.keyboard.press('Escape');
  await expect(page.locator('.cl-modal-backdrop')).toHaveCount(1);
  expect(await page.evaluate(() => window.__childResult)).toBe(false);
  expect(await page.evaluate(() => window.__parentModal.el.inert)).toBe(false);

  for (const init of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
    await page.evaluate(init => document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true, ...init
    })), init);
  }
  await expect(page.locator('.cl-modal-backdrop')).toHaveCount(1);

  const save = page.getByRole('button', { name: '保存', exact: true });
  const close = page.getByRole('button', { name: 'Close', exact: true });
  await save.focus();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(save).toBeFocused();

  await page.evaluate(() => {
    const wrap = window.__parentModal.el;
    wrap.querySelector('.cl-modal').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    wrap.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('.cl-modal-backdrop')).toHaveCount(1);
  await page.evaluate(() => {
    const wrap = window.__parentModal.el;
    wrap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    wrap.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('.cl-modal-backdrop')).toHaveCount(0);
  await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
  expect(await page.locator('.cl-app').evaluate(app => app.inert)).toBe(false);
});

test('modal onClose 抛错也清理滚动锁、背景 inert 与弹层', async ({ page }) => {
  await openStorePage(page, '/index.html');
  const error = await page.evaluate(async () => {
    const { modal } = await import('/src/components/overlay.js');
    const dialog = modal({ title: '回调异常', onClose() { throw new Error('expected'); } });
    try {
      dialog.close();
      return '';
    } catch (cause) {
      return cause.message;
    }
  });
  expect(error).toBe('expected');
  await expect(page.locator('.cl-modal-backdrop')).toHaveCount(0);
  await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
  expect(await page.locator('.cl-app').evaluate(app => app.inert)).toBe(false);
});
