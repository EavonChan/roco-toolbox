import { PRICE_MAX, PRICE_MIN } from '../../domain/market';
import { canCirculateEgg } from '../../shared/eggMatching';
import { isEggFullyAnnotated } from '../../shared/eggLabeling';
import { LIST_BODY_MEDALS, LIST_VOICE_MEDALS, listBlockedReason } from '../../shared/eggStore';
import type { WorkflowEgg } from '../../shared/eggWorkflow';

/**
 * 「这颗蛋能不能交易 / 能不能上架」的唯一口径（2026-12-08，S34）。
 *
 * 集市浏览、我的货架、蛋仓批量挂出候选、我的页「在售」计数全部读这里，
 * 页面里不许再各写一套 filter。
 *
 * 判定顺序（用户 2026-12-08 08:3x 拍板，按优先级返回原因码）：
 * 1. `kind === 'shiny'`（异色）→ SHINY
 * 2. `kind === 'special'`（首领 / 活动 / 稀有等）→ SPECIAL
 * 3. 串窝 → CHUANWO
 * 4. 缺体型或声音奖牌 → MEDAL
 * 5. 未标注（`labelSource` 不是手动 / 系统）→ UNLABELED
 * 6. 不可流通（换蛋中 / 已换出 / 在家园）→ UNAVAILABLE
 * 7. 无价格 → UNPRICED：**只影响「已上架」判定，不影响「可上架候选」**
 *
 * 与 `functions/_lib/market/store.ts` 的 `createListing` 对齐：它调用
 * `src/shared/eggStore.ts` 的 `listBlockedReason`（非串窝 + 已标注 + 双奖牌 + 可流通）。
 * 本文件复用它，并在末尾再判一次，服务端以后加门槛时前端会一起变红。
 * 异色 / 特殊蛋在 `canCirculateEgg` 里本来就不流通；这里提前分开，只为给界面一个
 * 说得清的原因（「不可交易（异色蛋）」而不是笼统的「不可流通」）。
 */
export type TradableBlockedReason =
  | 'SHINY'
  | 'SPECIAL'
  | 'CHUANWO'
  | 'MEDAL'
  | 'UNLABELED'
  | 'UNAVAILABLE';

/** 「已上架」多一层价格判定；价格不在蛋上，所以只在上架 / 在售场景出现。 */
export type ShelfBlockedReason = TradableBlockedReason | 'UNPRICED';

/**
 * 原因码 → 卡片上的短标签（蛋仓卡面空间窄，不加「不可交易」前缀）。
 * 2026-12-18 00:2x 用户口径：分类名统一为 5 类——
 * 普通蛋（可交易） / 活动蛋 / 异色蛋 / 首领蛋 / 珍贵精灵蛋（特殊）。
 */
export const TRADABLE_BLOCKED_TEXT: Record<TradableBlockedReason, string> = {
  SHINY: '异色蛋',
  SPECIAL: '珍贵精灵蛋（特殊）',
  CHUANWO: '串窝',
  MEDAL: '奖牌不齐',
  UNLABELED: '未标注',
  UNAVAILABLE: '不可流通',
};

/** 特殊蛋按 `specialCategory` 细分文案：活动 / 首领 / 其余（珍贵精灵蛋（特殊））。 */
function specialCategoryText(egg?: WorkflowEgg): string {
  if (egg?.specialCategory === 'activity') return '活动蛋';
  if (egg?.specialCategory === 'boss') return '首领蛋';
  return TRADABLE_BLOCKED_TEXT.SPECIAL;
}

/** 不可交易原因短标签；传入蛋时 SPECIAL 可按活动蛋 / 首领蛋 / 珍贵精灵蛋（特殊）细分。 */
export function tradableBlockedText(reason: TradableBlockedReason, egg?: WorkflowEgg): string {
  if (reason === 'SHINY') return TRADABLE_BLOCKED_TEXT.SHINY;
  if (reason === 'SPECIAL') return specialCategoryText(egg);
  return TRADABLE_BLOCKED_TEXT[reason];
}

/** 蛋仓卡片 / 详情统一写「不可交易（异色蛋）」这种整句。 */
export function tradableBlockedLabel(reason: TradableBlockedReason, egg?: WorkflowEgg): string {
  return `不可交易（${tradableBlockedText(reason, egg)}）`;
}

/** 可交易判定（不涉及价格）；返回原因码，`null` = 可交易。 */
export function tradableBlockedReason(egg: WorkflowEgg): TradableBlockedReason | null {
  // 孵化装置里的蛋不可流通（RV-125）：卡面 / 批量挂出 / 批量标注都不得把它当可交易或待标注。
  if (egg.incubating === true) return 'UNAVAILABLE';
  if (egg.kind === 'shiny') return 'SHINY';
  if (egg.kind === 'special') return 'SPECIAL';
  if (egg.chuanwo === true) return 'CHUANWO';
  if (!LIST_BODY_MEDALS.includes(egg.body) || !LIST_VOICE_MEDALS.includes(egg.voice)) return 'MEDAL';
  if (egg.labelSource !== 'manual' && egg.labelSource !== 'system') return 'UNLABELED';
  if (!canCirculateEgg(egg) || (egg.location ?? 'bag') !== 'bag') return 'UNAVAILABLE';
  // 服务端同一个函数说不行，这里就不能说行（防御口径漂移）。
  if (listBlockedReason(egg) !== null) return 'UNAVAILABLE';
  return null;
}

/** 可交易 = 可以进集市 / 可以进批量挂出候选（价格稍后在上架时填）。 */
export function isTradableEgg(egg: WorkflowEgg): boolean {
  return tradableBlockedReason(egg) === null;
}

/**
 * 三分类（2026-12-18 统一口径）：
 * - listable：普通 + 非串窝 + 已标注（manual / system）+ 双奖牌 + 父母 + 可流通，能直接上架；
 * - labelable：普通 + 非串窝 + 可流通 + 在背包，但缺奖牌 / 缺父母 / 未标注（含系统标注不完整），标完就能上架；
 * - untradable：异色 / 首领 / 活动 / 特殊 / 串窝 / 不可流通，不可交易，不给上架入口。
 */
export type EggTradability = 'listable' | 'labelable' | 'untradable';

export function eggTradability(egg: WorkflowEgg): EggTradability {
  // 孵化中的蛋不可交易（即使已带完整标注），也不进待标注。
  if (egg.incubating === true) return 'untradable';
  if (egg.kind === 'shiny' || egg.kind === 'special' || egg.chuanwo === true) return 'untradable';
  if (!canCirculateEgg(egg) || (egg.location ?? 'bag') !== 'bag') return 'untradable';
  // 已经上架 = 已完成标注，不能再被当成待标注（用户 2026-12-09 验收）。
  if (egg.listed === true) return 'listable';
  if (tradableBlockedReason(egg) === 'UNAVAILABLE') return 'untradable';

  // 系统标注与手动标注同口径可信：完整（双奖牌 + 父母）即可上架，不再当「待标注」。
  // 与 `listBlockedReason` 允许 manual|system + 双奖牌对齐；缺奖牌 / 缺父母 / 未标注仍 labelable。
  if (isTradableEgg(egg) && isEggFullyAnnotated(egg)) return 'listable';
  // 系统标注不完整、缺奖牌、缺父母、未标注都还能靠手动标注救回来；特殊 / 串窝已在上面排除。
  return 'labelable';
}

export function isPendingLabelEgg(egg: WorkflowEgg): boolean {
  return egg.listed !== true && eggTradability(egg) === 'labelable';
}

export function tradableEggs(eggs: readonly WorkflowEgg[]): WorkflowEgg[] {
  return eggs.filter(isTradableEgg);
}

/** 可交易颗数；传 `accountId` 时只数这个账号的（页面断言与 selector 对比用）。 */
export function countTradable(eggs: readonly WorkflowEgg[], accountId?: string): number {
  return tradableEggs(eggs).filter((egg) => !accountId || egg.accountId === accountId).length;
}

/** 价格必须是 1~999 的整数（服务端 `PRICE_MIN`~`PRICE_MAX` 同一口径）。 */
export function isValidPrice(price: unknown): price is number {
  return (
    typeof price === 'number' &&
    Number.isInteger(price) &&
    price >= PRICE_MIN &&
    price <= PRICE_MAX
  );
}

/** 「为什么没在售」：可交易 + 价格齐全才是 `null`；价格缺省也算 UNPRICED（调用方要区分时先判 `isTradableEgg`）。 */
export function shelfBlockedReason(
  egg: WorkflowEgg,
  price: number | null | undefined,
): ShelfBlockedReason | null {
  const blocked = tradableBlockedReason(egg);
  if (blocked) return blocked;
  return isValidPrice(price) ? null : 'UNPRICED';
}

/** 已上架 = 可交易 + 已挂出 + 价格 1~999。无价格不进「已上架」。 */
export function isEggOnShelf(egg: WorkflowEgg, price: number | null | undefined): boolean {
  return egg.listed === true && shelfBlockedReason(egg, price) === null;
}

/** 本机 / 服务端市场价格里的蛋 id 集合（价格是「已上架」的必要条件）。 */
export function pricedEggIdsOf(prices: Readonly<Record<string, unknown>>): ReadonlySet<string> {
  return new Set(Object.keys(prices));
}

/** 用「已定价蛋 id 集合」判在售（我的页货架卡 / 换蛋页入口计数用，读不到具体价格时）。 */
export function isEggOnShelfIn(egg: WorkflowEgg, pricedEggIds: ReadonlySet<string>): boolean {
  return egg.listed === true && isTradableEgg(egg) && pricedEggIds.has(egg.id);
}

/** 本账号在售数：我的页货架卡与集市入口共用。 */
export function countOnShelf(
  eggs: readonly WorkflowEgg[],
  pricedEggIds: ReadonlySet<string>,
  accountId: string,
): number {
  return eggs.filter((egg) => egg.accountId === accountId && isEggOnShelfIn(egg, pricedEggIds)).length;
}
