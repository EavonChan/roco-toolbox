/**
 * 小组蛋仓单行 `egg_matching_groups.state_json` 的安全上限（2026-12-18 线上 hotfix）。
 *
 * 依据：D1 单行硬限 2,000,000 字节（超过会直接写入失败），这里留 100KB 余量；
 * 原 1,500,000 上限下主群 2208 颗蛋的 state_json 已达 1,499,267 字节，
 * 合并 4 颗蛋（1,502,107 字节）就抛 STATE_CAPACITY，导致 `/api/egg-bot/ingest` 500。
 *
 * `eggPatrolStock`（机器人 ingest / tick）与 `eggMatching`（用户端写状态）共用同一个
 * 上限，避免一边放宽到 1.9MB 后另一边仍按旧 1.5MB 拒绝写入。
 * 长期治理（归档/拆表）不在本次 hotfix 范围内。
 */
export const EGG_STATE_MAX_BYTES = 1_900_000;

/** 机器人桥接返回 `ok:false, code:'stock-full'` 时的可读文案（机器人侧原文展示）。 */
export const EGG_STATE_FULL_ERROR = '蛋仓数据已满，请联系管理员清理';

/** 写 state_json 撞上限时的专用异常：调用方转成 200 + `stock-full`，不再裸抛成 500。 */
export class StockCapacityError extends Error {
  readonly code = 'stock-full' as const;

  constructor() {
    super(EGG_STATE_FULL_ERROR);
    this.name = 'StockCapacityError';
  }
}
