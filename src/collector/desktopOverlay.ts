/**
 * PC 附近精灵悬浮小窗（2026-11-08）。
 *
 * 主窗口「附近」页把解析好的列表 + 自身坐标推给主进程，主进程渲染一个无边框置顶小窗
 * （列表 + 小地图）。手机端没有这套接口，调用会静默跳过；安卓悬浮窗仍走 RocoCapture。
 */
export interface DesktopOverlayPet {
  key: string;
  name: string;
  level: number;
  kinds: string[];
  rare: boolean;
  alert: boolean;
  /** 命中原因：demand / alert / rare / colorful / shiny / pollution */
  reason?: string | null;
  nature: string | null;
  gender: string | null;
  /** 相对自身（或估算中心）的距离，米 */
  distanceM: number | null;
  bearingLabel: string | null;
  /** 8 方位箭头（与 bearingLabel 同源，随自身朝向旋转）；没有有效方向时为 null */
  bearingArrow?: string | null;
  /** 声音分贝（-100~100）：小窗直接显示 `+99dB`，不再用「婉转声 / 粗嗓门」分类词 */
  voiceDb?: number | null;
  /** 身高 / 体重百分位（0-100）；图鉴缺区间时为 null */
  heightPct?: number | null;
  weightPct?: number | null;
  x: number | null;
  y: number | null;
}

/**
 * 战斗卡（PC 悬浮小窗，2026-11-29 R12）。
 *
 * 字段口径与手机端 `BattleOverlayController` / `battleOverlayFields` 同源：
 * 名字 / 性别 / 等级 / 性格 / 声音（第一排）+ 身高 / 体重（第二排），
 * 性格未确认、声音缺失时渲染端给 `性格 --` / `声音 --` 占位，不静默少一段。
 */
export interface DesktopOverlayBattle {
  /** 战斗中的守卫名（如「龙棋士」），与 SeasonEncounter.guardName 一致 */
  guardName: string;
  /** 显示名：捕获后为精灵名，还没拿到真实 petId 时回退守卫名（与移动端一致） */
  name: string;
  level: number;
  /** 公 / 母；未知为空串 */
  gender: string;
  /** 性格；未确认 / 未收录为 null（渲染端给占位） */
  nature: string | null;
  /** 身高（米，协议厘米 / 100）；缺失为 null */
  heightM: number | null;
  /** 体重（千克，协议克 / 1000）；缺失为 null */
  weightKg: number | null;
  /** 身高 / 体重百分位（0-100）；图鉴缺区间时为 null */
  heightPct: number | null;
  weightPct: number | null;
  /** 声音分贝（-100~100）；战斗帧没有时为 null */
  voiceDb: number | null;
  /** 体型牌（与附近列表 / 移动端同源，显式判定结果） */
  bodyKinds: Array<'small' | 'big'>;
  /** 是否命中「战斗目标」（命中时战斗卡高亮 + 「命中目标」标签） */
  hitTarget: boolean;
  updatedAt: number;
}

export interface DesktopOverlayPayload {
  capturing: boolean;
  /** 是否已拿到登录密钥（没拿到时小窗显示「等待登录」） */
  hasKey: boolean;
  scene: number | null;
  self: { x: number; y: number } | null;
  pets: DesktopOverlayPet[];
  updatedAt: number;
  /** 自身朝向（0 = 正北、顺时针，度）：小窗自身点按它旋转；null 时退回圆点 */
  selfHeading?: number | null;
  /** 地图点位（附近所有带坐标的精灵）；缺省时退回 pets */
  mapPets?: Array<{ key: string; kinds: string[]; rare: boolean; alert: boolean; x: number; y: number }>;
  /** 当前战斗卡数据；没有赛季奇遇守卫时为 null（小窗显示「战斗：未检测到守卫」） */
  battle?: DesktopOverlayBattle | null;
  /** 「悬浮窗显示」开关：战斗块是否显示（PC 默认开） */
  showBattle?: boolean;
  /** 「悬浮窗显示」开关：附近块是否显示（PC 默认开） */
  showNearby?: boolean;
}

export function isDesktopOverlaySupported(): boolean {
  return typeof window !== 'undefined' && typeof window.rocoDesktop?.updateNearbyOverlay === 'function';
}

/** 推送数据（空串表示隐藏内容，但窗口由 show/hide 控制） */
export async function pushNearbyOverlay(payload: DesktopOverlayPayload): Promise<void> {
  await window.rocoDesktop?.updateNearbyOverlay?.(JSON.stringify(payload));
}

export async function showNearbyOverlay(): Promise<void> {
  await window.rocoDesktop?.showOverlay?.();
}

export async function hideNearbyOverlay(): Promise<void> {
  await window.rocoDesktop?.hideOverlay?.();
}

export interface DesktopOverlayState {
  theme: 'dark' | 'light';
  collapsed: boolean;
  /** 高级：鼠标直接落到游戏、点不到小窗（Ctrl+Alt+O 恢复） */
  clickThrough: boolean;
}

export async function readDesktopOverlayState(): Promise<DesktopOverlayState | null> {
  if (!window.rocoDesktop?.getOverlayState) return null;
  try {
    const text = await window.rocoDesktop.getOverlayState();
    const parsed = JSON.parse(String(text ?? ''));
    return {
      theme: parsed?.theme === 'light' ? 'light' : 'dark',
      collapsed: Boolean(parsed?.collapsed),
      clickThrough: Boolean(parsed?.clickThrough),
    };
  } catch {
    return null;
  }
}

export async function setDesktopOverlayClickThrough(flag: boolean): Promise<void> {
  await window.rocoDesktop?.setOverlayClickThrough?.(flag);
}
