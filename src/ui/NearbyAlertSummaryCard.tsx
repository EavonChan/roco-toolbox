import type { ReactNode } from 'react';
import { isBattleTargetEmpty, useBattleTarget } from '../collector/battleTargetStore';
import { useRareAlert } from '../collector/rareAlertStore';
import { species } from '../data/catalog';
import { useNearbyFilter } from '../nearby/nearbyFilterStore';
import { useNearbyTargets } from '../nearby/nearbyTargetStore';

const BODY_LABEL: Record<'big' | 'small', string> = { big: '大块头', small: '小不点' };
const SPECIES_NAME = new Map(species.map((entry) => [entry.gameId, entry.name]));

export interface NearbyAlertSummaryCardProps {
  /** 本机目标数量；不传则取 store 里的目标数 */
  targetsCount?: number;
  /** 点击右上角「调整 ›」的回调 */
  onAdjust: () => void;
  /** 标题行最右侧额外操作（例如首页的「收起」按钮） */
  headerExtra?: ReactNode;
  testId?: string;
  adjustTestId?: string;
  itemTestIds?: {
    range?: string;
    species?: string;
    condition?: string;
    mode?: string;
  };
}

/**
 * 精灵出现提醒摘要卡（首页与附近页共用）：
 * - 对齐首页「数据采集」卡的轻量结构：顶行左标题 + 右侧「调整 ›」（+ 可选收起）；
 * - 内容区以紧凑圆角胶囊流平铺展示范围、目标精灵、品相条件与满足方式。
 */
export function NearbyAlertSummaryCard({
  targetsCount,
  onAdjust,
  headerExtra,
  testId = 'nearby-alert-summary-card',
  adjustTestId = 'nearby-alert-adjust',
  itemTestIds,
}: NearbyAlertSummaryCardProps) {
  const range = useNearbyFilter();
  const target = useBattleTarget();
  const targetIds = useNearbyTargets();
  const rareAlert = useRareAlert();

  const effectiveTargets = targetsCount ?? targetIds.length;
  const targetNames = targetIds.map((gameId) => SPECIES_NAME.get(gameId) ?? `#${gameId}`);

  const rangeText =
    range === 'target'
      ? effectiveTargets <= 0
        ? '仅看指定精灵'
        : effectiveTargets <= 2 && targetNames.length === effectiveTargets
          ? `仅看指定精灵（${targetNames.join('、')}）`
          : `仅看指定精灵（${effectiveTargets} 只）`
      : range === 'rare'
        ? '仅看稀有'
        : '全部精灵（稀有优先）';

  const speciesText =
    targetNames.length > 0
      ? targetNames.length <= 3
        ? targetNames.join('、')
        : `${targetNames.slice(0, 3).join('、')} 等 ${targetNames.length} 只`
      : effectiveTargets > 0
        ? `${effectiveTargets} 只`
        : '未指定';

  const targetValues = [
    ...target.natures,
    ...target.bodies.map((body) => BODY_LABEL[body]),
    ...target.voices,
    target.gender,
  ].filter((value) => value !== '');
  const conditionText = targetValues.length > 0 ? targetValues.join(' · ') : '未设置';

  const hasSpecies = targetNames.length > 0 || effectiveTargets > 0;
  const hasCondition = !isBattleTargetEmpty(target);
  const anyActive = rareAlert || range !== 'all' || hasSpecies || hasCondition;

  const chipClass = (active: boolean) =>
    `inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-1 text-caption ${
      active ? 'bg-accent-soft text-accent-strong' : 'bg-surface-raised/85 text-ink-soft'
    }`;

  return (
    <section
      data-kit="card"
      data-testid={testId}
      className="rounded-card border border-line-soft/80 bg-surface p-s3 shadow-card"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${anyActive ? 'bg-accent' : 'bg-line-strong'}`}
          />
          <h3 className="truncate text-body font-semibold text-ink-strong">精灵出现提醒</h3>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-testid={adjustTestId}
            onClick={onAdjust}
            className="inline-flex min-h-6 items-center rounded-sm text-caption font-medium text-accent-strong transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            调整 ›
          </button>
          {headerExtra}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span data-testid={itemTestIds?.range} className={chipClass(range !== 'all')}>
          <span className={range !== 'all' ? 'shrink-0 opacity-75' : 'shrink-0 text-ink-muted'}>
            显示范围
          </span>
          <span className="truncate font-medium">{rangeText}</span>
        </span>

        <span data-testid={itemTestIds?.species} className={chipClass(hasSpecies)}>
          <span className={hasSpecies ? 'shrink-0 opacity-75' : 'shrink-0 text-ink-muted'}>
            目标精灵
          </span>
          <span className="truncate font-medium">{speciesText}</span>
        </span>

        <span data-testid={itemTestIds?.condition} className={chipClass(hasCondition)}>
          <span className={hasCondition ? 'shrink-0 opacity-75' : 'shrink-0 text-ink-muted'}>
            品相条件
          </span>
          <span className="truncate font-medium">{conditionText}</span>
        </span>

        <span data-testid={itemTestIds?.mode} className={chipClass(false)}>
          <span className="shrink-0 text-ink-muted">满足方式</span>
          <span className="truncate font-medium">
            {target.mode === 'all' ? '全部满足' : '满足任一'}
          </span>
        </span>
      </div>
    </section>
  );
}
