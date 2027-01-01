import { useState } from 'react';
import type { SeasonEncounter } from '../collector/captureProgress';
import { isDesktopShell } from '../collector/nativeCollector';
import {
  battleTargetHit,
  isBattleTargetEmpty,
  setBattleTarget,
  useBattleTarget,
  type BattleTarget,
} from '../collector/battleTargetStore';
import { KIND_LABELS } from '../pcap/rareRules';
import { InlineMultiSelect } from './primitives/InlineMultiSelect';
import { InlineSelect } from './primitives/InlineSelect';
import { NatureMultiSelect } from './primitives/NatureMultiSelect';
import { SegmentedControl } from './primitives/SegmentedControl';

type EncounterWithKinds = SeasonEncounter & { kinds?: readonly string[] };

const KIND_ORDER = ['colorful', 'shiny', 'exotic', 'pollution', 'big', 'small', 'high', 'low'] as const;

const KIND_BADGE_CLASS: Record<string, string> = {
  colorful: 'bg-fuchsia-100 text-fuchsia-700 ring-1 ring-fuchsia-200 dark:bg-fuchsia-950/50 dark:text-fuchsia-300',
  shiny: 'bg-amber-100 text-amber-800 ring-1 ring-amber-300 dark:bg-amber-950/50 dark:text-amber-300',
  exotic: 'bg-cyan-100 text-cyan-800 ring-1 ring-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300',
  pollution: 'bg-purple-100 text-purple-700 ring-1 ring-purple-200 dark:bg-purple-950/50 dark:text-purple-300',
  big: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  small: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  high: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  low: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
};

const formatPct = (value: number | null | undefined): string => {
  if (value == null || !Number.isFinite(value)) return '—';
  const truncated = Math.trunc(value * 10) / 10;
  return `${Number.isInteger(truncated) ? truncated : truncated.toFixed(1)}%`;
};

const formatVoiceDb = (value: number | null | undefined): string =>
  value == null || !Number.isFinite(value) ? '' : `${value > 0 ? '+' : ''}${Math.round(value)}dB`;

/** 提取奇遇战精灵的稀有/体型/声音徽章，兼容未来 encounter.kinds 与现有 bodyKinds。 */
function encounterBadgesOf(encounter: SeasonEncounter): string[] {
  const raw = (encounter as EncounterWithKinds).kinds ?? encounter.bodyKinds ?? [];
  const seen = new Set<string>(raw);
  if (encounter.voiceDb != null && Number.isFinite(encounter.voiceDb)) {
    if (encounter.voiceDb >= 96) seen.add('high');
    else if (encounter.voiceDb <= -96) seen.add('low');
  }
  return [...seen].sort((a, b) => {
    const ia = KIND_ORDER.indexOf(a as (typeof KIND_ORDER)[number]);
    const ib = KIND_ORDER.indexOf(b as (typeof KIND_ORDER)[number]);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

function summarizeBattleTarget(target: BattleTarget): string {
  const parts: string[] = [];
  if (target.natures.length > 0) parts.push(target.natures.slice(0, 2).join('/'));
  if (target.gender) parts.push(target.gender);
  if (target.voices.length > 0) parts.push(target.voices.slice(0, 2).join('/'));
  if (target.bodies.length > 0) {
    parts.push(target.bodies.map((b) => (b === 'big' ? '大块头' : '小不点')).join('/'));
  }
  return parts.length > 0 ? parts.join(' · ') : '未设目标';
}

export interface NearbyBattleCardProps {
  encounter: SeasonEncounter | null;
  /** 受控展开目标编辑器（如强提醒「战斗目标 · 设置」跳过来时自动展开） */
  editorOpen?: boolean;
  onEditorOpenChange?: (open: boolean) => void;
  defaultEditorOpen?: boolean;
}

/**
 * 战斗奇遇卡：
 * - 无奇遇战数据时收成极简一行状态条，不占首屏高度；
 * - 有奇遇战数据时双行清晰聚焦：第一行精灵名 + 性别 + 等级，第二行稀有/体型/声音徽章 + 性格 + 高/重%；
 * - 目标条件编辑器默认折叠，点「目标设置」展开细调。
 */
export function NearbyBattleCard({
  encounter,
  editorOpen,
  onEditorOpenChange,
  defaultEditorOpen = false,
}: NearbyBattleCardProps) {
  const [innerOpen, setInnerOpen] = useState(defaultEditorOpen);
  const isEditorOpen = editorOpen ?? innerOpen;
  const setEditorOpen = (next: boolean) => {
    if (onEditorOpenChange) onEditorOpenChange(next);
    else setInnerOpen(next);
  };

  const target = useBattleTarget();
  const targetSet = !isBattleTargetEmpty(target);
  const hit = encounter != null && battleTargetHit(target, encounter);
  const desktop = isDesktopShell();

  const badges = encounter ? encounterBadgesOf(encounter) : [];
  const hasBodyBadge = badges.includes('big') || badges.includes('small');
  const hotVoice = encounter?.voiceDb != null && Math.abs(encounter.voiceDb) >= 96;
  const hasMutationBadge = badges.some((k) => k === 'colorful' || k === 'shiny' || k === 'exotic' || k === 'pollution');
  const targetSummary = summarizeBattleTarget(target);

  const detailTone = hit
    ? 'border-l-rose-500 bg-rose-50/70 ring-rose-200 dark:bg-rose-950/30 dark:ring-rose-800/60'
    : hasMutationBadge || badges.length > 0
      ? 'border-l-amber-500 bg-amber-50/80 ring-amber-200 dark:bg-amber-950/30 dark:ring-amber-800/60'
      : 'border-l-emerald-500 bg-emerald-50/50 ring-emerald-200 dark:bg-emerald-950/20 dark:ring-emerald-800/50';

  return (
    <section
      className="rounded-2xl bg-white px-3 py-2 shadow-sm dark:bg-slate-900"
      data-testid="nearby-battle-card"
      data-has-encounter={encounter ? 'true' : 'false'}
    >
      {encounter ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-200">战斗 · 赛季奇遇</h2>
              {hit ? (
                <span
                  className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                  data-testid="battle-target-hit"
                >
                  命中目标
                </span>
              ) : targetSet ? (
                <span
                  className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500"
                  data-testid="battle-target-miss"
                >
                  未命中
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setEditorOpen(!isEditorOpen)}
              aria-expanded={isEditorOpen}
              data-testid="battle-target-toggle"
              className="min-h-7 shrink-0 rounded-lg px-2 text-xs font-medium text-emerald-700 transition-colors active:bg-slate-100 dark:text-emerald-300"
            >
              {isEditorOpen ? '收起目标' : '目标设置 ›'}
            </button>
          </div>

          <div
            className={`mt-1.5 rounded-xl border-l-4 p-2.5 ring-1 ${detailTone}`}
            data-testid="battle-encounter-detail"
          >
            {/* 第一行：精灵名 + 性别 + 等级（核对身份） */}
            <div className="flex items-center justify-between gap-2" data-testid="battle-encounter-identity">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {encounter.rewardName || encounter.guardName}
                </span>
                {encounter.gender ? (
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                      encounter.gender === '公'
                        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'bg-pink-100 text-pink-700 dark:bg-pink-950/60 dark:text-pink-300'
                    }`}
                  >
                    {encounter.gender}
                  </span>
                ) : null}
                <span className="shrink-0 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {`Lv${encounter.level}`}
                </span>
              </div>
              <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                {encounter.rewardName ? `守卫 ${encounter.guardName}` : '捕获后确认精灵'}
              </span>
            </div>

            {/* 第二行：稀有/异色/污染/炫彩/体型/声音徽章 + 性格 + 高/重% */}
            <div
              className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs"
              data-testid="battle-encounter-highlights"
            >
              {badges.map((kind) => (
                <span
                  key={kind}
                  data-testid={`battle-encounter-badge-${kind}`}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    KIND_BADGE_CLASS[kind] ?? 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {KIND_LABELS[kind as keyof typeof KIND_LABELS] || kind}
                </span>
              ))}
              <span className="font-medium text-slate-800 dark:text-slate-100">
                {encounter.natureConfirmed ? encounter.nature || '性格未知' : '性格未生成'}
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span
                className={`tabular-nums ${
                  hasBodyBadge ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {`高${formatPct(encounter.heightPct)}`}
              </span>
              <span
                className={`tabular-nums ${
                  hasBodyBadge ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {`重${formatPct(encounter.weightPct)}`}
              </span>
              {encounter.voiceDb != null ? (
                <>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span
                    className={`tabular-nums ${
                      hotVoice ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {formatVoiceDb(encounter.voiceDb)}
                  </span>
                </>
              ) : null}
            </div>

            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {`身高 ${(encounter.height / 100).toFixed(2)}m · 体重 ${(encounter.weight / 1000).toFixed(2)}kg`}
            </p>
          </div>
        </>
      ) : (
        /* 无奇遇战数据：极简一行状态条 */
        <div className="flex items-center justify-between gap-2" data-testid="battle-encounter-idle">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600"
            />
            <h2 className="shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-200">战斗 · 赛季奇遇</h2>
            <p className="min-w-0 truncate text-[11px] text-slate-400">
              {`等待奇遇战 · ${targetSummary}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditorOpen(!isEditorOpen)}
            aria-expanded={isEditorOpen}
            data-testid="battle-target-toggle"
            className="min-h-7 shrink-0 rounded-lg px-2 text-xs font-medium text-emerald-700 transition-colors active:bg-slate-100 dark:text-emerald-300"
          >
            {isEditorOpen ? '收起' : '目标设置 ›'}
          </button>
        </div>
      )}

      {isEditorOpen ? (
        <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2 dark:border-slate-800" data-testid="battle-target-editor">
          <p className="text-[11px] text-slate-400">
            {desktop ? '强提醒目标：出现命中个体时，悬浮窗战斗卡高亮提醒。' : '强提醒目标：出现命中个体时，悬浮球变色提醒。'}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <NatureMultiSelect
              label="目标性格"
              values={target.natures}
              onValuesChange={(natures) => setBattleTarget({ natures })}
              allLabel="性格不限"
              testId="battle-target-nature"
              menuTestId="battle-target-nature-menu"
              optionTestId={(value) => `battle-target-nature-${value || 'any'}`}
            />
            <InlineSelect
              label="目标性别"
              value={target.gender}
              options={[
                { value: '', label: '性别不限' },
                { value: '公', label: '公' },
                { value: '母', label: '母' },
              ]}
              onValueChange={(gender) => setBattleTarget({ gender: gender as '公' | '母' })}
              testId="battle-target-gender"
              optionTestId={(value) => `battle-target-gender-${value || 'any'}`}
            />
            <InlineMultiSelect
              label="目标声音"
              values={target.voices}
              options={[
                { value: '+100', label: '+100' },
                { value: '-100', label: '-100' },
                { value: '婉转声', label: '婉转声' },
                { value: '粗嗓门', label: '粗嗓门' },
              ]}
              onValuesChange={(voices) => setBattleTarget({ voices: voices as BattleTarget['voices'] })}
              allLabel="声音不限"
              unit="项"
              testId="battle-target-voice"
              menuTestId="battle-target-voice-menu"
              optionTestId={(value) => `battle-target-voice-${value || 'any'}`}
            />
            <InlineMultiSelect
              label="目标体型"
              values={target.bodies}
              options={[
                { value: 'big', label: '大块头' },
                { value: 'small', label: '小不点' },
              ]}
              onValuesChange={(bodies) => setBattleTarget({ bodies: bodies as BattleTarget['bodies'] })}
              allLabel="体型不限"
              unit="项"
              testId="battle-target-body"
              menuTestId="battle-target-body-menu"
              optionTestId={(value) => `battle-target-body-${value || 'any'}`}
            />
          </div>
          <SegmentedControl
            label="目标匹配方式"
            value={target.mode}
            options={[
              { value: 'any', label: '满足其一' },
              { value: 'all', label: '全部满足' },
            ]}
            onValueChange={(mode) => setBattleTarget({ mode: mode as 'any' | 'all' })}
            optionTestId={(value) => `battle-target-mode-${value}`}
          />
        </div>
      ) : null}
    </section>
  );
}
