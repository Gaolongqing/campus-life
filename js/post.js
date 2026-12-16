/* ============================================================
   荔园圈 · 动态详情脚本（js/post.js）
   负责人：曾子煜（C）｜ post.html?id=
   P0 仅挂载公共壳层；P1 实现：
     - 读取 ?id= → SY.store.getPost(id)；不存在/无权限展示空状态
     - 展示作者、正文、配图（点击放大）、话题、可见范围、时间
     - 点赞 / 收藏 / 转发（可复用 SY.ui 的 data-action 事件委托）
     - 评论区：列表、图片评论、发表（addComment）、删除（deleteComment）
     - 编辑 / 删除动态入口（作者本人）；管理员下架入口
   ============================================================ */

(function () {
  'use strict';

  function init() {
    SY.ui.mountShell({ active: '' });
    // TODO(C)：P1 在此实现详情页逻辑
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();