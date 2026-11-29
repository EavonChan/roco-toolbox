/**
 * 采集进度视图投影（AC-48 / AC-49，2026-11-29 用户实机反馈）。
 *
 * 背景：采集状态是每 1.2s 轮询读出来的，同一轮次里 `progress.stage` 会回退
 * （ready → collecting），停止保存 / 切换文件时解析结果还会短暂变空。
 * 面板如果直接「按阶段查表画百分比 + 每次轮询重算三项检查」，就会出现
 * 用户看到的两件事：进度条 40% ↔ 60% 来回跳、下面三项状态一闪一闪。
 *
 * 所以面板不再直接画查表值，而是把「这一轮想要的阶段 / 百分比 / 检查」交给这个纯函数，
 * 由它跟上一帧视图取较后者：百分比只增不减、阶段只前进、检查一旦达成就锁定。
 * 只有重新开始采集（`restart`）才允许归零——这是唯一会回退的入口。
 */

export type CaptureStage = 'collect' | 'save' | 'import' | 'sync';

export interface CaptureProgressView {
  stage: CaptureStage;
  pct: number;
  /** 三项检查：一旦为 true 就锁定，轮询缺失 / 回退不改回 false */
  checks: { role?: boolean; bag?: boolean; egg?: boolean };
}

export interface CaptureProgressInput {
  stage?: CaptureStage;
  targetPct?: number;
  checks?: Partial<CaptureProgressView['checks']>;
  /** 重新开始采集：完全重置（pct 0、checks 清空、stage collect） */
  restart?: boolean;
}

/** 阶段先后顺序：只允许沿这个方向前进。 */
const STAGE_ORDER: readonly CaptureStage[] = ['collect', 'save', 'import', 'sync'];

const CHECK_KEYS = ['role', 'bag', 'egg'] as const;

function isStage(value: unknown): value is CaptureStage {
  return typeof value === 'string' && (STAGE_ORDER as readonly string[]).includes(value);
}

/** 阶段序号；未知阶段按第一个算（宁可不前进，也不跳到一个不存在的阶段）。 */
function stageRank(stage: unknown): number {
  return isStage(stage) ? STAGE_ORDER.indexOf(stage) : 0;
}

function blankChecks(): Required<CaptureProgressView['checks']> {
  return { role: false, bag: false, egg: false };
}

/** 检查只做「或」：上一帧已达成的不因这一帧缺失 / 回退而变回 false。 */
function mergeChecks(
  prev: CaptureProgressView['checks'] | undefined,
  input: Partial<CaptureProgressView['checks']> | undefined,
): Required<CaptureProgressView['checks']> {
  const next = blankChecks();
  for (const key of CHECK_KEYS) next[key] = prev?.[key] === true || input?.[key] === true;
  return next;
}

/**
 * 把这一轮的输入投影成界面该显示的视图。
 *
 * - `restart: true` → 完全重置，返回 `{ collect, 0, 全 false }`（本帧输入不再应用，
 *   调用方若要立刻接上新数据，重置后再投影一次即可）；
 * - `pct` 取 `max(上一帧, 目标值)`，并夹在 0~100；
 * - `stage` 取序号较后者，输入缺失 / 更靠前时保持上一帧；
 * - `checks` 只锁定为 true，不回落。
 */
export function projectCaptureProgress(
  prev: CaptureProgressView,
  input: CaptureProgressInput,
): CaptureProgressView {
  if (input.restart) return { stage: 'collect', pct: 0, checks: blankChecks() };

  const prevPct = Number.isFinite(prev.pct) ? prev.pct : 0;
  const targetPct = Number(input.targetPct);
  const pct = Number.isFinite(targetPct)
    ? Math.max(prevPct, Math.min(100, Math.max(0, targetPct)))
    : prevPct;

  const prevStage: CaptureStage = isStage(prev.stage) ? prev.stage : 'collect';
  const stage = isStage(input.stage) && stageRank(input.stage) > stageRank(prevStage)
    ? input.stage
    : prevStage;

  return { stage, pct, checks: mergeChecks(prev.checks, input.checks) };
}
