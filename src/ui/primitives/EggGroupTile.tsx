import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChoiceOption } from './InlineSelect';

export interface EggGroupTileProps {
  label: string;
  /** 空数组 = 全选 */
  values: readonly string[];
  options: readonly ChoiceOption[];
  onValuesChange: (values: string[]) => void;
  allLabel?: string;
  testId?: string;
  menuTestId?: string;
  optionTestId?: (value: string) => string;
  className?: string;
}

/**
 * 蛋组筛选瓦片（2026-12-14）：复用精灵背包「瓦片 + 浮窗」外观。
 * - 触发：bg-slate-50 瓦片，展开时 emerald-50 + 绿边
 * - 浮窗：createPortal 挂 body + fixed 定位，宽度对齐筛选栏、不被父容器 overflow 裁切
 * - 选项：三列网格按钮，选中绿底白字、未选黑字
 */
export function EggGroupTile({
  label,
  values,
  options,
  onValuesChange,
  allLabel = '全部蛋组',
  testId,
  menuTestId,
  optionTestId,
  className = '',
}: EggGroupTileProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const selected = new Set(values);
  const chosen = options.filter((o) => selected.has(o.value));
  const summary =
    chosen.length === 0
      ? allLabel
      : chosen.length <= 2
        ? chosen.map((o) => o.label).join('、')
        : `${chosen.length} 个蛋组`;

  /* 位置：打开时算一次（对齐筛选栏宽度） */
  useEffect(() => {
    if (!open) { setPos(null); return; }
    const el = rootRef.current;
    if (!el) return;
    const rail = el.closest('.collection-rail, .inventory-filter-only');
    const tr = el.getBoundingClientRect();
    if (rail) {
      const rr = rail.getBoundingClientRect();
      setPos({ top: tr.bottom + 4, left: rr.left, width: rr.width });
    } else {
      setPos({ top: tr.bottom + 4, left: tr.left, width: Math.max(200, tr.width * 3) });
    }
  }, [open]);

  /* 点外部关闭：延迟一帧注册，避免与触发按钮的 click 同一次事件互相抵消 */
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t)) return;
      if (panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const id = window.setTimeout(() => document.addEventListener('pointerdown', onDown), 0);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const toggle = (value: string) => {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onValuesChange(options.filter((o) => next.has(o.value)).map((o) => o.value));
  };

  const panel = open && pos ? (
    <div
      ref={panelRef}
      role="group"
      aria-label={label}
      data-testid={menuTestId}
      className="fixed z-[80] max-h-[calc(100dvh-9rem)] overflow-y-auto rounded-2xl border border-slate-100 bg-white p-2 shadow-xl"
      style={{ top: pos.top, left: pos.left, width: pos.width }}
    >
      <div className="relative flex items-center justify-between px-0.5 pb-2">
        <span className="text-meta font-medium text-slate-900">{label}</span>
        <button
          type="button"
          onClick={() => onValuesChange([])}
          className="text-meta font-medium text-emerald-600"
        >
          清除
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          aria-pressed={chosen.length === 0}
          onClick={() => onValuesChange([])}
          data-testid={optionTestId?.('')}
          className={`min-w-0 truncate rounded-md border px-1 py-1 text-meta transition active:scale-95 ${
            chosen.length === 0
              ? 'border-emerald-500 bg-emerald-500 font-semibold text-white shadow'
              : 'border-transparent bg-slate-100 font-medium text-slate-900'
          }`}
        >
          {allLabel}
        </button>
        {options.map((option) => {
          const on = selected.has(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              disabled={option.disabled}
              onClick={() => toggle(option.value)}
              data-testid={optionTestId?.(option.value)}
              className={`min-w-0 truncate rounded-md border px-1 py-1 text-meta transition active:scale-95 disabled:cursor-not-allowed ${
                on
                  ? 'border-emerald-500 bg-emerald-500 font-semibold text-white shadow'
                  : 'border-transparent bg-slate-100 font-medium text-slate-900 disabled:text-ink-faint'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={`relative min-w-0 max-w-full ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${label}：${summary}`}
        onClick={() => setOpen((v) => !v)}
        data-testid={testId}
        className={`relative flex min-h-[28px] w-full max-w-full items-center justify-between gap-1 rounded-lg border px-2 py-1 text-left transition ${
          open ? 'border-emerald-100 bg-emerald-50' : 'border-transparent bg-slate-50 active:scale-[.97]'
        }`}
      >
        <span
          className={`truncate text-[10px] ${open ? 'font-semibold text-emerald-600' : 'font-medium text-slate-900'}`}
        >
          {summary}
        </span>
        <span
          aria-hidden="true"
          className={`text-meta text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}
        >
          ▼
        </span>
      </button>
      {panel ? createPortal(panel, document.body) : null}
    </div>
  );
}
