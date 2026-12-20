import type {
  MarketLedgerEntry,
  MarketListing,
  MarketOrderView,
  MarketPoints,
} from '../../api/market';
import type { EggParentInfo } from '../../shared/eggMatching';
import type { WorkflowEgg } from '../../shared/eggWorkflow';

/**
 * 集市买方体验 P1 的页面级/预览夹具（2026-12-21，T-20261220-18）。
 *
 * 只给页面级 Vitest 与本地 proto-diff 预览用；生产路由不读它。
 * 口径对齐已确认原型 `docs/prototypes/market-buyer-2026-12-20.html`：
 * 7 种 18 条挂单 = 16 可买 active + 1 自己的上架 own + 1 已被下单 ordered；
 * 起始可用 100 分、结算中 0 分。物种取真实图鉴收录的 7 种（原型里的小不点 /
 * 毛毛虫不在当前图鉴，用同结构物种「圣剑侍从 / 可爱猿」替换，数量与摘要口径不变）。
 */

export const P1_ME = 'A';
export const P1_NOW = Date.parse('2026-12-20T21:50:00+08:00');

const SPECIES_GAME_ID: Record<string, number> = {
  布是石: 3103,
  火豆丁: 3754,
  可立鸡: 3086,
  圣剑侍从: 3545,
  喵喵: 3001,
  水蓝蓝: 3002,
  可爱猿: 3083,
};

const SELLER_ACCOUNT: Record<string, string> = {
  我: P1_ME,
  阿布的蛋铺: 'other-abu',
  小布丁: 'other-buding',
  火火的小铺: 'other-huohuo',
  小不点之家: 'other-xiaobudian',
  晨鸣农场: 'other-chenming',
  夜猫子小铺: 'other-yemaozi',
  海盐汽水: 'other-haiyan',
};

type ParentSpec = {
  name: string;
  nature: string;
  body: '大块头' | '小不点';
  voiceDb: number | null;
  heightPercent: number | null;
  weightPercent: number | null;
  nestName?: string;
  academy?: boolean;
};

const parent = (spec: ParentSpec): EggParentInfo => ({
  id: `parent-${spec.name}-${spec.nature}`,
  gameId: SPECIES_GAME_ID[spec.name] ?? 3103,
  name: spec.name,
  nature: spec.nature,
  body: spec.body,
  voice: spec.voiceDb == null ? 'unknown' : spec.voiceDb >= 0 ? '婉转声' : '粗嗓门',
  voiceDb: spec.voiceDb,
  heightPercent: spec.heightPercent,
  weightPercent: spec.weightPercent,
  ...(spec.nestName ? { nestName: spec.nestName } : {}),
  academy: spec.academy === true,
});

type ListingSpec = {
  id: string;
  species: string;
  price: number;
  nature: string;
  body: '大块头' | '小不点';
  voice: '婉转声' | '粗嗓门';
  heightCm: number;
  weightGrams: number;
  obtainedAt: string;
  listedAt: string;
  labelSource: 'system' | 'manual';
  greenNest: boolean;
  seller: string;
  status: 'active' | 'own' | 'ordered';
  mother?: ParentSpec;
  fathers?: ParentSpec[];
};

const P = (
  name: string,
  nature: string,
  body: '大块头' | '小不点',
  voiceDb: number | null,
  heightPercent: number | null,
  weightPercent: number | null,
  nestName: string,
  academy = false,
): ParentSpec => ({
  name,
  nature,
  body,
  voiceDb,
  heightPercent,
  weightPercent,
  nestName: nestName === '小窝 未记录' ? undefined : nestName,
  academy,
});

const SPECS: ListingSpec[] = [
  // ---------------- 布是石 ----------------
  {
    id: 'b1', species: '布是石', price: 45, nature: '固执', body: '大块头', voice: '婉转声',
    heightCm: 43.0, weightGrams: 18800, obtainedAt: '2026-12-19T21:08:00+08:00', listedAt: '2026-12-20T20:10:00+08:00',
    labelSource: 'system', greenNest: true, seller: '阿布的蛋铺', status: 'active',
    mother: P('布是石', '固执', '大块头', 100, 84, 92, '绿窝', true),
    fathers: [
      P('火豆丁', '大胆', '小不点', 96, 62, 55, '普通小窝'),
      P('可立鸡', '开朗', '大块头', null, null, null, '普通小窝'),
    ],
  },
  {
    id: 'b2', species: '布是石', price: 48, nature: '平和', body: '小不点', voice: '粗嗓门',
    heightCm: 39.5, weightGrams: 16200, obtainedAt: '2026-12-18T14:32:00+08:00', listedAt: '2026-12-20T18:30:00+08:00',
    labelSource: 'manual', greenNest: false, seller: '小布丁', status: 'ordered',
    mother: P('布是石', '平和', '小不点', -100, 45, 40, '普通小窝'),
    fathers: [P('火豆丁', '固执', '大块头', 100, 77, 81, '绿窝', true)],
  },
  {
    id: 'b3', species: '布是石', price: 62, nature: '固执', body: '大块头', voice: '婉转声',
    heightCm: 44.1, weightGrams: 19300, obtainedAt: '2026-12-20T09:15:00+08:00', listedAt: '2026-12-20T12:00:00+08:00',
    labelSource: 'system', greenNest: true, seller: '我', status: 'own',
    mother: P('火豆丁', '固执', '大块头', 100, 88, 90, '绿窝', true),
    fathers: [],
  },
  {
    id: 'b4', species: '布是石', price: 55, nature: '大胆', body: '大块头', voice: '婉转声',
    heightCm: 41.0, weightGrams: 17100, obtainedAt: '2026-12-19T16:40:00+08:00', listedAt: '2026-12-20T21:20:00+08:00',
    labelSource: 'system', greenNest: false, seller: '阿布的蛋铺', status: 'active',
    mother: P('布是石', '大胆', '大块头', 96, 70, 68, '普通小窝'),
    fathers: [P('火豆丁', '大胆', '大块头', 100, 82, 79, '普通小窝')],
  },
  // ---------------- 火豆丁 ----------------
  {
    id: 'f1', species: '火豆丁', price: 68, nature: '大胆', body: '小不点', voice: '婉转声',
    heightCm: 36.2, weightGrams: 13200, obtainedAt: '2026-12-18T20:11:00+08:00', listedAt: '2026-12-20T17:05:00+08:00',
    labelSource: 'system', greenNest: false, seller: '火火的小铺', status: 'active',
    mother: P('火豆丁', '大胆', '小不点', 96, 64, 58, '普通小窝'),
    fathers: [P('布是石', '大胆', '小不点', -100, 56, 60, '普通小窝')],
  },
  {
    id: 'f2', species: '火豆丁', price: 118, nature: '固执', body: '大块头', voice: '婉转声',
    heightCm: 46.2, weightGrams: 21500, obtainedAt: '2026-12-20T19:02:00+08:00', listedAt: '2026-12-20T21:35:00+08:00',
    labelSource: 'system', greenNest: true, seller: '阿布的蛋铺', status: 'active',
    mother: P('火豆丁', '固执', '大块头', 100, 91, 95, '绿窝', true),
    fathers: [
      P('喵喵', '固执', '大块头', 100, 86, 89, '普通小窝'),
      P('布是石', '固执', '大块头', 100, 80, 85, '普通小窝'),
    ],
  },
  {
    id: 'f3', species: '火豆丁', price: 66, nature: '开朗', body: '小不点', voice: '婉转声',
    heightCm: 35.8, weightGrams: 12900, obtainedAt: '2026-12-17T11:20:00+08:00', listedAt: '2026-12-20T09:40:00+08:00',
    labelSource: 'manual', greenNest: false, seller: '火火的小铺', status: 'active',
    mother: P('火豆丁', '开朗', '小不点', 96, 58, 52, '普通小窝'),
    fathers: [P('火豆丁', '开朗', '小不点', 96, 61, 57, '普通小窝')],
  },
  // ---------------- 可立鸡 ----------------
  {
    id: 'k1', species: '可立鸡', price: 52, nature: '固执', body: '大块头', voice: '粗嗓门',
    heightCm: 41.2, weightGrams: 17600, obtainedAt: '2026-12-19T08:45:00+08:00', listedAt: '2026-12-20T16:20:00+08:00',
    labelSource: 'system', greenNest: true, seller: '小不点之家', status: 'active',
    mother: P('可立鸡', '固执', '大块头', -100, 83, 88, '绿窝', true),
    fathers: [P('火豆丁', '固执', '大块头', 100, 85, 90, '普通小窝')],
  },
  {
    id: 'k2', species: '可立鸡', price: 58, nature: '开朗', body: '小不点', voice: '婉转声',
    heightCm: 37.8, weightGrams: 14500, obtainedAt: '2026-12-18T09:30:00+08:00', listedAt: '2026-12-20T11:05:00+08:00',
    labelSource: 'manual', greenNest: false, seller: '小布丁', status: 'active',
    mother: P('可立鸡', '开朗', '小不点', 96, 60, 55, '普通小窝'),
    fathers: [P('布是石', '开朗', '小不点', 96, 59, 51, '普通小窝')],
  },
  // ---------------- 圣剑侍从（原型「小不点」位） ----------------
  {
    id: 'x1', species: '圣剑侍从', price: 58, nature: '胆小', body: '小不点', voice: '婉转声',
    heightCm: 32.1, weightGrams: 8400, obtainedAt: '2026-12-18T21:15:00+08:00', listedAt: '2026-12-19T22:15:00+08:00',
    labelSource: 'system', greenNest: true, seller: '小不点之家', status: 'active',
    mother: P('圣剑侍从', '胆小', '小不点', 96, 67, 49, '绿窝', true),
    fathers: [P('火豆丁', '胆小', '小不点', 96, 63, 52, '普通小窝')],
  },
  {
    id: 'x2', species: '圣剑侍从', price: 63, nature: '胆小', body: '小不点', voice: '婉转声',
    heightCm: 33.0, weightGrams: 9100, obtainedAt: '2026-12-19T12:05:00+08:00', listedAt: '2026-12-20T08:30:00+08:00',
    labelSource: 'manual', greenNest: false, seller: '火火的小铺', status: 'active',
    mother: P('圣剑侍从', '胆小', '小不点', 96, 70, 53, '普通小窝'),
    fathers: [P('布是石', '胆小', '小不点', 96, 66, 50, '普通小窝')],
  },
  {
    id: 'x3', species: '圣剑侍从', price: 49, nature: '大胆', body: '小不点', voice: '粗嗓门',
    heightCm: 31.2, weightGrams: 8200, obtainedAt: '2026-12-20T08:10:00+08:00', listedAt: '2026-12-20T14:10:00+08:00',
    labelSource: 'system', greenNest: false, seller: '晨鸣农场', status: 'active',
    mother: P('圣剑侍从', '大胆', '小不点', -100, 61, 44, '普通小窝'),
    fathers: [P('可立鸡', '大胆', '小不点', -100, 59, 48, '普通小窝')],
  },
  // ---------------- 喵喵 ----------------
  {
    id: 'm1', species: '喵喵', price: 88, nature: '保守', body: '大块头', voice: '婉转声',
    heightCm: 45.8, weightGrams: 20100, obtainedAt: '2026-12-19T23:20:00+08:00', listedAt: '2026-12-20T19:45:00+08:00',
    labelSource: 'system', greenNest: true, seller: '阿布的蛋铺', status: 'active',
    mother: P('喵喵', '保守', '大块头', 96, 89, 93, '绿窝', true),
    fathers: [P('喵喵', '保守', '大块头', 96, 84, 86, '普通小窝')],
  },
  {
    id: 'm2', species: '喵喵', price: 79, nature: '保守', body: '大块头', voice: '婉转声',
    heightCm: 43.9, weightGrams: 19600, obtainedAt: '2026-12-18T19:50:00+08:00', listedAt: '2026-12-19T20:30:00+08:00',
    labelSource: 'manual', greenNest: false, seller: '夜猫子小铺', status: 'active',
    mother: P('喵喵', '保守', '大块头', 96, 81, 80, '普通小窝'),
    fathers: [P('布是石', '保守', '大块头', 96, 79, 83, '普通小窝')],
  },
  // ---------------- 水蓝蓝 ----------------
  {
    id: 'w1', species: '水蓝蓝', price: 47, nature: '开朗', body: '小不点', voice: '婉转声',
    heightCm: 31.0, weightGrams: 7200, obtainedAt: '2026-12-19T20:30:00+08:00', listedAt: '2026-12-20T10:15:00+08:00',
    labelSource: 'system', greenNest: true, seller: '海盐汽水', status: 'active',
    mother: P('水蓝蓝', '开朗', '小不点', 96, 62, 47, '绿窝', true),
    fathers: [P('水蓝蓝', '开朗', '小不点', 96, 60, 45, '普通小窝')],
  },
  {
    id: 'w2', species: '水蓝蓝', price: 51, nature: '开朗', body: '小不点', voice: '婉转声',
    heightCm: 32.2, weightGrams: 7600, obtainedAt: '2026-12-17T18:25:00+08:00', listedAt: '2026-12-19T16:40:00+08:00',
    labelSource: 'manual', greenNest: false, seller: '小布丁', status: 'active',
    mother: P('水蓝蓝', '开朗', '小不点', 96, 57, 42, '普通小窝'),
    fathers: [P('火豆丁', '开朗', '小不点', 96, 55, 49, '普通小窝')],
  },
  // ---------------- 可爱猿（原型「毛毛虫」位） ----------------
  {
    id: 'c1', species: '可爱猿', price: 43, nature: '固执', body: '小不点', voice: '粗嗓门',
    heightCm: 29.5, weightGrams: 6800, obtainedAt: '2026-12-19T10:10:00+08:00', listedAt: '2026-12-20T15:30:00+08:00',
    labelSource: 'system', greenNest: true, seller: '晨鸣农场', status: 'active',
    mother: P('可爱猿', '固执', '小不点', -100, 74, 66, '绿窝', true),
    fathers: [P('可立鸡', '固执', '小不点', -100, 72, 64, '普通小窝')],
  },
  {
    id: 'c2', species: '可爱猿', price: 46, nature: '固执', body: '小不点', voice: '粗嗓门',
    heightCm: 30.2, weightGrams: 7100, obtainedAt: '2026-12-18T15:35:00+08:00', listedAt: '2026-12-20T13:20:00+08:00',
    labelSource: 'system', greenNest: false, seller: '小不点之家', status: 'active',
    mother: P('可爱猿', '固执', '小不点', -100, 69, 61, '普通小窝'),
    fathers: [P('布是石', '固执', '小不点', -100, 67, 60, '普通小窝')],
  },
];

const toMs = (iso: string): number => Date.parse(iso);

function eggOf(spec: ListingSpec): WorkflowEgg {
  const accountId = SELLER_ACCOUNT[spec.seller] ?? `other-${spec.seller}`;
  const parentsList = spec.fathers ?? [];
  const parents = spec.mother || parentsList.length > 0
    ? {
        ...(spec.mother ? { mother: parent(spec.mother) } : {}),
        fathers: parentsList.map(parent),
        confirmed: true,
      }
    : undefined;
  return {
    id: spec.id,
    accountId,
    gameAccountKey: `uid:${accountId}`,
    accountName: spec.seller,
    eggGameId: SPECIES_GAME_ID[spec.species],
    nature: spec.nature,
    body: spec.body,
    voice: spec.voice,
    provenance: 'external',
    confidence: spec.labelSource === 'system' ? 'system' : 'manual',
    kind: 'ordinary',
    status: 'available',
    listed: true,
    location: 'bag',
    labelSource: spec.labelSource,
    greenNest: spec.greenNest,
    heightCm: spec.heightCm,
    weightGrams: spec.weightGrams,
    obtainedAt: spec.obtainedAt,
    lastConfirmedAt: toMs(spec.listedAt),
    ...(parents ? { parents } : {}),
  };
}

export interface MarketP1Fixture {
  /** 全部 18 条挂单对应的蛋（含已被下单的那只）。 */
  eggs: WorkflowEgg[];
  /** 服务端快照（18 条挂单的蛋都在这里；`listings` 不含已被下单的 b2，b2 由 orders 带入）。 */
  listings: MarketListing[];
  orders: MarketOrderView[];
  points: MarketPoints;
  ledger: MarketLedgerEntry[];
  /** 本地演示模式下 MarketData 需要的价格表。 */
  prices: Record<string, { price: number; at: number }>;
}

export function marketP1Fixture(available = 100): MarketP1Fixture {
  const eggs = SPECS.map(eggOf);
  const byId = new Map(eggs.map((egg) => [egg.id, egg]));
  const listings: MarketListing[] = [];
  const orders: MarketOrderView[] = [];
  const prices: MarketP1Fixture['prices'] = {};
  for (const spec of SPECS) {
    const egg = byId.get(spec.id)!;
    const createdAt = toMs(spec.listedAt);
    prices[spec.id] = { price: spec.price, at: createdAt };
    if (spec.status === 'ordered') {
      orders.push({
        id: `o-${spec.id}`,
        listingId: `l-${spec.id}`,
        buyerAccountId: 'other-buyer',
        sellerAccountId: egg.accountId,
        price: spec.price,
        status: 'settling',
        createdAt,
        shippedAt: null,
        remindCount: 0,
        completedAt: null,
        cancelledAt: null,
        eggKey: spec.id,
        eggSnapshot: egg,
        listingStatus: 'ordered',
        buyerName: '买家',
        sellerName: spec.seller,
        side: 'sell',
      });
      continue;
    }
    listings.push({
      id: `l-${spec.id}`,
      accountId: egg.accountId,
      eggKey: spec.id,
      eggSnapshot: egg,
      price: spec.price,
      status: 'active',
      createdAt,
      updatedAt: createdAt,
      sellerName: spec.seller,
    });
  }
  return {
    eggs,
    listings,
    orders,
    points: { available, settling: 0 },
    ledger: [],
    prices,
  };
}
