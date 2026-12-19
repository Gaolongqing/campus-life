/* ============================================================
   荔园圈 · 个人主页 / 用户主页脚本（src/modules/social/page.js）
   负责人：邓文锐（D）｜ profile.html / user.html?id=
   P0 仅挂载公共壳层；P1 实现：
     - profile.html：登录守卫、资料卡、编辑资料弹窗（updateProfile）、修改密码（changePassword）
     - Tab：我的动态（scope:'self'）/ 我的收藏（scope:'favorites'，?tab=favorites）/ 我的相册
     - user.html：读取 ?id= → getUser(id)、getFollowStats(id)、listPosts({scope:'user', userId:id})
     - 关注/取关按钮三态与乐观更新、关注/粉丝列表弹窗（getFollowing / getFollowers）
     - 本人访问 user.html?id=自己 时跳转 profile.html
   ============================================================ */

import { store } from '../../core/index.js';
import { mountShell } from '../../components/shell.js';

  async function init() {
    await store.ready();
    var page = document.body.getAttribute('data-page');
    mountShell({ active: page === 'user' ? 'user' : 'profile' });
    // TODO(D)：P1 在此实现个人主页 / 用户主页逻辑
  }

  function boot() {
    init().catch(function (e) { console.error('[page] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
