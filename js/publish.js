/* ============================================================
   荔园圈 · 动态发布脚本（js/publish.js）
   负责人：曾子煜（C）｜ publish.html（?id= 为编辑模式）
   P0 仅挂载公共壳层；P1 实现：
     - 登录守卫（未登录跳 login.html?next=publish.html）
     - 正文输入与 1000 字计数、#话题# 解析（最多 5 个）
     - 多图上传（最多 9 张，SY.ui.compressImage 压缩）、图片链接、调序与设为封面
     - 可见范围（public / friends / private）
     - 草稿自动保存与恢复（SY.store.saveDraft / getDraft / clearDraft）
     - 提交：SY.store.createPost / updatePost；成功后跳 post.html?id=
   ============================================================ */

(function () {
  'use strict';

  function init() {
    SY.ui.mountShell({ active: 'publish' });
    // TODO(C)：P1 在此实现发布 / 编辑逻辑
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();