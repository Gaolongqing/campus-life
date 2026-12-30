import { test, expect } from '@playwright/test';
import { openStorePage, currentUser } from './helpers.js';

test('注册标签真实键入接受 12 个 Emoji、拒绝 13 个且不按 UTF-16 截断', async ({ page }) => {
  await openStorePage(page, '/register.html');
  const input = page.locator('#tag-input');
  const twelve = '😀'.repeat(12);
  const thirteen = '😀'.repeat(13);

  await input.click();
  await input.pressSequentially(twelve);
  await input.press('Enter');
  await expect(page.locator('#selected-tags .auth-tag')).toHaveCount(1);
  await expect(page.locator('#selected-tags .auth-tag span').first()).toHaveText('#' + twelve);
  await expect(page.locator('#tags-error')).toBeHidden();
  await expect(page.locator('#tag-count')).toHaveText('1/5');

  await input.pressSequentially(thirteen);
  await input.press('Enter');
  await expect(page.locator('#tags-error')).toHaveText('Each tag must be at most 12 characters');
  await expect(page.locator('#tags-error')).toBeVisible();
  await expect(page.locator('#selected-tags .auth-tag')).toHaveCount(1);
  expect(await input.evaluate(element => Array.from(element.value).length)).toBe(13);
  expect(await input.inputValue()).toBe(thirteen);
});

test('注册页分隔符多标签与真实入库一致', async ({ page }) => {
  await openStorePage(page, '/register.html');
  await page.locator('#reg-student-id').fill('202499999');
  await page.locator('#reg-nickname').fill('浏览器同学');
  await page.locator('#reg-password').fill('abc123');
  await page.locator('#reg-confirm').fill('abc123');
  const tagInput = page.locator('#tag-input');
  await tagInput.click();
  await tagInput.pressSequentially('摄影, Citywalk，读书、音乐;电影');
  await tagInput.press('Enter');
  await expect(page.locator('#selected-tags .auth-tag')).toHaveCount(5);
  await expect(page.locator('#selected-tags .auth-tag span')).toHaveText(['#摄影', '#Citywalk', '#读书', '#音乐', '#电影']);

  await page.locator('#register-submit').click();
  await expect(page.locator('#reg-agree-error')).toHaveText('Please read and agree to the User Agreement and Privacy Notice first');
  await expect(page.locator('#reg-agree-error')).toBeVisible();

  await page.locator('[data-agreement="user"]').click();
  await expect(page.locator('.cl-modal-title')).toHaveText('User Agreement');
  await page.locator('#agree-accept').click();
  await expect(page.locator('#reg-agree')).toBeChecked();
  await expect(page.locator('#reg-agree-error')).toBeHidden();

  await page.locator('#register-submit').click();
  await expect(page).toHaveURL(/\/index\.html$/);
  const user = await currentUser(page);
  expect(user.studentId).toBe('202499999');
  expect(user.tags).toEqual(['摄影', 'Citywalk', '读书', '音乐', '电影']);
});

test('头像裁剪确认后可重新裁剪，移除后入口隐藏', async ({ page }) => {
  await openStorePage(page, '/register.html');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=', 'base64');
  await page.locator('#avatar-file').setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#avatar-crop')).toBeVisible();
  await page.locator('#crop-confirm').click();
  await expect(page.locator('#avatar-crop')).toBeHidden();
  await expect(page.locator('#avatar-recrop')).toBeVisible();
  await expect(page.locator('#avatar-preview img')).toBeVisible();

  await page.locator('#avatar-recrop').click();
  await expect(page.locator('#avatar-crop')).toBeVisible();
  await page.locator('#crop-cancel').click();
  await expect(page.locator('#avatar-crop')).toBeHidden();

  await page.locator('#avatar-remove').click();
  await expect(page.locator('#avatar-recrop')).toBeHidden();
  await expect(page.locator('#avatar-remove')).toBeHidden();
});

test('登录页可查看用户协议与隐私说明弹窗', async ({ page }) => {
  await openStorePage(page, '/login.html');
  await page.locator('#login-form [data-agreement="user"]').click();
  await expect(page.locator('.cl-modal-title')).toHaveText('User Agreement');
  await expect(page.locator('#agree-accept')).toHaveText('Got it');
  await page.locator('#agree-accept').click();
  await expect(page.locator('.cl-modal-title')).toHaveCount(0);

  await page.locator('#login-form [data-agreement="privacy"]').click();
  await expect(page.locator('.cl-modal-title')).toHaveText('Privacy Notice');
  await page.locator('#agree-accept').click();
  await expect(page.locator('.cl-modal-title')).toHaveCount(0);
});

test('找回密码成功后焦点落在返回登录按钮，步骤条标记当前步骤', async ({ page }) => {
  await openStorePage(page, '/forgot.html');
  await expect(page.locator('#forgot-steps li[data-step="1"]')).toHaveAttribute('aria-current', 'step');
  await page.locator('#forgot-student-id').fill('2024150101');
  await page.locator('#forgot-password').fill('abc12345');
  await page.locator('#forgot-confirm').fill('abc12345');
  await page.locator('#forgot-submit').click();
  await expect(page.locator('#forgot-success')).toBeVisible();
  await expect(page.locator('#forgot-steps li[data-step="3"]')).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('#forgot-success a.cl-btn')).toBeFocused();
});
