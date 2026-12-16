import type { ReactElement } from 'react';
import type { SpeciesEntry } from '../domain/types';
import { formatHeight, formatWeight } from './plan/eggStoreView';
import { formatEggObtainedAtFull } from './plan/eggTime';

/**
 * 蛋详情「三格 + 获取时间」（2026-12-09 标注）。
 *
 * 集市改价浮窗、订单浮窗、蛋仓详情浮窗**共用这一份**，避免三处样式各写一套：
 * - 第一行三格：尺寸 / 重量 / 声音（浅底 + 描边，上标签下值）；
 * - 第二行：获取时间（左侧标签 / 右侧时间值，与订单浮窗下方时间行同款）。
 *
 * 声音取三级兜底：有分贝写分贝 → 档位写成 `+100` / `-100` 也写分贝 → 只有档位文字就原样
 * → `unknown` / 空值写「—」。不编造缺的数据。
 *
 * 2026-12-10：只在「重量」格下加一行百分比（按物种 `eggSize` 蛋重区间换算，单位**克**）；
 * 「尺寸」格不加百分比——没有蛋高区间，不编数字（用户 2026-12-10 定）。
 * 调用方不传或算不出就不渲染这一行，也不写 `—`。`声音` 格保持原样。
 */
export interface EggFactsProps {
  heightCm?: number;
  weightGrams?: number;
  /** 蛋重百分比（0~100）；有限数字才在「重量」数值下加一行，否则不显示。 */
  weightPercent?: number | null;
  voice?: string;
  voiceDb?: number;
  obtainedAt?: string;
  lastConfirmedAt?: number;
  blockTestId: string;
  obtainedTestId: string;
}

const voiceTextOf = (voice?: string, voiceDb?: number): string => {
  if (typeof voiceDb === 'number' && Number.isFinite(voiceDb)) {
    return `${voiceDb > 0 ? '+' : ''}${voiceDb}dB`;
  }
  const value = (voice ?? '').trim();
  if (!value || value === 'unknown') return '—';
  if (/^[+-]?\d+$/.test(value)) {
    const num = Number(value);
    return `${num > 0 ? '+' : ''}${num}dB`;
  }
  return value;
};

const obtainedOf = (obtainedAt?: string, lastConfirmedAt?: number): string =>
  formatEggObtainedAtFull(obtainedAt) ||
  (lastConfirmedAt ? formatEggObtainedAtFull(new Date(lastConfirmedAt).toISOString()) : '') ||
  '—';

/** 百分比文案：取整后加 `%`（如 `60%`）；不是有限数字就返回空串（不渲染这一行，也不写 `—`）。 */
const fmtPercent = (percent?: number | null): string => {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return '';
  return `${Math.round(percent)}%`;
};

/** 物种的蛋重区间（克）；缺失 / 任一值不是有限数 / 区间反了（max <= min）都当没有。 */
const eggSizeOf = (eggSize: SpeciesEntry['eggSize']): NonNullable<SpeciesEntry['eggSize']> | null => {
  if (!eggSize) return null;
  const { min, miniMax, hugeMin, max } = eggSize;
  if (![min, miniMax, hugeMin, max].every((value) => Number.isFinite(value))) return null;
  if (!(max > min)) return null;
  return eggSize;
};

/**
 * 蛋重百分比（0~100）：按物种 `eggSize` 的蛋重区间线性换算——
 * `(蛋重 - min) / (max - min) * 100`，区间外 clamp 到 0~100；判不了返回 null。
 *
 * **单位是克**：`eggSize` 与蛋仓 `weightGrams` 都是克，不要先 `/ 1000`（旧版拿去比成体
 * 体重 `bodySize`（kg）是错的，页面恒为 0%）。`eggSize` 缺失 / 区间反了 / 不是有限数 → null。
 */
export function eggWeightPercentOf(
  eggSize: SpeciesEntry['eggSize'],
  weightGrams: number | null | undefined,
): number | null {
  const size = eggSizeOf(eggSize);
  if (!size || typeof weightGrams !== 'number' || !Number.isFinite(weightGrams)) return null;
  const percent = ((weightGrams - size.min) / (size.max - size.min)) * 100;
  // 保留两位小数，避免展示取整前丢掉边界信息（与身高百分位一致）。
  return Math.round(Math.min(100, Math.max(0, percent)) * 100) / 100;
}

/**
 * 蛋重奖牌：与 `domain/types.ts` 的 `eggSize` 口径一致（`types.ts:39-40`）——
 * 蛋重 `>= hugeMin` → 「大块头」，`<= miniMax` → 「小不点」，其余空串。
 * `eggSize` 缺失 / 不是有限数 / 蛋重判不了 → 空串（不画奖牌，不猜）。
 */
export function eggBodyMedalOf(
  eggSize: SpeciesEntry['eggSize'],
  weightGrams: number | null | undefined,
): '' | '小不点' | '大块头' {
  const size = eggSizeOf(eggSize);
  if (!size || typeof weightGrams !== 'number' || !Number.isFinite(weightGrams)) return '';
  if (weightGrams >= size.hugeMin) return '大块头';
  if (weightGrams <= size.miniMax) return '小不点';
  return '';
}

export function EggFacts({
  heightCm,
  weightGrams,
  weightPercent,
  voice,
  voiceDb,
  obtainedAt,
  lastConfirmedAt,
  blockTestId,
  obtainedTestId,
}: EggFactsProps): ReactElement {
  const facts: Array<[string, string]> = [
    ['尺寸', formatHeight(heightCm)],
    ['重量', formatWeight(weightGrams)],
    ['声音', voiceTextOf(voice, voiceDb)],
  ];
  return (
    <div className="flex flex-col gap-1" data-testid={blockTestId}>
      <div className="grid grid-cols-3 gap-1">
        {facts.map(([label, value]) => {
          // 只有「重量」格可带百分比；尺寸格没有区间可比，声音格永远不加。
          const percent = label === '重量' ? fmtPercent(weightPercent) : '';
          return (
            <div
              key={label}
              className="flex min-w-0 flex-col items-center rounded-md border border-slate-200 bg-slate-50 px-1 py-0.5"
              data-fact={label}
            >
              <span className="text-[10px] leading-[12px] text-slate-500">{label}</span>
              <span className="w-full truncate text-center text-[10.5px] leading-[14px] text-slate-700">{value}</span>
              {percent ? (
                <span
                  className="text-[10px] leading-[11px] text-slate-500"
                  data-testid="egg-fact-weight-percent"
                >
                  {percent}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <div
        className="flex items-baseline justify-between gap-2 text-[11px] leading-[16px]"
        data-testid={obtainedTestId}
      >
        <span className="shrink-0 text-slate-400">获取时间</span>
        <span className="truncate tabular-nums text-slate-700">{obtainedOf(obtainedAt, lastConfirmedAt)}</span>
      </div>
    </div>
  );
}
