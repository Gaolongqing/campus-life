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
  await expect(page.locator('#tags-error')).toHaveText('单个标签不超过 12 个字符');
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
  await expect(page.locator('#reg-agree-error')).toHaveText('请先阅读并同意《用户协议》和《隐私说明》');
  await expect(page.locator('#reg-agree-error')).toBeVisible();

  await page.locator('[data-agreement="user"]').click();
  await expect(page.locator('.cl-modal-title')).toHaveText('用户协议');
  await page.locator('#agree-accept').click();
  await expect(page.locator('#reg-agree')).toBeChecked();
  await expect(page.locator('#reg-agree-error')).toBeHidden();

  await page.locator('#register-submit').click();
  await expect(page).toHaveURL(/\/index\.html$/);
  const user = await currentUser(page);
  expect(user.studentId).toBe('202499999');
  expect(user.tags).toEqual(['摄影', 'Citywalk', '读书', '音乐', '电影']);
});
