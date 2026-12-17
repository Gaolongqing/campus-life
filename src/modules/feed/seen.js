/* 首页时间流 · 已读游标（用于 NEW 标记与跑马灯）
   负责人：高龙青（A）｜ 属于 feed 模块自己的轻量状态，走 core 的本地偏好封装。 */
import { core } from '../../core/store-core.js';

export function getSeenAt() {
  const value = Number(core.localGet(core.KEYS.SEEN));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function setSeenAt(ts) {
  core.localSet(core.KEYS.SEEN, ts == null ? String(Date.now()) : String(ts));
}