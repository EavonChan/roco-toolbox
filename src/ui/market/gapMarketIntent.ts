import type { MarketIntent } from './marketIntent';

/**
 * 2026-12-23 M3：缺口/配窝卡片「去集市看这只」→ 集市筛选意图。
 * - 有物种 gameId：按数值字符串物种筛选（同名不同 id 不混）；清掉其它旧筛选，只留可买 active；
 * - 没有具体物种（如种公缺口格）：退回蛋组/蛋名 query + 性格。
 * 只读导航意图，不自动下单、不写任何需求。
 */
export interface GapMarketTarget {
  gameId: number | null;
  name: string;
  natures?: readonly string[];
  bodyMedal?: string | null;
  voiceTarget?: string | null;
}

export function gapMarketIntentOf(target: GapMarketTarget): MarketIntent {
  if (typeof target.gameId === 'number' && Number.isSafeInteger(target.gameId) && target.gameId > 0) {
    return { species: [String(target.gameId)], activeOnly: true, replace: true };
  }
  const natures = Array.isArray(target.natures) ? target.natures.filter((n) => typeof n === 'string' && n) : [];
  return {
    query: target.name,
    ...(natures.length ? { natures: [...natures] } : {}),
    activeOnly: true,
    replace: true,
  };
}
