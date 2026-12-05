import { describe, expect, test } from 'vitest';
import {
  BOT_FEATURE_COST,
  SIGN_IN_POINTS,
  availableBalance,
  autoConfirmDelivered,
  cancelByBuyer,
  changePrice,
  chargeBotFeature,
  confirmOrder,
  createListing,
  expireUnDelivered,
  frozenBalance,
  hasSignedInToday,
  initPoints,
  markDelivered,
  placeOrder,
  shanghaiDayKey,
  signIn,
  unlist,
  type MarketState,
} from './market';

const T = 1_000_000;
const base = (): MarketState => {
  let s: MarketState = { listings: [], orders: [], ledger: [] };
  s = initPoints(s, 'seller', T);
  s = initPoints(s, 'buyer', T);
  return s;
};

const withListing = () => createListing(base(), { eggId: 'e1', sellerAccountId: 'seller', price: 30, at: T });

describe('集市·积分账本与订单', () => {
  test('初始积分只发一次', () => {
    const s = base();
    expect(availableBalance(s, 'buyer')).toBe(100);
    expect(() => initPoints(s, 'buyer', T)).toThrow(/已经领过/);
  });

  test('上架定价：1~999 整数，同蛋不能重复在售', () => {
    const s = withListing();
    expect(s.listings[0]).toMatchObject({ price: 30, status: 'active' });
    expect(() => createListing(s, { eggId: 'e1', sellerAccountId: 'seller', price: 10, at: T })).toThrow(/已经在售/);
    expect(() => createListing(base(), { eggId: 'e2', sellerAccountId: 'seller', price: 0, at: T })).toThrow(/整数/);
    expect(() => createListing(base(), { eggId: 'e2', sellerAccountId: 'seller', price: 1000, at: T })).toThrow(/整数/);
  });

  test('下单冻结积分：可用减 30，冻结 30', () => {
    const s = placeOrder(withListing(), { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 1 });
    expect(availableBalance(s, 'buyer')).toBe(70);
    expect(frozenBalance(s, 'buyer')).toBe(30);
    expect(s.orders[0].status).toBe('placed');
  });

  test('买下后不准改价、不准下架（用户 2026-12-05 口径）', () => {
    const listed = withListing();
    const s = placeOrder(listed, { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 1 });
    expect(() => changePrice(s, 'l-e1-' + T, 45, T + 2)).toThrow(/已有订单/);
    expect(() => unlist(s, 'l-e1-' + T, T + 2)).toThrow(/已有订单/);
    // 没人下单时两件都能做
    expect(changePrice(listed, 'l-e1-' + T, 45, T + 2).listings[0].price).toBe(45);
    expect(unlist(listed, 'l-e1-' + T, T + 2).listings[0].status).toBe('unlisted');
  });

  test('不能买自己的挂单、不能重复下单', () => {
    const listed = withListing();
    expect(() => placeOrder(listed, { listingId: 'l-e1-' + T, buyerAccountId: 'seller', at: T + 1 })).toThrow(/不能买自己/);
    const s = placeOrder(listed, { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 1 });
    expect(() => placeOrder(s, { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 2 })).toThrow(/已经被下单/);
  });

  test('积分不足不能下单', () => {
    const s = createListing(base(), { eggId: 'e9', sellerAccountId: 'seller', price: 999, at: T });
    expect(() => placeOrder(s, { listingId: 'l-e9-' + T, buyerAccountId: 'buyer', at: T + 1 })).toThrow(/积分不足/);
  });

  test('交付 → 确认：买家分转给卖家，单据完成、挂单售出', () => {
    const listed = withListing();
    const placed = placeOrder(listed, { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 1 });
    const delivered = markDelivered(placed, placed.orders[0].id, T + 2);
    const done = confirmOrder(delivered, delivered.orders[0].id, T + 3);
    expect(done.orders[0].status).toBe('done');
    expect(availableBalance(done, 'buyer')).toBe(70);
    expect(availableBalance(done, 'seller')).toBe(130);
    expect(frozenBalance(done, 'buyer')).toBe(0);
    expect(done.listings[0].status).toBe('sold');
  });

  test('买家在交付前撤单：全额退回、挂单恢复在售', () => {
    const listed = withListing();
    const placed = placeOrder(listed, { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 1 });
    const cancelled = cancelByBuyer(placed, placed.orders[0].id, T + 2);
    expect(cancelled.orders[0].status).toBe('cancelled');
    expect(availableBalance(cancelled, 'buyer')).toBe(100);
    expect(cancelled.listings[0].status).toBe('active');
  });

  test('卖家已交付后买家不能自己撤单（需人工）', () => {
    const listed = withListing();
    const placed = placeOrder(listed, { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 1 });
    const delivered = markDelivered(placed, placed.orders[0].id, T + 2);
    expect(() => cancelByBuyer(delivered, delivered.orders[0].id, T + 3)).toThrow(/人工/);
  });

  test('48h 未交付自动取消退款；72h 未确认自动确认', () => {
    const listed = withListing();
    const placed = placeOrder(listed, { listingId: 'l-e1-' + T, buyerAccountId: 'buyer', at: T + 1 });
    const expired = expireUnDelivered(placed, T + 1 + 48 * 3600_000);
    expect(expired.orders[0].status).toBe('cancelled');
    expect(availableBalance(expired, 'buyer')).toBe(100);

    const delivered = markDelivered(placed, placed.orders[0].id, T + 2);
    const auto = autoConfirmDelivered(delivered, T + 2 + 72 * 3600_000);
    expect(auto.orders[0].status).toBe('done');
    expect(availableBalance(auto, 'seller')).toBe(130);
  });

  test('AC-10 当日首次签到 +50，再点提示「今天已签到」', () => {
    const first = signIn(base(), 'buyer', T);
    expect(availableBalance(first, 'buyer')).toBe(100 + SIGN_IN_POINTS);
    expect(hasSignedInToday(first, 'buyer', T + 60_000)).toBe(true);
    expect(() => signIn(first, 'buyer', T + 60_000)).toThrow(/今天已签到/);
    // 别人的签到互不影响
    expect(availableBalance(signIn(first, 'seller', T), 'seller')).toBe(150);
  });

  test('AC-12 连点两次签到只加一次 50', () => {
    const once = signIn(base(), 'buyer', T);
    let second: MarketState | null = null;
    try {
      second = signIn(once, 'buyer', T + 1);
    } catch {
      // 第二次被拒：状态不变，只留一条 sign-in
    }
    expect(second).toBeNull();
    expect(availableBalance(once, 'buyer')).toBe(150);
    expect(once.ledger.filter((e) => e.reason === 'sign-in')).toHaveLength(1);
  });

  test('签到按北京时间切日：23:59 签过，00:00 之后可再签', () => {
    // 2026-12-06T15:59:00Z = 北京时间 2026-12-06 23:59:00
    const beforeMidnight = Date.parse('2026-12-06T15:59:00Z');
    const afterMidnight = Date.parse('2026-12-06T16:00:00Z');
    expect(shanghaiDayKey(beforeMidnight)).toBe('2026-12-06');
    expect(shanghaiDayKey(afterMidnight)).toBe('2026-12-07');
    const signed = signIn(base(), 'buyer', beforeMidnight);
    expect(() => signIn(signed, 'buyer', beforeMidnight + 30_000)).toThrow(/今天已签到/);
    expect(availableBalance(signIn(signed, 'buyer', afterMidnight), 'buyer')).toBe(200);
  });

  test('AC-11 余额 1 分时调用阿布功能被拒，提示先签到', () => {
    const poor: MarketState = {
      listings: [],
      orders: [],
      ledger: [
        { id: 'seed', accountId: 'buyer', delta: 1, reason: 'init', at: T },
      ],
    };
    expect(() => chargeBotFeature(poor, 'buyer', T)).toThrow(/积分不足，先签到/);

    const rich = base();
    const charged = chargeBotFeature(rich, 'buyer', T);
    expect(availableBalance(charged, 'buyer')).toBe(100 - BOT_FEATURE_COST);
    // 正好 2 分：扣到 0 可以，再扣就被拒
    const exactly: MarketState = {
      listings: [],
      orders: [],
      ledger: [{ id: 'two', accountId: 'buyer', delta: 2, reason: 'init', at: T }],
    };
    expect(availableBalance(chargeBotFeature(exactly, 'buyer', T), 'buyer')).toBe(0);
    expect(() => chargeBotFeature(chargeBotFeature(exactly, 'buyer', T), 'buyer', T + 1)).toThrow(
      /积分不足，先签到/,
    );
  });
});
