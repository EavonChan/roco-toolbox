import type { ReactElement } from 'react';
import { allNatureNames, naturePlusStats, targetNaturePool } from '../../data/catalog';
import type { PetTag } from '../../domain/petFilters';

/**
 * 性格筛选面板（2026-12-09，从背包页 `MyPets` 抽出）。
 *
 * 背包页与集市页**共用这一份**：顶部「八大性格 / 全选 / 全部性格 / 清除」四个控件，
 * 收起时只列八大目标性格（带计数），展开时按属性（物攻/物防/魔攻/魔防/速度/生命）分组排列。
 */
export interface NatureFilterPanelProps {
  /** 性格标签（id 形如 `nature:平和`） */
  tags: readonly PetTag[];
  counts: Readonly<Record<string, number>>;
  selected: ReadonlySet<string>;
  onToggle: (tagId: string) => void;
  onToggleMany: (tags: readonly PetTag[]) => void;
  onClear: () => void;
  showAll: boolean;
  onShowAllChange: (showAll: boolean) => void;
  testId?: string;
}

const NATURE_STAT_ORDER = ['物攻', '物防', '魔攻', '魔防', '速度', '生命'];
const NATURE_CATALOG_ORDER = new Map(allNatureNames.map((name, index) => [name, index] as const));

export function groupNatureTags(tags: readonly PetTag[]): {
  target: PetTag[];
  stats: Array<{ stat: string; tags: PetTag[] }>;
  other: PetTag[];
} {
  const byName = new Map(tags.map((tag) => [tag.label, tag]));
  const target = targetNaturePool
    .map((entry) => byName.get(entry.name))
    .filter((tag): tag is PetTag => tag !== undefined);
  const orderedTags = [...tags].sort((a, b) => {
    const aOrder = NATURE_CATALOG_ORDER.get(a.label) ?? Number.MAX_SAFE_INTEGER;
    const bOrder = NATURE_CATALOG_ORDER.get(b.label) ?? Number.MAX_SAFE_INTEGER;
    return aOrder - bOrder || a.label.localeCompare(b.label);
  });
  const stats = NATURE_STAT_ORDER.map((stat) => ({
    stat,
    tags: orderedTags.filter((tag) => naturePlusStats.get(tag.label) === stat),
  })).filter((group) => group.tags.length > 0);
  const groupedNames = new Set(stats.flatMap((group) => group.tags.map((tag) => tag.label)));
  return { target, stats, other: orderedTags.filter((tag) => !groupedNames.has(tag.label)) };
}

export function NatureFilterPanel({
  tags,
  counts,
  selected,
  onToggle,
  onToggleMany,
  onClear,
  showAll,
  onShowAllChange,
  testId = 'nature-filter-groups',
}: NatureFilterPanelProps): ReactElement {
  const groups = groupNatureTags(tags);
  const renderOption = (tag: PetTag): ReactElement => {
    const on = selected.has(tag.id);
    const count = counts[tag.id] ?? 0;
    return (
      <button
        key={tag.id}
        type="button"
        aria-pressed={on}
        aria-label={`${tag.label}，${count}只`}
        title={`${count}只`}
        onClick={() => onToggle(tag.id)}
        data-testid={`filter-opt-nature-${tag.id}`}
        className={`flex min-h-[30px] w-full items-center justify-center rounded-md border px-1.5 py-1 text-xs transition ${
          on ? 'bg-emerald-500 font-semibold text-white shadow' : 'bg-slate-100 font-medium text-slate-500'
        }`}
      >
        {tag.label}
      </button>
    );
  };

  return (
    <div className="w-full max-w-full space-y-1.5" data-testid={testId}>
      {groups.target.length > 0 ? (
        <section data-testid="filter-nature-group-target">
          <div
            className="relative mb-1 flex w-full flex-nowrap items-center justify-center gap-1"
            data-testid="nature-group-controls"
          >
            <button
              type="button"
              aria-pressed={!showAll}
              onClick={() => onShowAllChange(false)}
              className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                !showAll
                  ? 'border-emerald-500 bg-emerald-500 font-semibold text-white'
                  : 'border-slate-200 bg-slate-50 font-medium text-slate-600'
              }`}
              data-testid="filter-nature-target-toggle"
            >
              八大性格
            </button>
            <button
              type="button"
              aria-pressed={groups.target.every((tag) => selected.has(tag.id))}
              onClick={() => onToggleMany(groups.target)}
              className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                groups.target.every((tag) => selected.has(tag.id))
                  ? 'border-emerald-500 bg-emerald-500 font-semibold text-white'
                  : 'border-slate-200 bg-slate-50 font-medium text-slate-600'
              }`}
              data-testid="filter-nature-select-all"
            >
              全选
            </button>
            <button
              type="button"
              aria-pressed={showAll}
              onClick={() => onShowAllChange(true)}
              className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                showAll
                  ? 'border-emerald-500 bg-emerald-500 font-semibold text-white'
                  : 'border-slate-200 bg-white font-medium text-emerald-700'
              }`}
              data-testid="nature-show-all-toggle"
            >
              全部性格
            </button>
            <button
              type="button"
              onClick={onClear}
              className="absolute right-0 rounded px-1 text-[11px] font-medium text-emerald-600"
              data-testid="filter-clear-nature"
            >
              清除
            </button>
          </div>
          {!showAll ? (
            <div className="grid grid-cols-4 justify-items-center gap-1">
              {groups.target.map((tag) => renderOption(tag))}
            </div>
          ) : null}
        </section>
      ) : null}
      {showAll ? (
        <>
          {groups.stats.map(({ stat, tags: statTags }) => {
            const allSelected = statTags.every((tag) => selected.has(tag.id));
            return (
              <section key={stat} className="max-w-full" data-testid={`filter-nature-group-${stat}`}>
                <div className="grid grid-cols-6 items-center gap-1">
                  <div className="flex items-center justify-center gap-0.5 whitespace-nowrap">
                    <button
                      type="button"
                      aria-pressed={allSelected}
                      onClick={() => onToggleMany(statTags)}
                      className={`rounded-md border px-1.5 py-1 text-xs transition ${
                        allSelected
                          ? 'border-emerald-500 bg-emerald-500 font-semibold text-white'
                          : 'border-slate-200 bg-slate-50 font-medium text-slate-600'
                      }`}
                      data-testid={`filter-nature-stat-${stat}`}
                    >
                      {stat}
                    </button>
                    <span className="text-xs">:</span>
                  </div>
                  {statTags.map((tag) => renderOption(tag))}
                </div>
              </section>
            );
          })}
          {groups.other.length > 0 ? (
            <section className="max-w-full" data-testid="filter-nature-group-other">
              <div className="flex flex-nowrap items-center justify-center gap-0.5 whitespace-nowrap">
                <button
                  type="button"
                  aria-pressed={groups.other.every((tag) => selected.has(tag.id))}
                  onClick={() => onToggleMany(groups.other)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-0.5 py-0.5 text-[10px] font-medium text-slate-600 transition"
                  data-testid="filter-nature-stat-other"
                >
                  其他
                </button>
                <span className="text-[10px]">:</span>
                {groups.other.map((tag) => renderOption(tag))}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
