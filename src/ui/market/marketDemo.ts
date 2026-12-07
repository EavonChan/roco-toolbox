import type { EggParentInfo } from '../../shared/eggMatching';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { ensureAccountInit } from './marketActions';
import { emptyMarketData, type MarketData, type MarketEggDetail } from './marketModel';

/**
 * 集市卡片的演示数据（2026-12-06 卡片移植）。
 *
 * `test` 分支没有集市演示数据文件（蛋一律来自蛋仓），这里按现有上架口径补三颗同物种蛋，
 * 专门覆盖卡面的三种数据状态，测试与本地演示共用：
 * 1. `demo:1` 数据齐：蛋高 / 蛋重 / 父母都有 → 卡面有「查看亲本」，弹窗母父都有名字；
 * 2. `demo:2` 缺蛋重、只有母本 → 重量「—」、亲本弹窗父行「—」；
 * 3. `demo:3` 全缺（无蛋高 / 蛋重 / 亲本 / 分贝）→ 三列都是「—」，不渲染「查看亲本」。
 *
 * 价格 / 账本与真实集市同一条通路（`MarketData` + `ensureAccountInit`），不是另造一套。
 */
export const MARKET_DEMO_AT = Date.parse('2026-12-06T02:00:00Z');
/** 演示蛋挂在别人名下（别人的上架才有「购买」），积分记在自己名下。 */
const DEMO_SELLER = 'demo-seller';
const DEMO_BUYER = 'me';
const DEMO_SPECIES = 3227;

const parentInfo = (id: string, name: string, voice: string): EggParentInfo => ({
  id,
  gameId: DEMO_SPECIES,
  name,
  nature: '平和',
  body: '大块头',
  voice,
});

const demoEgg = (id: string, patch: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: DEMO_SELLER,
  gameAccountKey: 'uid:demo',
  accountName: '演示卖家',
  eggGameId: DEMO_SPECIES,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'external',
  confidence: 'system',
  kind: 'ordinary',
  status: 'available',
  listed: true,
  location: 'bag',
  lastConfirmedAt: 1,
  ...patch,
});

/** 三颗演示上架（同物种 = 同一张聚合卡，点开是三张卡）。 */
export function marketDemoEggs(): WorkflowEgg[] {
  return [
    demoEgg('demo:1', {
      heightCm: 92,
      weightGrams: 1180,
      parents: {
        mother: parentInfo('demo:m1', '阿花', '婉转声'),
        fathers: [parentInfo('demo:f1', '阿白', '婉转声')],
        confirmed: true,
      },
    }),
    demoEgg('demo:2', {
      nature: '冷静',
      body: '小不点',
      voice: '粗嗓门',
      heightCm: 41,
      // 蛋重缺：卡面「重量」写「—」。
      parents: {
        mother: parentInfo('demo:m2', '青叶', '粗嗓门'),
        confirmed: false,
      },
    }),
    demoEgg('demo:3', {
      voice: 'unknown',
      // 蛋高 / 蛋重 / 亲本全缺：卡面三列「—」，且不渲染「查看亲本」。
    }),
  ];
}

/** 卡面额外数据：分贝不在领域蛋上，按蛋 id 补。 */
export const MARKET_DEMO_DETAILS: Record<string, MarketEggDetail> = {
  'demo:1': { voiceDb: 100 },
  'demo:2': { voiceDb: -45 },
};

/** 与三颗演示上架配套的价格 + 初始积分（可用 100）。 */
export function marketDemoMarketData(): MarketData {
  const prices: MarketData['prices'] = {
    'demo:1': { price: 48, at: MARKET_DEMO_AT + 1 },
    'demo:2': { price: 36, at: MARKET_DEMO_AT + 2 },
    'demo:3': { price: 22, at: MARKET_DEMO_AT + 3 },
  };
  return ensureAccountInit({ ...emptyMarketData(), prices }, DEMO_BUYER, MARKET_DEMO_AT);
}
