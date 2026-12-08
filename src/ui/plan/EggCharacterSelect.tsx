import { useState } from 'react';
import type { EggCharacter } from './eggCharacter';

/**
 * 蛋仓的游戏角色选择（2026-11-23 首版，2026-11-24 单选口径，
 * 2026-12-08 用户拍板改多选：默认全选、可同时勾多个、至少留一个）。
 *
 * 每个选项带勾选态（`aria-pressed`）；浮层顶部有「全选」；按钮文字单选显示
 * `主号（53）`、多选显示 `全部 N / 已选 M`。竖屏挂在「我的蛋仓」标题后面
 * （Home 的标题行插槽），横屏挂在右侧筛选栏里；两个位置共用同一个受控组件，
 * 样式只差紧凑度。`testId` 落在按钮上，选项是 `${testId}-option-${key}`。
 *
 * 兼容：`value` / `onChange` 是旧的单选接口（只剩旧蛋仓面板用），新调用方传
 * `selectedKeys` / `onToggle` / `onSelectAll`。两个都不传时选项展示为未勾选。
 */
export function EggCharacterSelect({
  value,
  selectedKeys,
  characters,
  onChange,
  onToggle,
  onSelectAll,
  testId = 'egg-stock-character',
  compact = false,
}: {
  value?: string;
  selectedKeys?: readonly string[];
  characters: readonly EggCharacter[];
  onChange?: (key: string) => void;
  onToggle?: (key: string) => void;
  onSelectAll?: () => void;
  testId?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const keys = selectedKeys ?? (value ? [value] : []);
  const selected = (key: string) => keys.includes(key);
  const single = keys.length === 1;
  const label = single
    ? (() => { const one = characters.find((item) => item.key === keys[0]); return one ? `${one.name}（${one.count}）` : ''; })()
    : `全部 ${characters.length} / 已选 ${keys.length}`;
  const optionsId = `${testId}-options`;

  return (
    // 浮层用 absolute（不用 fixed）：这一层就是定位锚，父容器缩放/滚动都跟着走（2026-12-08 标注）
    <div className={`relative min-w-0 ${compact ? 'w-full' : ''}`}>
      <button
        type="button"
        aria-label="按游戏角色筛选"
        aria-expanded={open}
        aria-controls={open ? optionsId : undefined}
        data-testid={testId}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        className={`flex min-w-0 max-w-[9rem] items-center gap-1 rounded-lg border text-xs shadow-sm ${
          compact ? 'min-h-[30px] w-full px-1' : 'min-h-[28px] px-1.5'
        } ${open ? 'border-emerald-300 bg-emerald-50/50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'}`}
      >
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <span aria-hidden className="shrink-0 text-[10px] text-slate-400">
          {open ? '⌃' : '⌄'}
        </span>
      </button>
      {open ? (
        <div
          className="absolute right-0 top-full z-30 mt-1 w-32 max-w-[80vw] rounded-xl border border-slate-100 bg-white p-1 shadow-lg"
          data-testid={optionsId}
          id={optionsId}
        >
          <div className="flex flex-col gap-1" role="group" aria-label="角色选择">
            {onSelectAll ? (
              <button
                type="button"
                aria-pressed={keys.length === characters.length && characters.length > 0}
                data-testid={`${testId}-select-all`}
                onClick={onSelectAll}
                className={`min-h-[30px] w-full min-w-0 max-w-full truncate rounded-lg border px-2 text-left text-xs ${
                  keys.length === characters.length && characters.length > 0
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500'
                }`}
              >
                全选（{characters.length}）
              </button>
            ) : null}
            {characters.map((character) => {
              const active = selected(character.key);
              return (
                <button
                  key={character.key}
                  type="button"
                  aria-pressed={active}
                  data-testid={`${testId}-option-${character.key}`}
                  onClick={() => {
                    if (onToggle) onToggle(character.key);
                    else {
                      onChange?.(character.key);
                      setOpen(false); // 旧单选接口：选完收起
                    }
                  }}
                  className={`min-h-[30px] w-full min-w-0 max-w-full truncate rounded-lg border px-2 text-left text-xs ${
                    active
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-500'
                  }`}
                >
                  {character.name}（{character.count}）
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
