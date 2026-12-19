/* ============================================================
   荔园圈 · 发现页脚本（src/modules/discover-admin/discover-page.js）
   负责人：张逸（E）｜ discover.html（?q= 搜索 / ?topic= 话题）
   P0 仅挂载公共壳层；P1 实现：
     - 读取 ?q= 与 ?topic=，同步顶栏搜索框
     - 搜索输入防抖 300ms：store.search(keyword) 或 listPosts({keyword})
     - 结果关键词高亮（先 esc 转义再包裹 <mark>）
     - 热门话题 chips（getHotTopics）点击筛选
     - 28 天签到日历与连续天数（getCheckin / checkin）
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell } from '../../components/shell.js';
import { esc } from '../../components/format.js';

  async function init() {
    await store.ready();
    mountShell({ active: 'discover' });
    // TODO(E)：P1 在此实现发现页逻辑
  }

  function boot() {
    init().catch(function (e) { console.error('[page] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
