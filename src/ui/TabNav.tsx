import { useEffect, useState } from 'react';
import type { AppPage } from './navigation';
import { readAccountId, subscribeSession } from '../api/session';
import { useOrderBadge } from './market/orderBadge';

export type TabId = AppPage;

export interface TabNavProps {
  active: TabId;
  onChange: (tab: TabId) => void;
}

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'dashboard', label: '看板' },
  { id: 'home', label: '家园' },
  { id: 'collection', label: '收集' },
  { id: 'groups', label: '换蛋' },
  { id: 'profile', label: '我的' },
];

/**
 * 主导航（2026-11-21 五入口；2026-12-06 集市并进「换蛋」后恢复五个）。
 *
 * 「附近」不再是独立页签：它挂进「我的 · 游戏数据」（页面仍是 `nearby`，
 * 由 App 渲染成我的页里的「附近」子视图，见 Profile 的 dataView）。
 * 「小组」的管理入口搬进「我的 · 小组」后，这个页签只剩换蛋/集市，因此改名叫「换蛋」。
 * 「换蛋」上的红点数字 = **待发货 + 待确认收货**（服务端订单同一份快照，2026-12-08）。
 */
export function TabNav({ active, onChange }: TabNavProps) {
  const [accountId, setAccountId] = useState<string | null>(() => readAccountId());
  useEffect(() => subscribeSession(() => setAccountId(readAccountId())), []);
  const orderBadge = useOrderBadge(accountId);
  return (
    <nav className="flex border-b border-line-soft bg-surface px-2" data-tour="tab-nav">
      {TABS.map((tab) => {
        const badge = tab.id === 'groups' ? orderBadge.total : 0;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            aria-current={active === tab.id ? 'page' : undefined}
            aria-label={tab.label}
            // 新手引导要能单独框到某个页签（例如首启先指「我的」）
            data-tour={`tab-${tab.id}`}
            className={`relative min-h-[40px] flex-1 whitespace-nowrap border-b-2 px-2 text-sm ${
              active === tab.id
                ? 'border-accent font-semibold text-ink'
                : 'border-transparent font-medium text-ink-muted'
            }`}
          >
            {/* 标签与红点同一行：不换行、徽标不参与压缩，四个字以上也不会被挤到第二行。 */}
            <span className="flex items-center justify-center gap-0.5 whitespace-nowrap">
              {tab.label}
              {badge > 0 ? (
                <span
                  className="inline-flex min-w-[16px] shrink-0 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-[16px] text-white"
                  data-testid="tab-badge-groups"
                >
                  {badge > 99 ? '99+' : badge}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
