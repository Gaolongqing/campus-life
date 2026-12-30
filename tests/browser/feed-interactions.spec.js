import { test, expect } from '@playwright/test';
import {
  openFeed, openStorePage, openSessionStorePage, login, callStore, currentUser,
  installListPostsProbe, addListPostsProbe, holdListPosts, releaseListPosts,
  waitForListPostCall
} from './helpers.js';

test('首页首屏完成后加载指示器不可见', async ({ page }) => {
  await openFeed(page);
  await expect(page.locator('#feed-loader')).toBeHidden();
});

test('store change 静默重查保留旧列表与焦点，不显示骨架屏', async ({ page }) => {
  await openFeed(page, '2024150101');
  await installListPostsProbe(page);
  const like = page.locator('[data-post-id="p01"] [data-action="like"]');
  const oldButton = await like.elementHandle();
  const originalHtml = await page.locator('#feed-list').innerHTML();
  await like.focus();
  const hold = await holdListPosts(page, { page: 1, size: 6 });

  const updated = await callStore(page, 'updateProfile', { bio: '触发真实 store change 的资料更新' });
  expect(updated.ok).toBe(true);
  await waitForListPostCall(page, { page: 1, size: 6 });
  await expect(page.locator('#feed-list')).toHaveJSProperty('innerHTML', originalHtml);
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
  await expect(like).toBeFocused();

  await releaseListPosts(page, hold);
  await expect.poll(() => oldButton.evaluate(element => element.isConnected)).toBe(false);
  await expect(page.locator('[data-post-id="p01"] [data-action="like"]')).toBeFocused();
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
});

test('点赞、取消点赞与收藏由 store 重查更新，焦点与心跳类跨重渲染保留', async ({ page }) => {
  await openFeed(page, '2024150101');
  await installListPostsProbe(page);
  const like = page.locator('[data-post-id="p01"] [data-action="like"]');
  const favorite = page.locator('[data-post-id="p01"] [data-action="favorite"]');

  let hold = await holdListPosts(page, { page: 1, size: 6 });
  await like.click();
  await waitForListPostCall(page, { page: 1, size: 6 });
  await expect(like).toBeFocused();
  await expect(like.locator('[data-like-count]')).toHaveText('4');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await expect(like).not.toHaveClass(/is-liked/);
  await expect(like).toHaveClass(/is-bump/);

  await releaseListPosts(page, hold);
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toHaveClass(/is-liked/);
  await expect(like).toHaveClass(/is-bump/);
  await expect(like.locator('[data-like-count]')).toHaveText('5');
  await expect(like).toBeFocused();
  await like.dispatchEvent('animationend');
  await expect(like).not.toHaveClass(/is-bump/);

  hold = await holdListPosts(page, { page: 1, size: 6 });
  await like.click();
  await waitForListPostCall(page, { page: 1, size: 6 });
  await expect(like.locator('[data-like-count]')).toHaveText('5');
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).not.toHaveClass(/is-bump/);

  await releaseListPosts(page, hold);
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await expect(like).not.toHaveClass(/is-liked/);
  await expect(like.locator('[data-like-count]')).toHaveText('4');
  await expect(like).toBeFocused();

  hold = await holdListPosts(page, { page: 1, size: 6 });
  await favorite.click();
  await waitForListPostCall(page, { page: 1, size: 6 });
  await expect(favorite).toHaveAttribute('aria-pressed', 'false');
  await expect(favorite).not.toHaveClass(/is-active/);

  await releaseListPosts(page, hold);
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await expect(favorite).toHaveClass(/is-active/);
  await expect(favorite).toBeFocused();
  await expect(like).not.toHaveClass(/is-bump/);
});

test('关注更新推荐列表，签到只更新右栏并保持动态与跑马灯稳定', async ({ page }) => {
  await openFeed(page, '2024150101');
  const follow = page.locator('#rail-users [data-rail-follow]').first();
  await expect(follow).toBeVisible();
  const followeeId = await follow.getAttribute('data-rail-follow');
  await follow.click();
  await expect(page.locator('#cl-toast-wrap')).toContainText('Followed');
  await expect(page.locator(`#rail-users [data-rail-follow="${followeeId}"]`)).toHaveCount(0);

  const listHtml = await page.locator('#feed-list').innerHTML();
  const marqueeHtml = await page.locator('#feed-marquee').innerHTML();
  await page.locator('#rail-checkin [data-checkin-btn]').click();
  await expect(page.locator('#rail-checkin')).toContainText('Checked in today');
  await expect(page.locator('#feed-list')).toHaveJSProperty('innerHTML', listHtml);
  await expect(page.locator('#feed-marquee')).toHaveJSProperty('innerHTML', marqueeHtml);
});

test('右栏关注重复点击只提交一次，忙碌保留焦点且失败后解锁', async ({ page }) => {
  await openFeed(page, '2024150101');
  const follow = page.locator('#rail-users [data-rail-follow]').first();
  await expect(follow).toBeVisible();
  await follow.focus();
  await page.evaluate(() => {
    const store = window.SY.store;
    const originalFollow = store.follow;
    let release;
    const held = new Promise(resolve => { release = resolve; });
    window.__railFollowProbe = {
      calls: 0,
      release,
      restore() { store.follow = originalFollow; }
    };
    store.follow = async function (...args) {
      window.__railFollowProbe.calls++;
      await held;
      return { ok: false, error: '注入关注失败' };
    };
  });

  await follow.click();
  await follow.click({ force: true });
  await expect(follow).toHaveAttribute('data-busy', '1');
  await expect(follow).toHaveAttribute('aria-disabled', 'true');
  await expect(follow).toBeFocused();
  expect(await follow.evaluate(button => button.disabled)).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__railFollowProbe.calls)).toBe(1);

  await page.evaluate(() => window.__railFollowProbe.release());
  await expect(page.locator('#cl-toast-wrap')).toContainText('注入关注失败');
  expect(await follow.getAttribute('data-busy')).toBeNull();
  expect(await follow.getAttribute('aria-disabled')).toBeNull();
  await expect(follow).toBeFocused();
  await page.evaluate(() => window.__railFollowProbe.restore());
});

test('启动期并发事件保留最新跑马灯与 NEW，过期响应不提交 seenAt', async ({ page }) => {
  await login(page, '2024150101');
  await page.addInitScript(() => localStorage.setItem('sy_seen_at', '1'));
  await addListPostsProbe(page, [{ match: { page: 1, size: 4 } }]);
  await openStorePage(page, '/index.html');
  await waitForListPostCall(page, { page: 1, size: 4 });
  await holdListPosts(page, { page: 1, size: 4 });

  const created = await callStore(page, 'createPost', { content: '启动后的新摘要' });
  expect(created.ok).toBe(true);
  await waitForListPostCall(page, { page: 1, size: 4 }, 'held', 2);
  const holds = await page.evaluate(() => window.__feedListProbe.holds.map(hold => hold.id));
  await releaseListPosts(page, holds[0]);
  await waitForListPostCall(page, { page: 1, size: 4 }, 'released', 1);
  await expect(page.locator('#feed-marquee')).toBeEmpty();
  expect(await page.evaluate(() => localStorage.getItem('sy_seen_at'))).toBe('1');

  await releaseListPosts(page, holds[1]);
  await expect(page.locator('#feed-marquee')).toContainText('启动后的新摘要');
  await expect(page.locator('#feed-marquee .feed-marquee-newtag').first()).toHaveText('NEW');
  await expect(page.locator('#feed-list')).toContainText('启动后的新摘要');
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('sy_seen_at'))).not.toBe('1');
});

test('连续 change 丢弃过期跑马灯，列表只呈现最新内容', async ({ page }) => {
  await openFeed(page, '2024150101');
  await installListPostsProbe(page);
  const originalHtml = await page.locator('#feed-list').innerHTML();

  const firstHold = await holdListPosts(page, { page: 1, size: 4 });
  expect((await callStore(page, 'createPost', { content: '过期摘要' })).ok).toBe(true);
  await waitForListPostCall(page, { page: 1, size: 4 });
  const secondHold = await holdListPosts(page, { page: 1, size: 4 });
  expect((await callStore(page, 'createPost', { content: '新鲜摘要' })).ok).toBe(true);
  await waitForListPostCall(page, { page: 1, size: 4 }, 'held', 2);

  await releaseListPosts(page, firstHold);
  await waitForListPostCall(page, { page: 1, size: 4 }, 'released', 1);
  await expect(page.locator('#feed-list')).toHaveJSProperty('innerHTML', originalHtml);
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);

  await releaseListPosts(page, secondHold);
  await expect(page.locator('#feed-marquee')).toContainText('新鲜摘要');
  await expect(page.locator('#feed-marquee .feed-marquee-item').first()).toContainText('新鲜摘要');
  await expect(page.locator('#feed-list [data-post-id]').first()).toContainText('新鲜摘要');
});

test('静默跑马灯在途时切换 Tab，显式加载优先且失败不遗留骨架屏', async ({ page }) => {
  await openFeed(page, '2024150101');
  await installListPostsProbe(page);
  const marqueeHold = await holdListPosts(page, { page: 1, size: 4 });
  expect((await callStore(page, 'createPost', { content: '切 Tab 期间的过期摘要' })).ok).toBe(true);
  await waitForListPostCall(page, { page: 1, size: 4 });

  await page.getByRole('tab', { name: 'Following' }).click();
  await waitForListPostCall(page, { page: 1, size: 6, scope: 'following' }, 'done', 1);
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
  const followingHtml = await page.locator('#feed-list').innerHTML();
  await releaseListPosts(page, marqueeHold);
  await waitForListPostCall(page, { page: 1, size: 4 }, 'released', 1);
  await expect(page.locator('#feed-list')).toHaveJSProperty('innerHTML', followingHtml);
  await expect(page.getByRole('tab', { name: 'Following' })).toHaveAttribute('aria-selected', 'true');

  const failureHold = await holdListPosts(page, { page: 1, size: 6, scope: 'all' }, '注入列表读取失败');
  await page.getByRole('tab', { name: 'All posts' }).click();
  await waitForListPostCall(page, { page: 1, size: 6, scope: 'all' });
  await releaseListPosts(page, failureHold);
  await expect(page.locator('#feed-list .cl-empty-title')).toHaveText('Failed to load');
  await expect(page.locator('#feed-list')).toContainText('注入列表读取失败');
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);
});

test('删帖与权限变化刷新跑马灯，跨页登出复位 Tab 并清除私密摘要', async ({ page, context }) => {
  await login(page, '2024150102', { remember: true });
  expect((await callStore(page, 'createPost', { content: '旧账号私密摘要', visibility: 'private' })).ok).toBe(true);
  const created = await callStore(page, 'createPost', { content: '待删除摘要' });
  expect(created.ok).toBe(true);
  await openStorePage(page, '/index.html');
  await expect(page.locator('#feed-marquee')).toContainText('旧账号私密摘要');
  await expect(page.locator('#feed-marquee')).toContainText('待删除摘要');

  expect((await callStore(page, 'deletePost', created.post.id)).ok).toBe(true);
  await expect(page.locator('#feed-marquee')).not.toContainText('待删除摘要');
  await expect(page.locator('#feed-marquee')).toContainText('旧账号私密摘要');
  await page.getByRole('tab', { name: 'Following' }).click();
  await expect(page.getByRole('tab', { name: 'Following' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#feed-list .cl-skel-card')).toHaveCount(0);

  const second = await context.newPage();
  await openSessionStorePage(second);
  expect((await currentUser(second))?.id).toBe('u02');
  expect((await callStore(second, 'logout')).ok).toBe(true);
  await expect(page.getByRole('tab', { name: 'All posts' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Following' })).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('#feed-marquee')).not.toContainText('旧账号私密摘要');
  await expect(page.locator('#feed-guest-banner')).toContainText('Welcome to Liyuan Circle');
  expect(await currentUser(page)).toBeNull();
  await second.close();
});

test('连续 store 事件只提交最新列表响应，过期响应不覆盖新内容', async ({ page }) => {
  await openFeed(page, '2024150101');
  await installListPostsProbe(page);
  const firstHold = await holdListPosts(page, { page: 1, size: 6 });
  expect((await callStore(page, 'createPost', { content: '过期响应' })).ok).toBe(true);
  await waitForListPostCall(page, { page: 1, size: 6 });
  const secondHold = await holdListPosts(page, { page: 1, size: 6 });
  expect((await callStore(page, 'createPost', { content: '最新响应' })).ok).toBe(true);
  await waitForListPostCall(page, { page: 1, size: 6 }, 'held', 2);

  await releaseListPosts(page, secondHold);
  await expect(page.locator('#feed-list [data-post-id]').first()).toContainText('最新响应');
  await releaseListPosts(page, firstHold);
  await waitForListPostCall(page, { page: 1, size: 6 }, 'released', 2);
  await expect(page.locator('#feed-list [data-post-id]').first()).toContainText('最新响应');
});

test('真实 IntersectionObserver 在持续相交时自动重检，追加不并发并在末页停止', async ({ page }) => {
  await login(page, 'admin');
  const existing = await callStore(page, 'listPosts', { scope: 'all', includeHidden: true, size: 50 });
  expect(existing.ok).toBe(true);
  for (const post of existing.items) expect((await callStore(page, 'deletePost', post.id)).ok).toBe(true);
  expect((await callStore(page, 'logout')).ok).toBe(true);
  await login(page, '2024150102');
  for (let index = 1; index <= 18; index++) {
    expect((await callStore(page, 'createPost', { content: `短文本动态 ${index}` })).ok).toBe(true);
  }

  await page.setViewportSize({ width: 1280, height: 4000 });
  await addListPostsProbe(page, [
    { match: { page: 2, size: 6 } },
    { match: { page: 3, size: 6 } }
  ]);
  await openStorePage(page, '/index.html');
  await waitForListPostCall(page, { page: 2, size: 6 });
  const cards = page.locator('#feed-list [data-post-id]');
  await expect(cards).toHaveCount(6);
  const [secondHold, thirdHold] = await page.evaluate(() => window.__feedListProbe.holds.map(hold => hold.id));
  const sentinelState = () => page.evaluate(() => {
    const rect = document.getElementById('feed-sentinel').getBoundingClientRect();
    return {
      scrollY: window.scrollY,
      continuouslyIntersecting: rect.top <= window.innerHeight + 320 && rect.bottom >= -320
    };
  });
  const initialSentinel = await sentinelState();
  expect(initialSentinel.continuouslyIntersecting).toBe(true);

  await releaseListPosts(page, secondHold);
  await expect(cards).toHaveCount(12);
  await waitForListPostCall(page, { page: 3, size: 6 });
  const appendedSentinel = await sentinelState();
  expect(appendedSentinel.continuouslyIntersecting).toBe(true);
  expect(appendedSentinel.scrollY).toBe(initialSentinel.scrollY);

  await releaseListPosts(page, thirdHold);
  await expect(cards).toHaveCount(18);
  await expect(page.locator('#feed-end')).toBeVisible();
  await waitForListPostCall(page, { page: 3, size: 6 }, 'released', 1);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  await expect(page.locator('#feed-end')).toBeVisible();
});

test('第 2 页卡片点赞后保留已加载列表与焦点，静默刷新不出现骨架屏', async ({ page }) => {
  await openFeed(page, '2024150101');
  const cards = page.locator('#feed-list [data-post-id]');
  await expect(cards).toHaveCount(6);

  await page.locator('#feed-sentinel').scrollIntoViewIfNeeded();
  await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(12);
  const loadedCardCount = await cards.count();
  const secondPageCard = page.locator('#feed-list [data-post-id="p08"]');
  await secondPageCard.scrollIntoViewIfNeeded();
  await expect(secondPageCard).toBeVisible();
  const like = secondPageCard.locator('[data-action="like"]');
  await expect(like).toHaveAttribute('aria-pressed', 'false');

  await page.evaluate(() => {
    const list = document.getElementById('feed-list');
    window.__feedInteractionRefresh = { observed: false, skeletonSeen: false };
    window.__feedInteractionObserver = new MutationObserver(records => {
      const observation = window.__feedInteractionRefresh;
      if (list.querySelector('.cl-skel-card')) observation.skeletonSeen = true;
      if (records.some(record => record.type === 'childList' ||
        (record.type === 'attributes' && record.attributeName === 'aria-pressed'))) {
        observation.observed = true;
      }
    });
    window.__feedInteractionObserver.observe(list, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-pressed']
    });
  });

  await like.focus();
  await expect(like).toBeFocused();
  await like.click();
  await expect.poll(() => page.evaluate(() => window.__feedInteractionRefresh.observed)).toBe(true);

  expect(await cards.count()).toBeGreaterThanOrEqual(loadedCardCount);
  await expect(secondPageCard).toBeVisible();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toBeFocused();
  expect(await page.evaluate(() => window.__feedInteractionRefresh.skeletonSeen)).toBe(false);
});
