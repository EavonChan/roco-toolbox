import { useMemo } from 'react';
import { createModuleStore } from '../ui/createModuleStore';

/**
 * 手机端悬浮球「展开后显示哪些面板」配置（2026-11-08）。
 *
 * 口径见 docs/手机端悬浮窗-方案.md §2.1 / §7：
 * - 只有一个球，展开后顶部是战斗命中、下面是附近面板（地图 + 紧凑列表）；
 * - 两项可自由组合，至少保留一项；默认两个都开；
 * - 只存本机（`roco.nearbyOverlayPanels`），不跟随账号、不与 PC 同步。
 *
 * 2026-11-29（AC-51）：面板改成**跟随采集模式**（见 overlayMode.ts），所以还要能表达
 * 「用户到底手动改过没有」：
 * - 读不到 / 旧数据 `{battle:true,nearby:true}` → 未手动设置，跟随模式；
 * - 用户在设置里切过开关 → 记成手动值（另存一个标记键，不动原来的值形状）；
 * - 旧数据里不是默认双开（`{false,true}` / `{true,false}`）→ 视作当年手动选过，保留用户选择。
 */
export interface NearbyOverlayPanels {
  /** 展开后顶部一行战斗命中（命中数量 + 当前目标） */
  battle: boolean;
  /** 展开后下方的附近面板（地图 + 紧凑列表） */
  nearby: boolean;
}

export type NearbyOverlayPanelKey = keyof NearbyOverlayPanels;

export const NEARBY_OVERLAY_PANELS_KEY = 'roco.nearbyOverlayPanels';

/**
 * 「用户手动改过开关」的标记键（2026-11-29）。
 * 单独一个键是为了不动 `roco.nearbyOverlayPanels` 的形状，
 * 老版本 / 老壳读到的仍是 `{battle,nearby}` 两个字段。
 */
export const NEARBY_OVERLAY_PANELS_MANUAL_KEY = 'roco.nearbyOverlayPanels.manual';

export const DEFAULT_NEARBY_OVERLAY_PANELS: NearbyOverlayPanels = { battle: true, nearby: true };

/**
 * 缺字段 / 非布尔 / 坏数据一律按「开启」处理：
 * 旧 APK、旧网页或早期本机记忆缺字段时，行为与「两个都开」一致。
 */
export function normalizeNearbyOverlayPanels(value: unknown): NearbyOverlayPanels {
  if (!value || typeof value !== 'object') return { ...DEFAULT_NEARBY_OVERLAY_PANELS };
  const record = value as Record<string, unknown>;
  const battle = typeof record.battle === 'boolean' ? record.battle : true;
  const nearby = typeof record.nearby === 'boolean' ? record.nearby : true;
  // 两项都关没有意义（展开后什么都没有），回退默认
  if (!battle && !nearby) return { ...DEFAULT_NEARBY_OVERLAY_PANELS };
  return { battle, nearby };
}

/**
 * 手升值推导（纯函数，便于单测）：
 * - 有手动标记 → 就是这份值（含显式 `{true,true}`「两块都强制打开」）；
 * - 没有标记但不是默认双开 → 旧版本留下的明确选择，按手动值处理，别把老用户的设置吞掉；
 * - 其余（没有 / 默认双开）→ `null`，跟随采集模式。
 */
export function deriveManualNearbyOverlayPanels(
  stored: NearbyOverlayPanels,
  manualFlag: boolean,
): NearbyOverlayPanels | null {
  const panels = normalizeNearbyOverlayPanels(stored);
  if (manualFlag) return panels;
  const isDefault =
    panels.battle === DEFAULT_NEARBY_OVERLAY_PANELS.battle &&
    panels.nearby === DEFAULT_NEARBY_OVERLAY_PANELS.nearby;
  return isDefault ? null : panels;
}

const store = createModuleStore<NearbyOverlayPanels>({ ...DEFAULT_NEARBY_OVERLAY_PANELS }, {
  persistKey: NEARBY_OVERLAY_PANELS_KEY,
  migrate: normalizeNearbyOverlayPanels,
});

const manualStore = createModuleStore<boolean>(false, {
  persistKey: NEARBY_OVERLAY_PANELS_MANUAL_KEY,
  migrate: (loaded) => loaded === true,
});

export function readNearbyOverlayPanels(): NearbyOverlayPanels {
  return normalizeNearbyOverlayPanels(store.get());
}

/**
 * 用户手动设置过的面板值；`null` 表示没手动设置过（跟随采集模式）。
 * 悬浮窗推送与「附近」页开关都按这个值判断要不要强制显示。
 */
export function readNearbyOverlayPanelsManual(): NearbyOverlayPanels | null {
  return deriveManualNearbyOverlayPanels(readNearbyOverlayPanels(), manualStore.get() === true);
}

/** 「附近」页设置区的 hook：配置变化时触发重渲染（写入时已归一化，直接返回引用） */
export function useNearbyOverlayPanels(): NearbyOverlayPanels {
  return store.use();
}

/** 「附近」页设置区的 hook：手动值（`null` = 跟随采集模式），开关状态按它渲染 */
export function useNearbyOverlayPanelsManual(): NearbyOverlayPanels | null {
  const stored = store.use();
  const manualFlag = manualStore.use();
  return useMemo(
    () => deriveManualNearbyOverlayPanels(stored, manualFlag === true),
    [stored, manualFlag],
  );
}

export function setNearbyOverlayPanels(panels: NearbyOverlayPanels): NearbyOverlayPanels {
  const next = normalizeNearbyOverlayPanels(panels);
  store.set(next);
  // 显式写入 = 用户 / 测试明确指定过，之后不再跟随采集模式
  manualStore.set(true);
  return next;
}

/** 切换单项；关掉最后一项时不生效（返回当前值）。 */
export function setNearbyOverlayPanel(key: NearbyOverlayPanelKey, enabled: boolean): NearbyOverlayPanels {
  const current = readNearbyOverlayPanels();
  const next = { ...current, [key]: enabled };
  if (!next.battle && !next.nearby) return current;
  store.set(next);
  manualStore.set(true);
  return next;
}

/** 这项是不是「最后一个还开着的」：是则界面置灰，避免两个都关。 */
export function isLastEnabledNearbyOverlayPanel(
  panels: NearbyOverlayPanels,
  key: NearbyOverlayPanelKey,
): boolean {
  const other: NearbyOverlayPanelKey = key === 'battle' ? 'nearby' : 'battle';
  return panels[key] && !panels[other];
}

/** 测试用：恢复默认（两个都开、未手动设置 → 跟随采集模式）。 */
export function resetNearbyOverlayPanelsForTest(): void {
  store.set({ ...DEFAULT_NEARBY_OVERLAY_PANELS });
  manualStore.set(false);
}
