import type { KeyboardEvent } from 'react';
import { Card } from '../../kit';
import type { SectionProps } from '../types';

/**
 * 蛋仓 / 小组（2026-11-29，「我的」页 Phase 1.5，原型 v2 修订版）。
 *
 * 一行两个小组件卡、**常驻不折叠、无数据也渲染**（原型恒显示）：
 * 左图标 + 标题 + 右上角「待处理」数量 + 一行副文案（去哪）。
 * 两张卡都整卡可点，行为沿用现有的 `onGoEggStock` / `onGoGroups`，不在这里做业务。
 *
 * 2026-11-29 用户标注：不再因为「没数据」藏卡——数量为 0 / 没取到都写 `0 待认领`；
 * 卡片内边距按原型 `.card`（12px），不是并排小卡的 8px。
 */

/**
 * 原型 `ICONS.egg`（第 276 行）：**椭圆**蛋形（不是水滴形）+ 一条折线裂纹。
 */
const EGG_PATH = 'M10.4 10.2 12 11.8l-1.4 1.6 1.6 1.4';

/** 原型 `.w-ic`：26px 圆角 8px 的浅绿图标位。 */
const ICON_BOX =
  'flex size-[26px] shrink-0 items-center justify-center rounded-tile bg-accent-soft text-accent-strong';

/** 原型 `.widget`：撑满行高，两张卡底部对齐（页面层已给 pair `items-stretch`）。 */
const CARD =
  'h-full min-h-[84px] cursor-pointer text-left transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/** 角标：原型 `.chip` / `.chip.accent`；0 或取不到都写 0，卡片不藏。 */
function Badge({ value, label, testId }: { value: number | null; label: string; testId: string }) {
  const count = value ?? 0;
  return (
    <span
      data-testid={testId}
      className={`inline-flex min-h-5 shrink-0 items-center rounded-chip px-1.5 text-caption font-semibold ${
        count > 0
          ? 'border border-accent-line bg-accent-soft text-accent-strong'
          : 'border border-line bg-surface text-ink-muted'
      }`}
    >
      {count} {label}
    </span>
  );
}

/** 整卡可点时补键盘：Enter / 空格等同点击。 */
const activateOnKey = (action: () => void) => (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  action();
};

function EggIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[15px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <ellipse cx="12" cy="13" rx="6.4" ry="7.6" />
      <path d={EGG_PATH} />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[15px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c.6-2.6 2.9-4 5.5-4s4.9 1.4 5.5 4" />
      <path d="M16 5.5a3 3 0 0 1 0 5.8" />
      <path d="M17.5 15c1.7.4 2.8 1.7 3.2 3.5" />
    </svg>
  );
}

export function EggGroupSection({ ctx }: SectionProps) {
  // 2026-11-29 Phase 1.5：待办口径支持两组同义字段（claims/eggClaims、confirm/groupClaims），
  // 取不到一律写 0 —— 卡片常驻，不因为「不知道」就藏起来。
  const eggClaims = ctx.todos.eggClaims ?? ctx.todos.claims ?? 0;
  const groupClaims = ctx.todos.groupClaims ?? ctx.todos.confirm ?? 0;
  return (
    <div data-section="egg-group" className="grid grid-cols-2 items-stretch gap-2.5">
      <Card
        testId="profile-egg-card"
        role="button"
        tabIndex={0}
        aria-label="我的蛋仓"
        onClick={ctx.onGoEggStock}
        onKeyDown={activateOnKey(ctx.onGoEggStock)}
        className={CARD}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-s1">
            <span className={ICON_BOX} aria-hidden>
              <EggIcon />
            </span>
            <span
              className="min-w-0 flex-1 truncate text-body font-semibold text-ink-strong"
              data-testid="profile-entry-egg-stock"
            >
              我的蛋仓
            </span>
            <Badge value={eggClaims} label="待认领" testId="profile-egg-badge" />
          </div>
          <p className="mt-0.5 text-meta text-ink-muted">换蛋 · 蛋仓</p>
        </div>
      </Card>

      <Card
        testId="profile-group-card"
        role="button"
        tabIndex={0}
        aria-label="我的小组"
        onClick={ctx.onGoGroups}
        onKeyDown={activateOnKey(ctx.onGoGroups)}
        className={CARD}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-s1">
            <span className={ICON_BOX} aria-hidden>
              <UsersIcon />
            </span>
            <span
              className="min-w-0 flex-1 truncate text-body font-semibold text-ink-strong"
              data-testid="profile-section-groups"
            >
              我的小组
            </span>
            <Badge value={groupClaims} label="待确认" testId="profile-group-badge" />
          </div>
          <p className="mt-0.5 text-meta text-ink-muted">换蛋与共享</p>
        </div>
      </Card>
    </div>
  );
}
