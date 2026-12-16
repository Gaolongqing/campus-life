/* ============================================================
   荔园圈 · 管理员后台脚本（js/admin.js）
   负责人：组员 E（姓名待补）｜ admin.html
   P0 仅挂载公共壳层；P1 实现：
     - 角色守卫：仅 role === 'admin' 可进入；游客跳 login.html?next=admin.html；学生无权限空状态
     - 数据概览：SY.store.adminStats()
     - 用户管理：listUsers({keyword})、banUser / unbanUser / resetUserProfile（二次确认）
     - 动态管理：listPosts({scope:'all', includeHidden:true})、takeDownPost / restorePost（二次确认）
     - 重置演示数据：SY.store.resetDemo()（二次确认）
   ============================================================ */

(function () {
  'use strict';

  function init() {
    SY.ui.mountShell({ active: 'admin' });
    // TODO(E)：P1 在此实现管理后台逻辑
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();