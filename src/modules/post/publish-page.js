/* ============================================================
   荔园圈 · 动态发布脚本（src/modules/post/publish-page.js）
   负责人：曾子煜（C）｜ publish.html（?id= 为编辑模式）
   P0 仅挂载公共壳层；P1 实现：
     - 登录守卫（未登录跳 login.html?next=publish.html）
     - 正文输入与 1000 字计数、#话题# 解析（最多 5 个）
     - 多图上传（最多 9 张，compressImage 压缩）、图片链接、调序与设为封面
     - 可见范围（public / friends / private）
     - 草稿自动保存与恢复（store.saveDraft / getDraft / clearDraft）
     - 提交：store.createPost / updatePost；成功后跳 post.html?id=
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell } from '../../components/shell.js';
import { compressImage } from '../../components/image.js';

  async function init() {
    await store.ready();
    mountShell({ active: 'publish' });
    // TODO(C)：P1 在此实现发布 / 编辑逻辑
  }

  function boot() {
    init().catch(function (e) { console.error('[page] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
