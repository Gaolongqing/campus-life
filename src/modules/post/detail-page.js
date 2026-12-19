/* ============================================================
   荔园圈 · 动态详情脚本（src/modules/post/detail-page.js）
   负责人：曾子煜（C）｜ post.html?id=
   P0 仅挂载公共壳层；P1 实现：
     - 读取 ?id= → store.getPost(id)；不存在/无权限展示空状态
     - 展示作者、正文、配图（点击放大）、话题、可见范围、时间
     - 点赞 / 收藏 / 转发（可复用 ui 的 data-action 事件委托）
     - 评论区：列表、图片评论、发表（addComment）、删除（deleteComment）
     - 编辑 / 删除动态入口（作者本人）；管理员下架入口
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell } from '../../components/shell.js';

  async function init() {
    await store.ready();
    mountShell({ active: '' });
    // TODO(C)：P1 在此实现详情页逻辑
  }

  function boot() {
    init().catch(function (e) { console.error('[page] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
