import type { KeyboardEvent } from 'react';
import { Card } from '../../kit';
import type { SectionProps } from '../types';

/**
 * 蛋仓 / 小组（2026-11-29，「我的」页 Phase 1 首屏第二块）。
 *
 * 一行两个小组件卡、常驻不折叠：
 * 左图标 + 标题 + 右上角「待处理」数量 + 一行副文案（去哪）。
 * 两张卡都整卡可点，行为沿用现有的 `onGoEggStock` / `onGoGroups`，不在这里做业务。
 */

const EGG_PATH = 'M12 3.5c3.6 3 6 6.4 6 9.5a6 6 0 0 1-12 0c0-3.1 2.4-6.5 6-9.5Z';
const EGG_CRACK = 'M10.2 8.4 11.8 10l-1.4 1.6 1.6 1.4';

const ICON_BOX =
  'flex size-7 shrink-0 items-center justify-center rounded-tile bg-accent-soft text-accent-strong';

const CARD =
  'min-h-[84px] cursor-pointer text-left transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/** 角标：>0 写数量，0 写「暂无待处理」，不知道（null）不写——不把「不知道」画成 0。 */
function badgeText(value: number | null, label: string): { text: string; pending: boolean } | null {
  if (value == null) return null;
  return value > 0 ? { text: `${value} ${label}`, pending: true } : { text: '暂无待处理', pending: false };
}

function Badge({ text, pending }: { text: string; pending: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-chip px-s1 py-0.5 text-caption font-semibold ${
        pending
          ? 'bg-accent-soft text-accent-strong'
          : 'border border-line bg-surface text-ink-muted'
      }`}
    >
      {text}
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
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={EGG_PATH} />
      <path d={EGG_CRACK} />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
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
  const eggBadge = badgeText(ctx.todos.claims, '待认领');
  const groupBadge = badgeText(ctx.todos.confirm, '待确认');

  return (
    <div data-section="egg-group" className="grid grid-cols-2 gap-s2">
      <Card
        testId="profile-egg-card"
        dense
        role="button"
        tabIndex={0}
        aria-label="我的蛋仓"
        onClick={ctx.onGoEggStock}
        onKeyDown={activateOnKey(ctx.onGoEggStock)}
        className={CARD}
      >
        <div className="flex min-h-[68px] flex-col">
          <div className="flex items-start gap-s1">
            <span className={ICON_BOX} aria-hidden>
              <EggIcon />
            </span>
            <span
              className="min-w-0 flex-1 pt-0.5 text-body font-semibold leading-tight text-ink-strong"
              data-testid="profile-entry-egg-stock"
            >
              我的蛋仓
            </span>
            {eggBadge ? <Badge text={eggBadge.text} pending={eggBadge.pending} /> : null}
          </div>
          <p className="mt-s1 text-caption text-ink-muted">换蛋 · 蛋仓</p>
        </div>
      </Card>

      <Card
        testId="profile-group-card"
        dense
        role="button"
        tabIndex={0}
        aria-label="我的小组"
        onClick={ctx.onGoGroups}
        onKeyDown={activateOnKey(ctx.onGoGroups)}
        className={CARD}
      >
        <div className="flex min-h-[68px] flex-col">
          <div className="flex items-start gap-s1">
            <span className={ICON_BOX} aria-hidden>
              <UsersIcon />
            </span>
            <span
              className="min-w-0 flex-1 pt-0.5 text-body font-semibold leading-tight text-ink-strong"
              data-testid="profile-section-groups"
            >
              我的小组
            </span>
            {groupBadge ? <Badge text={groupBadge.text} pending={groupBadge.pending} /> : null}
          </div>
          <p className="mt-s1 text-caption text-ink-muted">换蛋与共享</p>
        </div>
      </Card>
    </div>
  );
}
