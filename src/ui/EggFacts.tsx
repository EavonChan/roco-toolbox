import type { ReactElement } from 'react';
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
 */
export interface EggFactsProps {
  heightCm?: number;
  weightGrams?: number;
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

export function EggFacts({
  heightCm,
  weightGrams,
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
        {facts.map(([label, value]) => (
          <div
            key={label}
            className="flex min-w-0 flex-col items-center rounded-md border border-slate-200 bg-slate-50 px-1 py-0.5"
            data-fact={label}
          >
            <span className="text-[9px] leading-[12px] text-slate-400">{label}</span>
            <span className="w-full truncate text-center text-[10.5px] leading-[14px] text-slate-700">{value}</span>
          </div>
        ))}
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
