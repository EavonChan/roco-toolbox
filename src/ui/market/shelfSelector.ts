import type { WorkflowEgg } from '../../shared/eggWorkflow';

/**
 * 「在售」的唯一口径（2026-12-07 真页面标注第 3/5 条）。
 *
 * 我的页货架卡与集市「我的货架」入口必须读同一份：蛋仓快照里的蛋 + 本机市场价格。
 * 只有「已挂出 + 已定价 + 未换出 + 不在家园」才算在售；没价或在家园的蛋只是货架里的
 * 「未上架」，不进入在售数。两个页面都调 `countOnShelf`，不再各写一套 filter。
 */
export function isEggOnShelf(egg: WorkflowEgg, pricedEggIds: ReadonlySet<string>): boolean {
  return (
    egg.listed === true &&
    egg.status !== 'transferred' &&
    (egg.location ?? 'bag') !== 'home' &&
    pricedEggIds.has(egg.id)
  );
}

/** 本账号在售数：我的页货架卡与集市入口共用。 */
export function countOnShelf(
  eggs: readonly WorkflowEgg[],
  pricedEggIds: ReadonlySet<string>,
  accountId: string,
): number {
  return eggs.filter((egg) => egg.accountId === accountId && isEggOnShelf(egg, pricedEggIds)).length;
}

/** 本机市场价里的蛋 id 集合（价格是「已上架」的必要条件）。 */
export function pricedEggIdsOf(prices: Readonly<Record<string, unknown>>): ReadonlySet<string> {
  return new Set(Object.keys(prices));
}
