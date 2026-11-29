import { describe, expect, test } from 'vitest';
import { classifyBodySize } from './bodySizeClass';

/**
 * AC-55（2026-11-29 用户实机反馈；A=审核方写）
 *
 * 用户原话：「悬浮窗对于精灵的大块头小不点判定不太准，刚刚抓了只 25.33kg 的小翼龙，不是小不点」
 *
 * 反推出来的游戏规则（用用户提供的 candymo 数据验证，petId 3209 小翼龙）：
 * - 精灵体重区间 25.100 – 36.500 kg，小不点 ≤ 25.328，大块头 ≥ 36.272
 * - 蛋体重区间 8.785 – 14.600 kg，小不点 ≤ 8.901，大块头 ≥ 14.484
 *   → 两侧各取 **区间长度的 2%**：25.100 + 0.02×11.4 = 25.328；36.500 − 0.228 = 36.272
 * - 身高同理：heightSize {min,max} 两端各 2%（0.61~0.87 → 小 ≤0.6152、大 ≥0.8648）
 * - 体重与身高必须**同时**到底 / 到顶才算牌
 *
 * 代码里的 bug：catalog 给的 `adultSmallWeight / adultBigWeight` **本身就是 2% 阈值**
 * （25.328 / 36.272），旧代码却把它们当成「区间最小 / 最大」再算百分比 → 25.33kg 得到
 * 约 0.02% → 误判为小不点。
 *
 * 被测模块（实现方新建）：`src/pcap/bodySizeClass.ts`
 */
describe('AC-55 大块头 / 小不点 按真实阈值判定', () => {
  const xiaoyilong = {
    // petId 3209 小翼龙（catalog / candymo 一致）
    adultSmallWeight: 25.328,
    adultBigWeight: 36.272,
    heightMin: 0.61,
    heightMax: 0.87,
  };

  test('AC-55 25.33kg（用户抓的那只）即使身高也最矮，也不算小不点', () => {
    // 体重 25.33 已超过 25.328 阈值 → 不满足「体重到底」
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 25.33, heightM: 0.61 })).not.toContain('small');
  });

  test('AC-55 25.32kg + 身高 0.61 才算小不点', () => {
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 25.32, heightM: 0.61 })).toContain('small');
  });

  test('AC-55 36.28kg + 身高 0.87 才算大块头', () => {
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 36.28, heightM: 0.87 })).toContain('big');
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 36.27, heightM: 0.87 })).not.toContain('big');
  });

  test('AC-55 体重到底但身高正常 → 不算小不点（必须两维同时）', () => {
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 25.3, heightM: 0.7 })).not.toContain('small');
  });

  test('AC-55 身高到底但体重正常 → 不算小不点（必须两维同时）', () => {
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 30, heightM: 0.61 })).not.toContain('small');
  });

  test('AC-55 阈值边界：正好 25.328 / 36.272 命中', () => {
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 25.328, heightM: 0.6152 })).toContain('small');
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 25.329, heightM: 0.61 })).not.toContain('small');
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 36.272, heightM: 0.8648 })).toContain('big');
    expect(classifyBodySize({ ...xiaoyilong, weightKg: 36.271, heightM: 0.87 })).not.toContain('big');
  });
});
