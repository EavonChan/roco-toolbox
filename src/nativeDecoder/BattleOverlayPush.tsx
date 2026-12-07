import { useCallback, useEffect, useMemo, useRef } from 'react';
import { battleTargetHit, useBattleTarget } from '../collector/battleTargetStore';
import {
  hasNativeBattleOverlay,
  updateBattleOverlay,
  type BattleOverlayPayload,
} from '../collector/nativeCollector';
import { useNearbySnapshot } from '../collector/nearbyStore';
import { registerLiveTick } from '../collector/useCaptureProgress';
import { battleOverlayFields } from '../ui/BattleHudOrb';

/**
 * 服务自持页的战斗球数据源（2026-12-07，S31）。
 *
 * 12-02 把「附近面板」搬进了前台服务自持页，但战斗球的唯一推送方仍是 Activity 主页面
 * （`BattleHudOrb`）。主页面被冻结 / 渲染进程被回收后球就不再更新——球在、不更新。
 *
 * 这里在 `?nativeDecoder=1` 的最小页里挂第二个、**只推战斗球**的推送方：
 * - 数据用同一份 `useNearbySnapshot().encounter`；
 * - 命中判定调主页面同一个 `battleTargetHit`，详情字段调同一个 `battleOverlayFields`，
 *   两边口径不可能漂移；
 * - 桥方法复用 `updateBattleOverlay`，壳侧不加新动作。
 *
 * 推送时机：
 * - encounter / 命中 / 采集状态变化时立即推；
 * - 采集期间再由壳的原生心跳 `__rocoLiveTick` 补推一次（`registerLiveTick`）：
 *   网页定时器在后台会被节流，原生 `evaluateJavascript` 不会。补推保证两件事——
 *   主页面冻结前留下的最后一帧会被宿主重新写成「可见 + 最新数据」；
 *   浸泡脚本也能用「球最近一次更新时间」判断球的数据源还活着（S28 的盲区）。
 *
 * 采集停止推 `visible:false` 收起；宿主 stop 时 `OverlayBus.hide()` 还有一道兜底。
 * 不在这里推卸载收起：宿主重建 WebView 时球应保留最后一帧，而不是闪一下消失。
 */
export function BattleOverlayPush({ capturing }: { capturing: boolean }) {
  const snapshot = useNearbySnapshot();
  const target = useBattleTarget();
  const encounter = snapshot?.encounter ?? null;
  const hit = encounter != null && battleTargetHit(target, encounter);
  const fields = useMemo(() => battleOverlayFields(encounter), [encounter]);
  const fieldsKey = JSON.stringify(fields);
  const supported = hasNativeBattleOverlay();

  const payload = capturing
    ? ({ visible: true, hit, fields } satisfies BattleOverlayPayload)
    : ({ visible: false } satisfies BattleOverlayPayload);
  // 心跳补推读 ref：触发时推的一定是最新一帧，而不是排期那一刻的旧数据
  const payloadRef = useRef<BattleOverlayPayload>(payload);
  payloadRef.current = payload;

  const push = useCallback(() => {
    // 桥超时 / 旧壳：球这条路不可用时保持安静，主页面（host 未接管时）仍是兜底数据源
    void updateBattleOverlay(payloadRef.current).catch(() => { /* 下一轮心跳再试 */ });
  }, []);

  useEffect(() => {
    if (!supported) return;
    push();
  }, [supported, push, capturing, hit, fieldsKey]);

  useEffect(() => {
    if (!supported || !capturing) return;
    return registerLiveTick(push);
  }, [supported, capturing, push]);

  return null;
}
