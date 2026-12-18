/**
 * 鸡蛋换蛋小组状态存取层（2026-12-18，S31）。
 *
 * 为什么拆表：`egg_matching_groups.state_json` 原先是一整份 `EggWorkflowState`，
 * 2208 颗蛋占 1,224,265 B，D1 单行硬限 2,000,000 B。现在：
 * - `state_json` 只存轻量 meta（demands / trades / lines / birthLog / ...），不再有 `eggs`；
 * - 每颗蛋一行 `egg_matching_group_eggs(group_id, account_id, egg_id, ord, data_json)`；
 * - 本文件是所有读写 `state_json` / egg 子表的唯一入口，保留 `version` 乐观锁与 mutation_id 围栏。
 *
 * 并发语义：
 * - 写前读 version；meta UPDATE 带 `WHERE version = ?`，CAS 落空时整批不生效（子表语句用
 *   mutation_id 围栏），调用方按原来的 4 次上限重读重试。
 * - 子表按「旧/新状态 diff」只写变化的蛋；`ord` 保留原数组顺序，新蛋追加在末尾。
 * - 单行 `state_json` 与单颗蛋 data_json 都有 1,900,000 B 容量保护（保留 S32 的新上限口径）。
 */
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../src/shared/eggWorkflow';
import { EGG_STATE_MAX_BYTES, StockCapacityError } from './eggStateCapacity';
import { newId } from './util';

export const EGG_GROUP_STATE_MAX_BYTES = EGG_STATE_MAX_BYTES;
export const EGG_GROUP_STATE_SAVE_ATTEMPTS = 4;
/** 兼容旧命名：容量异常就是 S32 hotfix 的 StockCapacityError。 */
export { StockCapacityError as EggGroupStateCapacityError };

/** 子表写入语句分块：每块 50 颗，避免单条 JSON 参数过大。 */
const EGG_WRITE_CHUNK = 50;
/** IN 查询分块：D1 单条语句绑定参数上限 100。 */
const GROUP_ID_CHUNK = 90;

export interface EggGroupStateRecord {
  version: number;
  mutationId: string;
  updatedAt: number;
  state: EggWorkflowState;
  /**
   * eggRowKey(egg) → 写入前的原始 data_json + ord。
   * 写回时用快照做 diff：`applyEggAction` 会原地改 state.eggs，只有快照还保留旧值。
   */
  eggSnapshots: Map<string, EggRowSnapshot>;
}

export interface EggRowSnapshot {
  dataJson: string;
  ord: number;
}

interface MetaRow {
  group_id?: string;
  version: number;
  state_json: string;
  mutation_id: string | null;
  updated_at: number;
}

interface EggRow {
  group_id?: string;
  account_id: string;
  egg_id: string;
  ord: number;
  data_json: string;
}

export const eggRowKey = (egg: Pick<WorkflowEgg, 'accountId' | 'id'>): string =>
  JSON.stringify([egg.accountId, egg.id]);

const jsonBytes = (value: string): number => new TextEncoder().encode(value).byteLength;

const parseMeta = (raw: string): Partial<EggWorkflowState> => {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Partial<EggWorkflowState>
      : {};
  } catch {
    // 空 / 非法 state：按空 meta 读，不让一个坏行把整个小组锁死。
    return {};
  }
};

const parseEgg = (raw: string): WorkflowEgg | null => {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as WorkflowEgg
      : null;
  } catch {
    return null;
  }
};

/** meta 序列化：明确去掉 eggs，避免新写回时又把大数组塞回 state_json。 */
export function serializeEggStateMeta(state: EggWorkflowState): string {
  const meta: Record<string, unknown> = { ...state };
  delete meta.eggs;
  return JSON.stringify(meta);
}

function stateFromParsed(
  parsed: Partial<EggWorkflowState>,
  eggs: readonly WorkflowEgg[],
  withEggs: boolean,
): EggWorkflowState {
  // emptyEggWorkflow 兜住缺失的数组/对象字段（空 state 也能读）。
  return { ...emptyEggWorkflow(), ...parsed, eggs: withEggs ? [...eggs] : [] } as EggWorkflowState;
}

/** 旧结构：`state_json` 里还有 `$.eggs`（未迁移/回滚/恢复备份）。 */
const legacyEggsOf = (parsed: Partial<EggWorkflowState>): WorkflowEgg[] => {
  if (!Array.isArray(parsed.eggs)) return [];
  return parsed.eggs.filter((value): value is WorkflowEgg =>
    !!value && typeof value === 'object' && !Array.isArray(value));
};

/**
 * 把子表蛋和 meta 里的旧蛋合并成读到的 eggs。
 *
 * 关键（RV-124）：旧结构下 meta 的 `$.eggs` **没有子表行**，这些蛋的
 * `eggSnapshots` 必须为空 —— 保存时才会按「新蛋」全量 upsert 到子表；
 * 否则 plan 会把它们当成「已存在且未变」跳过，同时 meta 又被删掉 `$.eggs`，蛋就丢了。
 *
 * 如果子表已经有行（部分迁移/两边共存），以子表为准；meta 里多出来、子表没有的蛋
 * 也补进读取结果（无快照 → 下次保存会落子表），避免任何 `$.eggs` 残留被静默丢掉。
 */
const mergeLoadedEggs = (
  withEggs: boolean,
  childRowCount: number,
  childEggs: WorkflowEgg[],
  childSnapshots: Map<string, EggRowSnapshot>,
  legacyEggs: WorkflowEgg[],
): { eggs: WorkflowEgg[]; eggSnapshots: Map<string, EggRowSnapshot> } => {
  if (!withEggs) return { eggs: [], eggSnapshots: new Map() };
  if (legacyEggs.length === 0) return { eggs: childEggs, eggSnapshots: childSnapshots };
  if (childRowCount === 0) return { eggs: [...legacyEggs], eggSnapshots: new Map() };
  const eggs = [...childEggs];
  const seen = new Set(childSnapshots.keys());
  for (const egg of legacyEggs) {
    const key = eggRowKey(egg);
    if (seen.has(key)) continue;
    seen.add(key);
    eggs.push(egg);
  }
  return { eggs, eggSnapshots: childSnapshots };
};

const eggRowsToState = (rows: readonly EggRow[], withEggs: boolean): {
  eggs: WorkflowEgg[];
  eggSnapshots: Map<string, EggRowSnapshot>;
} => {
  const eggs: WorkflowEgg[] = [];
  const eggSnapshots = new Map<string, EggRowSnapshot>();
  if (!withEggs) return { eggs, eggSnapshots };
  for (const row of rows) {
    const egg = parseEgg(row.data_json);
    if (!egg) continue;
    eggs.push(egg);
    eggSnapshots.set(eggRowKey(egg), { dataJson: row.data_json, ord: row.ord });
  }
  return { eggs, eggSnapshots };
};

export interface LoadGroupStateOptions {
  /** false = 只读 meta（trades / demands / lines 等），不查子表；默认 true。 */
  includeEggs?: boolean;
}

export async function loadGroupState(
  db: D1Database,
  groupId: string,
  options: LoadGroupStateOptions = {},
): Promise<EggGroupStateRecord | null> {
  const row = await db
    .prepare('SELECT version, state_json, mutation_id, updated_at FROM egg_matching_groups WHERE group_id = ?')
    .bind(groupId)
    .first<MetaRow>();
  if (!row) return null;
  const withEggs = options.includeEggs !== false;
  let rows: EggRow[] = [];
  if (withEggs) {
    const result = await db
      .prepare(
        `SELECT account_id, egg_id, ord, data_json
           FROM egg_matching_group_eggs
          WHERE group_id = ?
          ORDER BY ord ASC, account_id ASC, egg_id ASC`,
      )
      .bind(groupId)
      .all<EggRow>();
    rows = result.results;
  }
  const { eggs: childEggs, eggSnapshots: childSnapshots } = eggRowsToState(rows, withEggs);
  const parsed = parseMeta(row.state_json);
  const merged = mergeLoadedEggs(
    withEggs,
    rows.length,
    childEggs,
    childSnapshots,
    legacyEggsOf(parsed),
  );
  const state = stateFromParsed(parsed, merged.eggs, withEggs);
  return {
    version: row.version,
    mutationId: row.mutation_id ?? '',
    updatedAt: row.updated_at,
    state,
    eggSnapshots: merged.eggSnapshots,
  };
}

/** 批量读（tick / claim 一次读多个小组）：meta 一条 SQL，蛋一条 SQL，避免 N+1。 */
export async function loadGroupStates(
  db: D1Database,
  groupIds?: readonly string[],
  options: LoadGroupStateOptions = {},
): Promise<Map<string, EggGroupStateRecord>> {
  const ids = groupIds ? [...new Set(groupIds)] : null;
  if (ids && ids.length === 0) return new Map();
  const withEggs = options.includeEggs !== false;
  const metaRows: MetaRow[] = [];
  const eggRows: EggRow[] = [];

  if (!ids) {
    const result = await db
      .prepare('SELECT group_id, version, state_json, mutation_id, updated_at FROM egg_matching_groups')
      .all<MetaRow>();
    metaRows.push(...result.results);
  } else {
    for (let index = 0; index < ids.length; index += GROUP_ID_CHUNK) {
      const chunk = ids.slice(index, index + GROUP_ID_CHUNK);
      const placeholders = chunk.map(() => '?').join(',');
      const result = await db
        .prepare(
          `SELECT group_id, version, state_json, mutation_id, updated_at
             FROM egg_matching_groups WHERE group_id IN (${placeholders})`,
        )
        .bind(...chunk)
        .all<MetaRow>();
      metaRows.push(...result.results);
    }
  }
  if (!metaRows.length) return new Map();

  if (withEggs) {
    if (!ids) {
      const result = await db
        .prepare(
          `SELECT group_id, account_id, egg_id, ord, data_json
             FROM egg_matching_group_eggs
            ORDER BY group_id ASC, ord ASC, account_id ASC, egg_id ASC`,
        )
        .all<EggRow>();
      eggRows.push(...result.results);
    } else {
      const foundIds = [...new Set(metaRows.map((row) => row.group_id ?? ''))].filter(Boolean);
      for (let index = 0; index < foundIds.length; index += GROUP_ID_CHUNK) {
        const chunk = foundIds.slice(index, index + GROUP_ID_CHUNK);
        const placeholders = chunk.map(() => '?').join(',');
        const result = await db
          .prepare(
            `SELECT group_id, account_id, egg_id, ord, data_json
               FROM egg_matching_group_eggs
              WHERE group_id IN (${placeholders})
              ORDER BY group_id ASC, ord ASC, account_id ASC, egg_id ASC`,
          )
          .bind(...chunk)
          .all<EggRow>();
        eggRows.push(...result.results);
      }
    }
  }

  const eggsByGroup = new Map<string, EggRow[]>();
  for (const row of eggRows) {
    const groupId = row.group_id ?? '';
    const list = eggsByGroup.get(groupId) ?? [];
    list.push(row);
    eggsByGroup.set(groupId, list);
  }
  const result = new Map<string, EggGroupStateRecord>();
  for (const row of metaRows) {
    const groupId = row.group_id ?? '';
    const groupRows = eggsByGroup.get(groupId) ?? [];
    const parsed = parseMeta(row.state_json);
    const withRows = eggRowsToState(groupRows, withEggs);
    const merged = mergeLoadedEggs(
      withEggs,
      groupRows.length,
      withRows.eggs,
      withRows.eggSnapshots,
      legacyEggsOf(parsed),
    );
    const state = stateFromParsed(parsed, merged.eggs, withEggs);
    result.set(groupId, {
      version: row.version,
      mutationId: row.mutation_id ?? '',
      updatedAt: row.updated_at,
      state,
      eggSnapshots: merged.eggSnapshots,
    });
  }
  return result;
}

interface EggUpsertRow {
  egg: WorkflowEgg;
  json: string;
  ord: number;
}

function eggUpsertStatements(
  db: D1Database,
  groupId: string,
  mutationId: string,
  rows: readonly EggUpsertRow[],
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  for (let index = 0; index < rows.length; index += EGG_WRITE_CHUNK) {
    const chunk = rows.slice(index, index + EGG_WRITE_CHUNK);
    const payload = chunk.map((row) => ({
      a: row.egg.accountId,
      i: row.egg.id,
      o: row.ord,
      d: row.json,
    }));
    statements.push(
      db
        .prepare(
          `INSERT INTO egg_matching_group_eggs (group_id, account_id, egg_id, ord, data_json)
           SELECT ?, json_extract(value, '$.a'), json_extract(value, '$.i'),
                  CAST(json_extract(value, '$.o') AS INTEGER), json_extract(value, '$.d')
             FROM json_each(?)
            WHERE EXISTS (SELECT 1 FROM egg_matching_groups WHERE group_id = ? AND mutation_id = ?)
           ON CONFLICT(group_id, account_id, egg_id) DO UPDATE SET
             ord = excluded.ord,
             data_json = excluded.data_json`,
        )
        .bind(groupId, JSON.stringify(payload), groupId, mutationId),
    );
  }
  return statements;
}

function eggDeleteStatements(
  db: D1Database,
  groupId: string,
  mutationId: string,
  keys: readonly { accountId: string; eggId: string }[],
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  for (let index = 0; index < keys.length; index += EGG_WRITE_CHUNK) {
    const chunk = keys.slice(index, index + EGG_WRITE_CHUNK);
    statements.push(
      db
        .prepare(
          `DELETE FROM egg_matching_group_eggs
            WHERE group_id = ?
              AND EXISTS (
                SELECT 1 FROM json_each(?) item
                 WHERE json_extract(item.value, '$.a') = egg_matching_group_eggs.account_id
                   AND json_extract(item.value, '$.i') = egg_matching_group_eggs.egg_id
              )
              AND EXISTS (SELECT 1 FROM egg_matching_groups WHERE group_id = ? AND mutation_id = ?)`,
        )
        .bind(
          groupId,
          JSON.stringify(chunk.map((key) => ({ a: key.accountId, i: key.eggId }))),
          groupId,
          mutationId,
        ),
    );
  }
  return statements;
}

export interface GroupStateSaveInput {
  groupId: string;
  expectedVersion: number;
  /** 上一次 load 的蛋快照（applyEggAction 会原地改 state.eggs，必须用快照做旧值）。 */
  previousSnapshots: ReadonlyMap<string, EggRowSnapshot>;
  nextState: EggWorkflowState;
  now: number;
  mutationId?: string;
  /** 传了就给 meta UPDATE 加成员校验（与原有写入口一致）。 */
  membershipAccountId?: string;
}

export interface GroupStateSavePlan {
  mutationId: string;
  version: number;
  metaBytes: number;
  statements: D1PreparedStatement[];
  upsertedEggs: number;
  deletedEggs: number;
}

/**
 * 生成一次状态写回的全部语句：第一条固定是 meta UPDATE（CAS），后面是蛋子表 diff。
 * 需要追加提醒 / 锁表语句的调用方拿 plan.mutationId 给附加语句做围栏。
 */
export function planGroupStateSave(
  db: D1Database,
  input: GroupStateSaveInput,
): GroupStateSavePlan {
  const metaJson = serializeEggStateMeta(input.nextState);
  const metaBytes = jsonBytes(metaJson);
  if (metaBytes > EGG_GROUP_STATE_MAX_BYTES) throw new StockCapacityError();

  const oldMap = new Map<string, { json: string; ord: number }>();
  for (const [key, snapshot] of input.previousSnapshots) {
    oldMap.set(key, { json: snapshot.dataJson, ord: snapshot.ord });
  }
  const nextRows: Array<{ egg: WorkflowEgg; key: string; json: string }> = [];
  const nextKeys: string[] = [];
  const nextMap = new Map<string, { egg: WorkflowEgg; key: string; json: string }>();
  for (const egg of input.nextState.eggs) {
    const json = JSON.stringify(egg);
    if (jsonBytes(json) > EGG_GROUP_STATE_MAX_BYTES) throw new StockCapacityError();
    const key = eggRowKey(egg);
    if (nextMap.has(key)) throw new Error('DUPLICATE_EGG_KEY');
    const row = { egg, key, json };
    nextRows.push(row);
    nextKeys.push(key);
    nextMap.set(key, row);
  }

  const oldOrder = [...oldMap.entries()]
    .sort((a, b) => a[1].ord - b[1].ord || a[0].localeCompare(b[0]))
    .map(([key]) => key);
  const oldKeysInNext = oldOrder.filter((key) => nextMap.has(key));
  const nextExistingKeys = nextKeys.filter((key) => oldMap.has(key));
  const orderPreserved = oldKeysInNext.length === nextExistingKeys.length
    && oldKeysInNext.every((key, index) => key === nextExistingKeys[index]);
  const existingOrds = nextExistingKeys.map((key) => oldMap.get(key)!.ord);
  let increasing = true;
  for (let index = 1; index < existingOrds.length; index += 1) {
    if (existingOrds[index] <= existingOrds[index - 1]) { increasing = false; break; }
  }
  const newKeys = nextKeys.filter((key) => !oldMap.has(key));
  const lastExistingIndex = nextKeys.reduce((last, key, index) => oldMap.has(key) ? index : last, -1);
  const firstNewIndex = nextKeys.findIndex((key) => !oldMap.has(key));
  const appendOnly = orderPreserved
    && increasing
    && (newKeys.length === 0 || firstNewIndex > lastExistingIndex);
  const maxOldOrd = Math.max(
    -1,
    ...[...oldMap.values()].map((item) => item.ord),
  );
  const nextOrds = new Map<string, number>();
  if (appendOnly) {
    for (const key of nextExistingKeys) nextOrds.set(key, oldMap.get(key)!.ord);
    let ord = maxOldOrd + 1;
    for (const key of newKeys) nextOrds.set(key, ord++);
  } else {
    nextKeys.forEach((key, index) => nextOrds.set(key, index));
  }

  const upserts: EggUpsertRow[] = [];
  for (const row of nextRows) {
    const old = oldMap.get(row.key);
    const ord = nextOrds.get(row.key) ?? 0;
    if (!old || old.json !== row.json || old.ord !== ord) {
      upserts.push({ egg: row.egg, json: row.json, ord });
    }
  }
  const deletes = oldOrder
    .filter((key) => !nextMap.has(key))
    .map((key) => {
      const [accountId, eggId] = JSON.parse(key) as [string, string];
      return { accountId, eggId };
    });

  const mutationId = input.mutationId ?? newId();
  const version = input.expectedVersion + 1;
  const metaSql = input.membershipAccountId === undefined
    ? `UPDATE egg_matching_groups
          SET state_json = ?, version = ?, mutation_id = ?, updated_at = ?
        WHERE group_id = ? AND version = ?`
    : `UPDATE egg_matching_groups
          SET state_json = ?, version = ?, mutation_id = ?, updated_at = ?
        WHERE group_id = ? AND version = ?
          AND EXISTS (SELECT 1 FROM mother_group_members WHERE group_id = ? AND account_id = ?)`;
  const metaStatement = input.membershipAccountId === undefined
    ? db.prepare(metaSql).bind(metaJson, version, mutationId, input.now, input.groupId, input.expectedVersion)
    : db.prepare(metaSql).bind(
      metaJson, version, mutationId, input.now, input.groupId, input.expectedVersion,
      input.groupId, input.membershipAccountId,
    );

  const statements: D1PreparedStatement[] = [metaStatement];
  statements.push(...eggUpsertStatements(db, input.groupId, mutationId, upserts));
  statements.push(...eggDeleteStatements(
    db,
    input.groupId,
    mutationId,
    deletes.map((item) => ({ accountId: item.accountId, eggId: item.eggId })),
  ));
  return {
    mutationId,
    version,
    metaBytes,
    statements,
    upsertedEggs: upserts.length,
    deletedEggs: deletes.length,
  };
}

export interface GroupStateSaveResult {
  saved: boolean;
  version: number;
  mutationId: string;
  metaBytes: number;
  upsertedEggs: number;
  deletedEggs: number;
}

export async function saveGroupState(
  db: D1Database,
  input: GroupStateSaveInput,
): Promise<GroupStateSaveResult> {
  const plan = planGroupStateSave(db, input);
  const result = await db.batch(plan.statements);
  return {
    saved: (result[0]?.meta.changes ?? 0) > 0,
    version: plan.version,
    mutationId: plan.mutationId,
    metaBytes: plan.metaBytes,
    upsertedEggs: plan.upsertedEggs,
    deletedEggs: plan.deletedEggs,
  };
}

export interface CreateGroupStateInput {
  groupId: string;
  state: EggWorkflowState;
  now: number;
  /** 传了才带 legacy revision 围栏（老换蛋表初始化用）。 */
  legacyRevision?: number;
  mutationId?: string;
}

/**
 * 初次建行（老收藏需求表迁移 / 测试）：带 mutation 围栏，冲突时不会写子表。
 * 返回 true = 真的插入了这一行。
 */
export async function createGroupState(
  db: D1Database,
  input: CreateGroupStateInput,
): Promise<boolean> {
  const metaJson = serializeEggStateMeta(input.state);
  if (jsonBytes(metaJson) > EGG_GROUP_STATE_MAX_BYTES) throw new StockCapacityError();
  const mutationId = input.mutationId ?? newId();
  const insert = input.legacyRevision === undefined
    ? db
      .prepare(
        `INSERT INTO egg_matching_groups (group_id, state_json, mutation_id, updated_at)
         VALUES (?, ?, ?, ?) ON CONFLICT(group_id) DO NOTHING`,
      )
      .bind(input.groupId, metaJson, mutationId, input.now)
    : db
      .prepare(
        `INSERT INTO egg_matching_groups (group_id, state_json, mutation_id, updated_at)
         SELECT ?, ?, ?, ?
          WHERE COALESCE((SELECT revision FROM egg_matching_legacy_revisions WHERE group_id = ?), 0) = ?
         ON CONFLICT(group_id) DO NOTHING`,
      )
      .bind(input.groupId, metaJson, mutationId, input.now, input.groupId, input.legacyRevision);

  const statements: D1PreparedStatement[] = [insert];
  const rows: EggUpsertRow[] = [];
  for (const egg of input.state.eggs) {
    const json = JSON.stringify(egg);
    if (jsonBytes(json) > EGG_GROUP_STATE_MAX_BYTES) throw new StockCapacityError();
    rows.push({ egg, json, ord: rows.length });
  }
  statements.push(...eggUpsertStatements(db, input.groupId, mutationId, rows));
  const result = await db.batch(statements);
  return (result[0]?.meta.changes ?? 0) > 0;
}
