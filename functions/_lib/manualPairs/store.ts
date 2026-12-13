/**
 * 手动配对服务端存储层（2026-12-13，S31）。
 *
 * 口径见 `docs/方案/手动配对同步-服务端-2026-12-13.md`：
 * - 一个登录账号 + 一个角色（`game_account_key`，uid:<正整数>）+ 一个蛋物种（`egg_game_id`）只保留一行；
 * - 同一 scope 再 PUT = 覆盖母本 / 种公；已软删的行再 PUT = 原行复活（id / created_at 不变）；
 * - 删除写 `deleted_at`（tombstone），`includeDeleted` 时返回，供别的设备同步「这条已删」；
 * - 服务端只存 petId，不校验性别 / 蛋组 / 物种（它没有精灵池），这些由前端提交前保证；
 * - 冲突策略：同一 scope 后写覆盖先写（last-write-wins），不做字段级合并。
 */
import { isCanonicalMotherAccountKey } from '../../../src/shared/motherGroups';
import { newId } from '../util';

export const MANUAL_PAIR_PET_ID_MAX = 128;
export const MANUAL_PAIR_MAX_ROWS = 500;

export type ManualPairErrorCode =
  | 'UNAUTHENTICATED'
  | 'INVALID_INPUT'
  | 'PAIR_NOT_FOUND'
  | 'NOT_PAIR_OWNER'
  | 'NOT_FOUND';

export class ManualPairError extends Error {
  constructor(
    readonly code: ManualPairErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ManualPairError';
  }
}

export interface ManualPairView {
  id: string;
  gameAccountKey: string;
  eggGameId: number;
  motherPetId: string;
  fatherPetId: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

interface ManualPairRow {
  id: string;
  account_id: string;
  game_account_key: string;
  egg_game_id: number;
  mother_pet_id: string;
  father_pet_id: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

const SELECT_COLUMNS = `id, account_id, game_account_key, egg_game_id, mother_pet_id,
       father_pet_id, created_at, updated_at, deleted_at`;

const toView = (row: ManualPairRow): ManualPairView => ({
  id: row.id,
  gameAccountKey: row.game_account_key,
  eggGameId: row.egg_game_id,
  motherPetId: row.mother_pet_id,
  fatherPetId: row.father_pet_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  deletedAt: row.deleted_at,
});

function assertGameAccountKey(value: unknown): string {
  if (!isCanonicalMotherAccountKey(value)) {
    throw new ManualPairError('INVALID_INPUT', 'gameAccountKey 必须是 uid:<正整数>');
  }
  return value;
}

function assertEggGameId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new ManualPairError('INVALID_INPUT', 'eggGameId 必须是正整数');
  }
  return value;
}

function assertPetId(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new ManualPairError('INVALID_INPUT', `${field} 必须是字符串`);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MANUAL_PAIR_PET_ID_MAX || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new ManualPairError('INVALID_INPUT', `${field} 无效`);
  }
  return trimmed;
}

function assertPairId(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ManualPairError('INVALID_INPUT', 'pairId 无效');
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) {
    throw new ManualPairError('INVALID_INPUT', 'pairId 无效');
  }
  return trimmed;
}

async function readRow(db: D1Database, pairId: string): Promise<ManualPairRow | null> {
  return db
    .prepare(`SELECT ${SELECT_COLUMNS} FROM manual_pairs WHERE id = ?`)
    .bind(pairId)
    .first<ManualPairRow>();
}

export interface UpsertManualPairInput {
  /** 从登录令牌解析，不接受客户端传。 */
  accountId: string;
  gameAccountKey: string;
  eggGameId: number;
  motherPetId: string;
  fatherPetId: string;
  now?: number;
}

/**
 * 写入 / 覆盖 / 复活一条手动配对。
 *
 * 用单条 `INSERT ... ON CONFLICT ... DO UPDATE` 保证「一个 scope 一行」：
 * - 内容完全相同且未删除：保留原 updated_at（重复 PUT 不制造同步噪音）；
 * - 已删除后重新确认：清空 deleted_at，id / created_at 不变。
 */
export async function upsertManualPair(
  db: D1Database,
  input: UpsertManualPairInput,
): Promise<ManualPairView> {
  const gameAccountKey = assertGameAccountKey(input.gameAccountKey);
  const eggGameId = assertEggGameId(input.eggGameId);
  const motherPetId = assertPetId(input.motherPetId, 'motherPetId');
  const fatherPetId = assertPetId(input.fatherPetId, 'fatherPetId');
  if (motherPetId === fatherPetId) {
    throw new ManualPairError('INVALID_INPUT', '父母不能是同一只');
  }
  const now = input.now ?? Date.now();
  await db
    .prepare(
      `INSERT INTO manual_pairs
         (id, account_id, game_account_key, egg_game_id, mother_pet_id, father_pet_id,
          created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
       ON CONFLICT(account_id, game_account_key, egg_game_id) DO UPDATE SET
         mother_pet_id = excluded.mother_pet_id,
         father_pet_id = excluded.father_pet_id,
         updated_at = CASE
           WHEN manual_pairs.mother_pet_id = excluded.mother_pet_id
            AND manual_pairs.father_pet_id = excluded.father_pet_id
            AND manual_pairs.deleted_at IS NULL
           THEN manual_pairs.updated_at
           ELSE excluded.updated_at
         END,
         deleted_at = NULL`,
    )
    .bind(newId(), input.accountId, gameAccountKey, eggGameId, motherPetId, fatherPetId, now, now)
    .run();
  const row = await db
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM manual_pairs
        WHERE account_id = ? AND game_account_key = ? AND egg_game_id = ?`,
    )
    .bind(input.accountId, gameAccountKey, eggGameId)
    .first<ManualPairRow>();
  if (!row) throw new Error('manual pair upsert returned no row');
  return toView(row);
}

export interface ListManualPairsOptions {
  gameAccountKey?: string;
  eggGameId?: number;
  /** true = 连 tombstone 一起返回（跨设备全量同步用）。 */
  includeDeleted?: boolean;
}

/** 当前账号的手动配对；可按角色 / 物种过滤；默认不返回 tombstone。 */
export async function listManualPairs(
  db: D1Database,
  accountId: string,
  options: ListManualPairsOptions = {},
): Promise<ManualPairView[]> {
  const where = ['account_id = ?'];
  const params: unknown[] = [accountId];
  if (options.gameAccountKey !== undefined) {
    where.push('game_account_key = ?');
    params.push(assertGameAccountKey(options.gameAccountKey));
  }
  if (options.eggGameId !== undefined) {
    where.push('egg_game_id = ?');
    params.push(assertEggGameId(options.eggGameId));
  }
  if (!options.includeDeleted) where.push('deleted_at IS NULL');
  const { results } = await db
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM manual_pairs
        WHERE ${where.join(' AND ')}
        ORDER BY updated_at DESC, id DESC
        LIMIT ?`,
    )
    .bind(...params, MANUAL_PAIR_MAX_ROWS)
    .all<ManualPairRow>();
  return results.map(toView);
}

/** 软删：只能删自己账号的行；重复删除返回当前 tombstone（时间不变）。 */
export async function deleteManualPair(
  db: D1Database,
  accountId: string,
  pairId: string,
  now = Date.now(),
): Promise<ManualPairView> {
  const id = assertPairId(pairId);
  const row = await readRow(db, id);
  if (!row) throw new ManualPairError('PAIR_NOT_FOUND', '手动配对不存在');
  if (row.account_id !== accountId) {
    throw new ManualPairError('NOT_PAIR_OWNER', '只能删除自己的手动配对');
  }
  if (row.deleted_at != null) return toView(row);

  await db
    .prepare(
      `UPDATE manual_pairs
          SET deleted_at = ?, updated_at = ?
        WHERE id = ? AND account_id = ? AND deleted_at IS NULL`,
    )
    .bind(now, now, id, accountId)
    .run();
  const finalRow = await readRow(db, id);
  if (!finalRow) throw new ManualPairError('PAIR_NOT_FOUND', '手动配对不存在');
  return toView(finalRow);
}
