import type { ReactElement } from 'react';

/**
 * 蛋组筛选的方式开关 + 清除（2026-12-09，从背包页 `MyPets` 抽出）。
 *
 * 背包页和集市页**共用这一份**：两个页面都放在 FilterAccordion 蛋组维度的 `actionsRow` 里，
 * 外观、testid、禁用规则完全一致，不再各写一套。
 */
export type EggGroupMatchMode = 'multi' | 'dual';

export interface EggGroupModeActionsProps {
  mode: EggGroupMatchMode;
  onModeChange: (mode: EggGroupMatchMode) => void;
  onClear: () => void;
  /** 已选蛋组数：切换到「双组」时的限制条件 */
  selectedCount: number;
  className?: string;
}

export function EggGroupModeActions({
  mode,
  onModeChange,
  onClear,
  selectedCount,
  className = '',
}: EggGroupModeActionsProps): ReactElement {
  return (
    <div
      className={`flex w-full items-center justify-center gap-1.5 ${className}`}
      role="group"
      aria-label="蛋组筛选方式"
      data-testid="egg-group-match-mode"
    >
      {([
        ['multi', '多选'],
        ['dual', '双组'],
      ] as const).map(([value, label]) => {
        const disabled = value === 'dual' && mode !== 'dual' && selectedCount > 2;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            disabled={disabled}
            title={disabled ? '请先在多选模式下将已选蛋组减至两个以内' : undefined}
            onClick={() => onModeChange(value)}
            className={`min-h-[26px] min-w-[3.25rem] shrink-0 rounded-md border px-2 py-0.5 text-[10px] transition disabled:cursor-not-allowed disabled:opacity-40 ${
              mode === value
                ? 'border-emerald-500 bg-emerald-500 font-semibold text-white'
                : 'border-slate-200 bg-slate-50 font-medium text-slate-500'
            }`}
            data-testid={`egg-group-mode-${value}`}
          >
            {label}
          </button>
        );
      })}
      <button
        type="button"
        onClick={onClear}
        className="min-h-[26px] min-w-[2.75rem] shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-emerald-600 transition"
        data-testid="egg-group-clear"
      >
        清除
      </button>
    </div>
  );
}
