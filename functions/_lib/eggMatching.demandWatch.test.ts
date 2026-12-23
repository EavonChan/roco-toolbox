// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { handleEggMatching } from './eggMatching';
import { createGroupState } from './eggGroupState';
import { handleEggBotBridge } from './eggBotBridge';
import { createListing } from './market/store';
import { asD1, openFullDb } from './market/testing/sqliteD1';
import type { Env } from './util';

/**
 * T-20261223-03 集成：真实 eggMatching POST 发布/撤回带 budget/notify 的需求 → 订阅表同步 →
 * 其他账号挂单触发站内提醒 + 现有小阿布事件队列（claim/validate）。
 */

const NOW = Date.UTC(2026, 11, 23, 4, 0, 0);
const BOT_TOKEN = 'bot-token-0123456789abcdef';
const BOT_ID = '2946301083';
const QQ_GROUP_ID = '1124313894';

const envOf = (db: ReturnType<typeof openFullDb>): Env =>
  ({ DB: asD1(db), EGG_BOT_BRIDGE_TOKEN: BOT_TOKEN }) as Env;

const post = (body: unknown): Request =>
  new Request('https://example.com/api/collection-groups/g1/egg-matching', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const listingSnapshot = {
  eggGameId: 3001,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  labelSource: 'manual',
  location: 'bag',
  status: 'available',
  kind: 'ordinary',
  gameAccountKey: 'uid:100001',
};

const bridge = async (
  action: string,
  env: Env,
  body: Record<string, unknown>,
  now = NOW + 1000,
): Promise<Record<string, any>> => {
  const response = await handleEggBotBridge(
    new Request(`https://example.com/api/egg-bot/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${BOT_TOKEN}` },
      body: JSON.stringify(body),
    }),
    env,
    now,
  );
  return (await response.json()) as Record<string, any>;
};

describe('eggMatching 需求 → 集市到货提醒（端到端）', () => {
  test('发布带预算/通知的需求 → 订阅落表；他人新挂单 → 站内提醒 + 小阿布队列；撤回后未发送事件失效', async () => {
    const db = openFullDb();
    const env = envOf(db);
    await createGroupState(asD1(db), {
      groupId: 'g1',
      state: (await import('../../src/shared/eggWorkflow')).emptyEggWorkflow(),
      now: NOW,
    });

    const demand = {
      id: 'demand-notify-1',
      eggGameId: 3001,
      natures: ['平和'],
      body: '大块头',
      voice: '婉转声',
      quantity: 1,
      budgetPoints: 100,
      notifyEnabled: true,
    };
    const published = await handleEggMatching(post({ baseVersion: 0, action: { type: 'publish', demand } }), env, null, 'acc-buyer', 'g1', NOW);
    expect(published.status).toBe(200);
    const publishedBody = (await published.json()) as Record<string, any>;
    expect(publishedBody.version).toBe(1);
    expect(publishedBody.state.demands[0]).toMatchObject({ budgetPoints: 100, notifyEnabled: true });

    const watch = db.prepare("SELECT * FROM market_demand_watches WHERE demand_id='demand-notify-1'").get() as Record<string, any>;
    expect(watch).toMatchObject({ demander_account_id: 'acc-buyer', budget_points: 100, active: 1, notify_enabled: 1, egg_game_id: 3001 });

    // 价格超预算 → 不提醒
    const expensive = await createListing(asD1(db), {
      accountId: 'acc-seller',
      eggKey: 'egg-m3-expensive',
      eggSnapshot: listingSnapshot,
      price: 101,
      now: NOW,
    });
    expect(Number((db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts').get() as { n: number }).n)).toBe(0);
    // 降价进预算 → 提醒需求人 + 一条小阿布队列事件
    const { updateListingPrice } = await import('./market/store');
    await updateListingPrice(asD1(db), 'acc-seller', expensive.id, 90, NOW + 1000);
    expect(Number((db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts').get() as { n: number }).n)).toBe(1);
    expect(db.prepare('SELECT demander_account_id FROM market_demand_alerts').get()).toMatchObject({ demander_account_id: 'acc-buyer' });
    // 发件箱：side 归入 market-*，事件里带 uids 与公开摘要，不带卖家身份
    const row = db.prepare('SELECT * FROM egg_patrol_notifications').get() as Record<string, any>;
    expect(row.side).toBe('market-demand-match');
    const payload = JSON.parse(String(row.payload_json)) as Record<string, any>;
    expect(payload.kind).toBe('market.demand.match');
    expect(payload.price).toBe(90);
    expect(payload.uids).toEqual(['200002']);
    expect(JSON.stringify(payload)).not.toContain('100001');
    expect(JSON.stringify(payload)).not.toContain('卖家阿甲');

    // claim 能领到（复用现有桥）；validate=True
    const claim = await bridge('claim', env, { botId: BOT_ID, qqGroupId: QQ_GROUP_ID }, NOW + 2000);
    expect(claim.events).toHaveLength(1);
    expect(claim.events[0].kind).toBe('market.demand.match');
    const lease = claim.events[0].leaseToken as string;
    const validBefore = await bridge('validate', env, { id: claim.events[0].id, leaseToken: lease, botId: BOT_ID, qqGroupId: QQ_GROUP_ID }, NOW + 3000);
    expect(validBefore.valid).toBe(true);

    // 需求人撤回需求（baseVersion=1）→ 订阅 active=0；未发送的桥接事件 validate 变 false；站内提醒保留
    const withdrawn = await handleEggMatching(post({ baseVersion: 1, action: { type: 'withdraw', id: 'demand-notify-1' } }), env, null, 'acc-buyer', 'g1', NOW + 4000);
    expect(withdrawn.status).toBe(200);
    const validAfter = await bridge('validate', env, { id: claim.events[0].id, leaseToken: lease, botId: BOT_ID, qqGroupId: QQ_GROUP_ID }, NOW + 5000);
    expect(validAfter.valid).toBe(false);
    expect(db.prepare("SELECT active, notify_enabled FROM market_demand_watches WHERE demand_id='demand-notify-1'").get()).toMatchObject({ active: 0, notify_enabled: 0 });
    expect(Number((db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts').get() as { n: number }).n)).toBe(1);

    // 撤回后再上架同种蛋（另一颗）也不再提醒
    await createListing(asD1(db), {
      accountId: 'acc-seller',
      eggKey: 'egg-m3-after-withdraw',
      eggSnapshot: listingSnapshot,
      price: 50,
      now: NOW + 6000,
    });
    expect(Number((db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts').get() as { n: number }).n)).toBe(1);
    db.close();
  });

  test('旧客户端不带 budgetPoints/notifyEnabled：发布/编辑照常，且不创建订阅、不产生假提醒', async () => {
    const db = openFullDb();
    const env = envOf(db);
    const { emptyEggWorkflow } = await import('../../src/shared/eggWorkflow');
    await createGroupState(asD1(db), { groupId: 'g1', state: emptyEggWorkflow(), now: NOW });
    const response = await handleEggMatching(
      post({
        baseVersion: 0,
        action: {
          type: 'publish',
          demand: { id: 'legacy-style', eggGameId: 3001, natures: ['平和'], body: '大块头', voice: '婉转声', quantity: 1 },
        },
      }),
      env,
      null,
      'acc-buyer',
      'g1',
      NOW,
    );
    expect(response.status).toBe(200);
    expect(Number((db.prepare('SELECT COUNT(*) AS n FROM market_demand_watches').get() as { n: number }).n)).toBe(0);
    await createListing(asD1(db), {
      accountId: 'acc-seller',
      eggKey: 'egg-m3-legacy',
      eggSnapshot: listingSnapshot,
      price: 30,
      now: NOW,
    });
    expect(Number((db.prepare('SELECT COUNT(*) AS n FROM market_demand_alerts').get() as { n: number }).n)).toBe(0);
    db.close();
  });

  test('二期 ?view=patch：轻量补丁响应不影响 M3 订阅同步（发布落订阅、撤回失效）', async () => {
    const db = openFullDb();
    const env = envOf(db);
    const { emptyEggWorkflow } = await import('../../src/shared/eggWorkflow');
    await createGroupState(asD1(db), { groupId: 'g1', state: emptyEggWorkflow(), now: NOW });
    const patchPost = (body: unknown): Request =>
      new Request('https://example.com/api/collection-groups/g1/egg-matching?view=patch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const published = await handleEggMatching(patchPost({
      baseVersion: 0,
      action: {
        type: 'publish',
        demand: {
          id: 'demand-patch-watch', eggGameId: 3001, natures: ['平和'], body: '大块头', voice: '婉转声',
          quantity: 1, budgetPoints: 100, notifyEnabled: true,
        },
      },
    }), env, null, 'acc-buyer', 'g1', NOW);
    expect(published.status).toBe(200);
    const publishedBody = (await published.json()) as Record<string, any>;
    expect(publishedBody.version).toBe(1);
    expect(publishedBody.state.eggs).toEqual([]);
    expect(publishedBody.eggChanges).toEqual({ upserted: [], patched: [], deleted: [], appended: [] });
    expect(db.prepare("SELECT * FROM market_demand_watches WHERE demand_id='demand-patch-watch'").get())
      .toMatchObject({ demander_account_id: 'acc-buyer', budget_points: 100, active: 1, notify_enabled: 1 });

    const withdrawn = await handleEggMatching(patchPost({
      baseVersion: 1, action: { type: 'withdraw', id: 'demand-patch-watch' },
    }), env, null, 'acc-buyer', 'g1', NOW + 1000);
    expect(withdrawn.status).toBe(200);
    const withdrawnBody = (await withdrawn.json()) as Record<string, any>;
    expect(withdrawnBody.version).toBe(2);
    expect(withdrawnBody.state.eggs).toEqual([]);
    expect(db.prepare("SELECT active, notify_enabled FROM market_demand_watches WHERE demand_id='demand-patch-watch'").get())
      .toMatchObject({ active: 0, notify_enabled: 0 });
    db.close();
  });
});
