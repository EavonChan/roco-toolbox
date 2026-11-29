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

/**
 * PC 悬浮小窗默认显示两块（2026-11-29 R12）。
 *
 * 手机上的「跟随采集模式」是因为只有一颗球、展开后要跟当前玩法；PC 是没有悬浮球的
 * 独立置顶窗，用户要的是同时看到战斗 + 跑图，所以未手动设置时默认双开。
 * 用户手动改过「悬浮窗显示」开关时，仍以手动值为准。
 */
export const DESKTOP_OVERLAY_PANELS: NearbyOverlayPanels = { battle: true, nearby: true };

export function resolveDesktopOverlayPanels(manual: NearbyOverlayPanels | null): NearbyOverlayPanels {
  if (manual !== null) return { battle: manual.battle, nearby: manual.nearby };
  return DESKTOP_OVERLAY_PANELS;
}

export function resolveOverlayPanels(
  focus: CaptureFocus,
  manual: NearbyOverlayPanels | null,
): NearbyOverlayPanels {
  // 手动值优先：用户显式开过 / 关过就按用户的来（含「手动两块都开」）
  if (manual !== null) return { battle: manual.battle, nearby: manual.nearby };
  const followed = focus === 'battle' ? BATTLE_ONLY : NEARBY_ONLY;
  return { battle: followed.battle, nearby: followed.nearby };
}
