/* ============================================================
   荔园圈 · 用户系统脚本（src/modules/auth/page.js）
   负责人：何宇迪（B）｜ login.html / register.html / forgot.html 共用
   P0 仅挂载公共壳层；P1 按 body[data-page] 分别实现：
     - login   ：表单校验、密码可见切换、记住我、冻结倒计时、next 回跳、已登录跳首页
     - register：实时校验（学号/昵称唯一）、密码强度、确认密码、注册即登录
     - forgot  ：学号校验 → 重置密码 → 引导回登录页
   数据接口见 src/core/index.js（store）的 register / login / logout / resetPasswordByStudentId
   ============================================================ */

import { store } from '../../core/index.js';
import { ui } from '../../components/ui.js';

  async function init() {
    await store.ready();
    ui.mountShell({ active: '' });
    // TODO(B)：P1 在此根据 document.body.getAttribute('data-page') 初始化对应表单
  }

  function boot() {
    init().catch(function (e) { console.error('[page] 初始化失败', e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
