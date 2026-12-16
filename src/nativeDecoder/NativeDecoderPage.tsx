import { useEffect, useRef, useState } from 'react';
import type { CollectorState } from '../collector/nativeCollector';
import { readCollectorState } from '../collector/nativeCollector';
import { useNearbySnapshot } from '../collector/nearbyStore';
import { useCaptureProgress } from '../collector/useCaptureProgress';
import { useNearbyOverlayPush } from '../nearby/useNearbyOverlayPush';
import { BattleOverlayPush } from './BattleOverlayPush';

/**
 * 安卓前台服务自持解码页（2026-12-02，2026-12-07 补战斗球）。
 *
 * `NativeDecodeHost` 用 1x1 的不可见窗口加载 `站点/?nativeDecoder=1`，这里只做三件事：
 *
 * 1. 轮询采集状态并驱动 `useCaptureProgress`（live + 后台 + 2MiB 尾窗），持续写
 *    `nearbyStore` / 解码结果；
 * 2. `useNearbyOverlayPush` 把附近面板推给壳（同一个 `BattleOverlayController`）；
 * 3. `BattleOverlayPush` 把战斗球数据推给同一个控制器（2026-12-07 S31）：12-02 只搬了
 *    面板，球仍由 Activity 主页面推，页面被冻结后球就停在最后一帧。
 *
 * 刻意不挂路由、教程、自动导入、BattleHudOrb：这些都属于主页面，重复挂载会出现
 * 第二个数据源 / 第二个推送方。战斗球这里用的是只推数据、不渲染界面的
 * `BattleOverlayPush`，命中与字段口径和 `BattleHudOrb` 共用同一组函数。
 *
 * 推送要等第一帧解码结果出来才挂载（见组件内注释）：宿主接管的那一刻面板 / 球上已有
 * 主页面推的数据，先推空帧会闪一下空白 / 把球收起。
 *
 * 页面自身还暴露 `window.__rocoNativeProbe`，壳用它确认「加载的确实是这个最小模式」
 * （只作诊断：壳的存活判定看的是 evaluateJavascript 有没有回执）。
 */

/** 与悬浮球 / 附近页同一档：尾部 2MiB，后台也保持解码（见 useCaptureProgress 注释）。 */
const NATIVE_WINDOW_BYTES = 2 * 1024 * 1024;
/** 采集状态轮询间隔：与 useNearbyOverlayPush 的 800ms 对齐。 */
const STATE_POLL_MS = 800;

declare global {
  interface Window {
    /** 前台服务自持解码页的存活标记；壳用它确认页面模式，缺失只影响日志。 */
    __rocoNativeProbe?: () => string;
  }
}

export function NativeDecoderPage() {
  const [state, setState] = useState<CollectorState | null>(null);
  const disposed = useRef(false);

  useCaptureProgress(state, {
    live: true,
    persist: false,
    background: true,
    windowBytes: NATIVE_WINDOW_BYTES,
  });
  // 等第一帧解出来再挂推送：宿主接管时面板上已经有主页面推的数据，
  // 一开始就推「空帧」会把面板清空几秒（AC-3 要求内容连续）。
  const snapshot = useNearbySnapshot();

  useEffect(() => {
    disposed.current = false;
    let reading = false;
    const read = () => {
      if (disposed.current || reading) return;
      reading = true;
      readCollectorState()
        .then((next) => {
          if (disposed.current) return;
          // 只关心「采集中 / 采集的是哪个文件」：每 800ms 无条件 setState 会让整个
          // 页面（含推送 hook）跟着重渲染，和安卓壳心跳的坑一样（见 useNearbyOverlayPush）。
          setState((prev) => (
            prev != null && next != null && prev.phase === next.phase && prev.fileId === next.fileId
              ? prev
              : next
          ));
        })
        .catch(() => {
          /* 桥短暂读不到：保持上一帧，下一轮再试 */
        })
        .finally(() => {
          reading = false;
        });
    };
    read();
    const timer = window.setInterval(read, STATE_POLL_MS);
    // 页面被系统压住后再回到可见时立刻补一轮，不用等下一个 800ms
    const onVisible = () => read();
    document.addEventListener('visibilitychange', onVisible);
    window.__rocoNativeProbe = () => 'ok';
    return () => {
      disposed.current = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      delete window.__rocoNativeProbe;
    };
  }, []);

  // 最小模式不渲染任何界面：窗口本身只有 1x1、透明且不可触摸
  return snapshot == null ? null : (
    <>
      <OverlayPush />
      <BattleOverlayPush capturing={state?.phase === 'capturing'} />
    </>
  );
}

/**
 * 推送挂在独立组件里：这样「第一帧解出来」之前不会挂载（见上面的注释）。
 * 只做推送，不渲染任何东西。
 */
function OverlayPush() {
  useNearbyOverlayPush();
  return null;
}
