import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { MarketEggCard, voiceText } from './MarketEggCard';
import type { MarketEgg } from './marketModel';

/**
 * 2026-12-08 用户标注：集市蛋卡「声音」一列以前只认分贝数值，
 * 蛋上只有档位（婉转声 / 粗嗓门 / +100 / -100）时显示「—」。
 * 这里锁住三级兜底：数值 → ±100 字符串 → 档位文字 → 真没有才「—」。
 */
afterEach(cleanup);

const eggOf = (patch: Partial<MarketEgg> = {}): MarketEgg => ({
  id: 'e1',
  accountId: 'a',
  gameAccountKey: 'uid:a',
  accountName: '甲',
  eggGameId: 3227,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'system',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
  labelSource: 'system',
  lastConfirmedAt: 1,
  ...patch,
});

describe('声音一列（voiceText）', () => {
  test('只有档位文字时原样显示，不再显示「—」', () => {
    expect(voiceText('婉转声')).toBe('婉转声');
    expect(voiceText('粗嗓门')).toBe('粗嗓门');
  });

  test('档位写成 ±100 时按分贝显示', () => {
    expect(voiceText('+100')).toBe('+100dB');
    expect(voiceText('-100')).toBe('-100dB');
    // 没带符号的正数也补 +，与数值口径一致
    expect(voiceText('100')).toBe('+100dB');
  });

  test('有数值时数值优先（沿用 voiceDbText）', () => {
    expect(voiceText('婉转声', 100)).toBe('+100dB');
    expect(voiceText('', -96)).toBe('-96dB');
  });

  test('真没声音才「—」（含库存里的 unknown 哨兵）', () => {
    expect(voiceText('')).toBe('—');
    expect(voiceText(undefined)).toBe('—');
    expect(voiceText('unknown')).toBe('—');
  });
});

describe('卡面渲染', () => {
  test('有档位、没分贝的蛋，卡面声音列显示档位文字', () => {
    render(
      <MarketEggCard
        egg={eggOf({ voice: '婉转声' })}
        name="菊花梨"
        sellerName="甲"
        price={30}
        ordered={false}
        own={false}
        onBuy={() => undefined}
      />,
    );
    const card = screen.getByTestId('market-egg-card');
    expect(card).toHaveTextContent('声音');
    expect(card).toHaveTextContent('婉转声');
  });

  test('分贝数值存在时卡面写 +100dB', () => {
    render(
      <MarketEggCard
        egg={eggOf({ voice: '婉转声', voiceDb: 100 })}
        name="菊花梨"
        sellerName="甲"
        price={30}
        ordered={false}
        own={false}
        onBuy={() => undefined}
      />,
    );
    expect(screen.getByTestId('market-egg-card')).toHaveTextContent('+100dB');
  });

  test('AC-MP0-01 卡面不再渲染假购物车入口或提示，只保留「购买」', () => {
    render(
      <MarketEggCard
        egg={eggOf()}
        name="菊花梨"
        sellerName="甲"
        price={30}
        ordered={false}
        own={false}
        onBuy={() => undefined}
      />,
    );
    const card = screen.getByTestId('market-egg-card');
    expect(screen.queryByTestId('market-cart')).toBeNull();
    expect(screen.queryByTestId('market-add-cart')).toBeNull();
    expect(card).not.toHaveTextContent('加入购物车');
    expect(card).not.toHaveTextContent('购物车暂未开放');
    expect(screen.getByTestId('market-buy')).toHaveTextContent('购买');
  });

  test('AC-MP0-03 已被下单 / 自己的上架 / 积分不足在卡内有可见原因，购买禁用仍不可点；合格可买不显示', () => {
    const renderCard = (patch: {
      ordered?: boolean;
      own?: boolean;
      buyTitle?: string;
      buyBlockedText?: string;
    }) =>
      render(
        <MarketEggCard
          egg={eggOf()}
          name="菊花梨"
          sellerName="甲"
          price={30}
          ordered={patch.ordered ?? false}
          own={patch.own ?? false}
          buyTitle={patch.buyTitle}
          buyBlockedText={patch.buyBlockedText}
          onBuy={() => undefined}
        />,
      );

    renderCard({ ordered: true, buyTitle: '已被下单', buyBlockedText: '已被下单' });
    expect(screen.getByTestId('market-buy-blocked')).toHaveTextContent('已被下单');
    expect(screen.getByTestId('market-buy')).toBeDisabled();
    cleanup();

    renderCard({ own: true, buyTitle: '自己的上架', buyBlockedText: '自己的上架' });
    expect(screen.getByTestId('market-buy-blocked')).toHaveTextContent('自己的上架');
    expect(screen.getByTestId('market-buy')).toBeDisabled();
    cleanup();

    renderCard({
      buyTitle: '积分不足',
      buyBlockedText: '积分不足，还差 18 分 · 可签到赚积分',
    });
    expect(screen.getByTestId('market-buy-blocked')).toHaveTextContent('积分不足');
    expect(screen.getByTestId('market-buy-blocked')).toHaveTextContent('还差 18 分');
    expect(screen.getByTestId('market-buy-blocked')).toHaveTextContent('签到');
    cleanup();

    renderCard({});
    expect(screen.queryByTestId('market-buy-blocked')).toBeNull();
    expect(screen.getByTestId('market-buy')).toBeEnabled();
  });
});
