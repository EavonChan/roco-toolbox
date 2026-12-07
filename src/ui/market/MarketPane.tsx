import { useEffect } from 'react';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { MarketPage } from './MarketPage';
import { ensureMarketReady, marketStore } from './marketStore';

/**
 * 集市内容（2026-12-06 入口改版后）。
 *
 * 嵌在「换蛋」页的「集市」tab 里：蛋来自换蛋页同一份 `egg-matching` state
 * （`eggs` 由 EggMatchingHub 传入），本地 store 只放价格 / 订单 / 积分。
 * 不再有独立大标题和二级 tab；我的货架 / 我的订单是内容区里的入口。
 */
export function MarketPane({
  eggs,
  me,
  busy,
  initialTab,
  onToggleListed,
}: {
  eggs: readonly WorkflowEgg[];
  me: string;
  busy: boolean;
  /** 从「我的」页的货架 / 订单入口进来时落地到对应视图（2026-12-07）。 */
  initialTab?: 'browse' | 'mine' | 'orders';
  onToggleListed: (eggId: string, listed: boolean) => Promise<void>;
}) {
  const data = marketStore.use();

  useEffect(() => {
    if (!me) return;
    const current = marketStore.get();
    const next = ensureMarketReady(current, me, Date.now());
    if (next !== current) marketStore.set(next);
  }, [data, me]);

  return (
    <MarketPage
      data={data}
      eggs={eggs}
      me={me}
      now={Date.now()}
      busy={busy}
      embedded
      initialTab={initialTab}
      onChange={(next) => marketStore.set(next)}
      onToggleListed={onToggleListed}
    />
  );
}
