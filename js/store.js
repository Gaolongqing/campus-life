/* ============================================================
   荔园圈 · 数据层入口（js/store.js）
   负责人：高龙青（A）｜ 公共层，仅 A 维护，其他成员只读调用
   加载顺序（必须按此顺序）：
     js/seed.js → js/store/core.js → auth.js → posts.js → social.js
     → discover.js → admin.js → js/store.js → js/ui.js → 页面脚本
   ============================================================ */

window.SY = window.SY || {};
window.SY.store = window.SY.store || {};

/* 各领域模块加载时已捕获内部 core 引用，这里删除临时内部入口；
   页面脚本只能通过公开的 SY.store.* 调用数据接口，不直接读写 localStorage。 */
(function () {
  'use strict';
  try {
    delete window.SY._storeCore;
  } catch (e) {
    window.SY._storeCore = undefined;
  }
})();
