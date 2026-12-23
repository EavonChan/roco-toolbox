import { describe, expect, test } from 'vitest';
import { gapMarketIntentOf } from './gapMarketIntent';
import { takeMarketIntent, setMarketIntent } from './marketIntent';

/** M3（T-20261223-03）：缺口卡片 → 集市筛选意图纯函数。 */

describe('gapMarketIntentOf', () => {
  test('有物种 gameId：只按数值字符串物种筛选 + 可买 + 先清空旧筛选（清除恢复全部）', () => {
    const intent = gapMarketIntentOf({ gameId: 3103, name: '布是石', natures: ['固执'] });
    expect(intent).toEqual({ species: ['3103'], activeOnly: true, replace: true });
    setMarketIntent(intent);
    expect(takeMarketIntent()).toEqual(intent);
    expect(takeMarketIntent()).toBeNull();
  });

  test('没有具体物种（种公缺口格）：退回蛋名 query + 性格，不伪造物种 id', () => {
    const intent = gapMarketIntentOf({ gameId: null, name: '动物组 · 固执', natures: ['固执'] });
    expect(intent).toEqual({
      query: '动物组 · 固执',
      natures: ['固执'],
      activeOnly: true,
      replace: true,
    });
    expect(intent.species).toBeUndefined();
  });

  test('不自动下单、不带价格/预算/自动购买字段', () => {
    const intent = gapMarketIntentOf({ gameId: 3103, name: '布是石' });
    expect(Object.keys(intent).sort()).toEqual(['activeOnly', 'replace', 'species']);
  });
});
