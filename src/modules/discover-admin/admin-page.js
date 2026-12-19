/* ============================================================
   荔园圈 · 管理员后台脚本（src/modules/discover-admin/admin-page.js）
   负责人：张逸（E）｜ admin.html
   P0 仅挂载公共壳层；P1 实现：
     - 角色守卫：仅 role === 'admin' 可进入；游客跳 login.html?next=admin.html；学生无权限空状态
     - 数据概览：store.adminStats()
     - 用户管理：listUsers({keyword})、banUser / unbanUser / resetUserProfile（二次确认）
     - 动态管理：listPosts({scope:'all', includeHidden:true})、takeDownPost / restorePost（二次确认）
     - 重置演示数据：store.resetDemo()（二次确认）
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell } from '../../components/shell.js';

  async function init() {
    await store.ready();
    mountShell({ active: 'admin' });
    // TODO(E)：P1 在此实现管理后台逻辑
  }

  function boot() {
    init().catch(function (e) { console.error('[page] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
