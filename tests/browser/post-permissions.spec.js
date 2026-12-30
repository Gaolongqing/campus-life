import { test, expect } from '@playwright/test';
import {
  login, openStorePage, openSessionStorePage, callStore
} from './helpers.js';

async function switchIdentityAndOpen(page, studentId, path) {
  await openSessionStorePage(page);
  const result = studentId
    ? await callStore(page, 'login', { studentId, password: 'Campus@2027', remember: true })
    : await callStore(page, 'logout');
  if (!result?.ok) throw new Error(result?.error || '切换身份失败');
  await openStorePage(page, path);
}

async function publishWithVisibility(page, content, visibility) {
  await page.locator('#publish-content').fill(content);
  await page.locator(`input[name="visibility"][value="${visibility}"]`).check();
  await page.locator('#publish-submit').click();
  await expect(page).toHaveURL(/\/post\.html\?id=/);
  await expect(page.locator('.post-detail-body')).toHaveText(content);
  return new URL(page.url()).searchParams.get('id');
}

test('首页删除需确认，取消恢复原焦点，确认删帖后焦点回退到当前 Tab', async ({ page }) => {
  await login(page, '2024150101');
  const content = `首页删除权限回归 ${Date.now()}`;
  const created = await callStore(page, 'createPost', { content });
  expect(created.ok).toBe(true);
  const postId = created.post.id;
  await openStorePage(page, '/index.html');
  const targetCard = page.locator(`#feed-list [data-post-id="${postId}"]`);
  const otherCard = page.locator('#feed-list [data-post-id="p02"]');
  await expect(targetCard).toBeVisible();
  await expect(otherCard).toBeVisible();
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
  const remove = targetCard.getByRole('button', { name: 'Delete post', exact: true });
  await expect(remove).toBeVisible();
  await expect(otherCard.getByRole('button', { name: 'Delete post', exact: true })).toHaveCount(0);

  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Delete this post?' });
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(targetCard).toBeVisible();
  await expect(remove).toBeFocused();
  expect((await callStore(page, 'getPost', postId)).ok).toBe(true);

  await remove.click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(targetCard).toHaveCount(0);
  await expect(otherCard).toBeVisible();
  const deleted = await callStore(page, 'getPost', postId);
  expect(deleted.ok).toBe(false);
  expect(deleted.code).toBe('POST_NOT_FOUND');
  const selectedTab = page.getByRole('tab', { name: 'All posts', exact: true });
  await expect(selectedTab).toHaveAttribute('aria-selected', 'true');
  await expect(selectedTab).toBeFocused();
});

test('friends 与 private 动态在作者、互关好友、单向关注和游客间保持可见性矩阵', async ({ page }) => {
  await login(page, '2024150101');
  await openStorePage(page, '/publish.html');
  const friendsContent = `好友可见矩阵 ${Date.now()}`;
  const friendsId = await publishWithVisibility(page, friendsContent, 'friends');
  await openStorePage(page, '/publish.html');
  const privateContent = `自己可见矩阵 ${Date.now()}`;
  const privateId = await publishWithVisibility(page, privateContent, 'private');

  const matrix = [
    { studentId: '2024150101', friends: true, private: true },
    { studentId: '2024150102', friends: true, private: false },
    { studentId: '2024150105', friends: false, private: false },
    { studentId: null, friends: false, private: false }
  ];
  for (const viewer of matrix) {
    await switchIdentityAndOpen(page, viewer.studentId, '/index.html');
    await expect(page.locator('#feed-list [data-post-id="p01"]')).toBeVisible();
    await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
    await expect(page.locator(`#feed-list [data-post-id="${friendsId}"]`)).toHaveCount(viewer.friends ? 1 : 0);
    await expect(page.locator(`#feed-list [data-post-id="${privateId}"]`)).toHaveCount(viewer.private ? 1 : 0);

    for (const post of [
      { id: friendsId, content: friendsContent, visible: viewer.friends },
      { id: privateId, content: privateContent, visible: viewer.private }
    ]) {
      await openStorePage(page, `/post.html?id=${post.id}`);
      if (post.visible) {
        await expect(page.locator('.post-detail-body')).toHaveText(post.content);
      } else {
        await expect(page.locator('.cl-empty-title')).toHaveText('No permission to view');
        await expect(page.locator('.cl-empty-desc')).toHaveText('This post is visible only to the author and mutual followers.');
        await expect(page.getByRole('link', { name: 'Go to login', exact: true })).toHaveCount(viewer.studentId ? 0 : 1);
      }
    }
  }
});
