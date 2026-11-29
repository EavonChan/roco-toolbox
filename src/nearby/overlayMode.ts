import type { CaptureFocus } from '../collector/captureFocusStore';
import type { NearbyOverlayPanels } from './overlayPanels';

/**
 * 悬浮面板跟随采集模式（2026-11-29 AC-51，用户实机反馈）。
 *
 * 用户原话：「我选择战斗，悬浮窗还是把跑图的小地图展示出来了」。
 * 已确认口径：**跟随当前采集模式**；悬浮窗设置里的两个开关仍然可以手动强制打开。
 *
 * - 没手动改过开关（`manual === null`）→ 只显示当前模式那一块：
 *   战斗模式只有顶部命中区，跑图模式才有标题行 / 列表 / 小地图；
 * - 手动改过（`manual` 有值，含显式双开）→ 原样用用户的值。
 *
 * 这里只做纯计算，不读 store、不碰 localStorage：调用方给什么就算什么。
 */
const BATTLE_ONLY: NearbyOverlayPanels = { battle: true, nearby: false };
const NEARBY_ONLY: NearbyOverlayPanels = { battle: false, nearby: true };

export function resolveOverlayPanels(
  focus: CaptureFocus,
  manual: NearbyOverlayPanels | null,
): NearbyOverlayPanels {
  // 手动值优先：用户显式开过 / 关过就按用户的来（含「手动两块都开」）
  if (manual !== null) return { battle: manual.battle, nearby: manual.nearby };
  const followed = focus === 'battle' ? BATTLE_ONLY : NEARBY_ONLY;
  return { battle: followed.battle, nearby: followed.nearby };
}
