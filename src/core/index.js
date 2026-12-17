/* ============================================================
   荔园圈 · 数据层入口（src/core/index.js）
   负责人：高龙青（A）｜ 公共层，仅 A 维护
   说明：把公共核心与 5 个垂直模块的数据接口装配成对外唯一的 SY.store。
        页面与组件只通过 `store.xxx()` 访问数据，不直接操作 IndexedDB / localStorage。
   ============================================================ */

import { core } from './store-core.js';
import * as authApi from '../modules/auth/data.js';
import * as postApi from '../modules/post/data.js';
import * as socialApi from '../modules/social/data.js';
import * as discoverAdminApi from '../modules/discover-admin/data.js';

const store = {
  KEYS: core.KEYS,
  on: core.onPublic,
  off: core.offPublic,
  ready: core.ready,
  storageMode: core.storageMode,
  resetDemo: core.resetDemo,
  ...authApi,
  ...postApi,
  ...socialApi,
  ...discoverAdminApi
};

if (typeof window !== 'undefined') {
  window.SY = window.SY || {};
  window.SY.store = store;
}

export { store };