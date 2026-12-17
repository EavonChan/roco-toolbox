// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { asD1 } from '../testing/sqliteD1';
import {
  ManualPairError,
  deleteManualPair,
  listManualPairs,
  upsertManualPair,
  type UpsertManualPairInput,
} from './store';
import { FULL_SCHEMA_SQL, MANUAL_PAIRS_MIGRATION_SQL, openManualPairsDb, openSchemaDb } from './testing/sqliteD1';

/**
 * 手动配对服务端（2026-12-13）：
 * 用真 SQLite 跑 migration + store，覆盖「一个 scope 一行」、覆盖 / 复活、软删 tombstone、
 * 跨账号隔离、非法输入、账号级联删除。
 */

const NOW = Date.UTC(2026, 11, 13, 10, 0, 0);
const SECOND = 1_000;

const pairInput = (overrides: Partial<UpsertManualPairInput> = {}): UpsertManualPairInput => ({
  accountId: 'acc-a',
  gameAccountKey: 'uid:100001',
  eggGameId: 3005,
  motherPetId: 'capture_100001_11',
  fatherPetId: 'capture_100001_22',
  now: NOW,
  ...overrides,
});

const errorCode = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return 'OK';
  } catch (error) {
    return error instanceof ManualPairError ? error.code : `UNEXPECTED:${String(error)}`;
  }
};

const countRows = (db: ReturnType<typeof openManualPairsDb>): number =>
  Number(db.prepare('SELECT COUNT(*) AS n FROM manual_pairs').get()?.n ?? 0);

const blockOf = (sql: string): string => {
  const startMarker = '-- >>> manual-pairs (2026-12-13)';
  const endMarker = '-- <<< manual-pairs (2026-12-13)';
  const normalized = sql.replace(/\r\n/g, '\n');
  const start = normalized.indexOf(startMarker);
  const end = normalized.indexOf(endMarker);
  if (start < 0 || end < 0 || end < start) throw new Error('manual-pairs 区块缺失');
  return normalized.slice(start, end + endMarker.length);
};

describe('migration / schema', () => {
  test('migration 可重复执行，建出 manual_pairs 与两个索引', () => {
    const db = openManualPairsDb();
    expect(() => db.exec(MANUAL_PAIRS_MIGRATION_SQL)).not.toThrow();
    expect(() => db.exec(MANUAL_PAIRS_MIGRATION_SQL)).not.toThrow();
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'index') ORDER BY name")
      .all()
      .map((row) => String(row.name));
    expect(names).toEqual(
      expect.arrayContaining([
        'manual_pairs',
        'uniq_manual_pairs_scope',
        'idx_manual_pairs_account_updated',
      ]),
    );
    db.close();
  });

  test('schema.sql 的 manual-pairs 区块与 migration 逐字一致', () => {
    expect(blockOf(FULL_SCHEMA_SQL)).toBe(blockOf(MANUAL_PAIRS_MIGRATION_SQL));
  });

  test('新建库跑 schema.sql 后也能写 manual_pairs', () => {
    const db = openSchemaDb();
    db.prepare(
      `INSERT INTO manual_pairs
         (id, account_id, game_account_key, egg_game_id, mother_pet_id, father_pet_id,
          created_at, updated_at, deleted_at)
       VALUES ('schema-pair', 'acc-a', 'uid:100001', 3005, 'm1', 'f1', ?, ?, NULL)`,
    ).run(NOW, NOW);
    const row = db.prepare("SELECT id FROM manual_pairs WHERE id = 'schema-pair'").get();
    expect(row?.id).toBe('schema-pair');
    db.close();
  });
});

describe('写入 / 覆盖 / 复活', () => {
  test('首次 PUT 新建一行，字段齐全、deletedAt 为空', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const pair = await upsertManualPair(d1, pairInput());

    expect(pair).toMatchObject({
      gameAccountKey: 'uid:100001',
      eggGameId: 3005,
      motherPetId: 'capture_100001_11',
      fatherPetId: 'capture_100001_22',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    });
    expect(typeof pair.id).toBe('string');
    expect(pair.id.length).toBeGreaterThan(10);
    expect(await listManualPairs(d1, 'acc-a')).toEqual([pair]);
    db.close();
  });

  test('同一 scope 内容相同重复 PUT：同一行、id / createdAt / updatedAt 都不变', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const first = await upsertManualPair(d1, pairInput());
    const again = await upsertManualPair(d1, pairInput({ now: NOW + SECOND }));

    expect(again.id).toBe(first.id);
    expect(again.createdAt).toBe(NOW);
    expect(again.updatedAt).toBe(NOW);
    expect(countRows(db)).toBe(1);
    expect(await listManualPairs(d1, 'acc-a')).toHaveLength(1);
    db.close();
  });

  test('同一 scope 改父母：同 id / createdAt，updatedAt 变', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const first = await upsertManualPair(d1, pairInput());
    const changed = await upsertManualPair(
      d1,
      pairInput({ fatherPetId: 'capture_100001_99', now: NOW + SECOND }),
    );

    expect(changed.id).toBe(first.id);
    expect(changed.createdAt).toBe(NOW);
    expect(changed.updatedAt).toBe(NOW + SECOND);
    expect(changed.fatherPetId).toBe('capture_100001_99');
    expect(countRows(db)).toBe(1);
    db.close();
  });

  test('不同角色 / 物种 / 账号各自独立，互不覆盖', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    await upsertManualPair(d1, pairInput());
    await upsertManualPair(d1, pairInput({ gameAccountKey: 'uid:200002' }));
    await upsertManualPair(d1, pairInput({ eggGameId: 3999 }));
    await upsertManualPair(d1, pairInput({ accountId: 'acc-b' }));

    expect(await listManualPairs(d1, 'acc-a')).toHaveLength(3);
    expect(await listManualPairs(d1, 'acc-b')).toHaveLength(1);
    expect(countRows(db)).toBe(4);
    db.close();
  });

  test('列表可按角色 / 物种过滤，并按 updatedAt 倒序', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const role1 = await upsertManualPair(d1, pairInput());
    await upsertManualPair(d1, pairInput({ eggGameId: 3999, now: NOW + SECOND }));
    await upsertManualPair(
      d1,
      pairInput({ gameAccountKey: 'uid:200002', eggGameId: 3999, now: NOW + 2 * SECOND }),
    );

    expect((await listManualPairs(d1, 'acc-a', { gameAccountKey: 'uid:100001' })).map((p) => p.eggGameId))
      .toEqual([3999, 3005]);
    expect((await listManualPairs(d1, 'acc-a', { eggGameId: 3999 })).map((p) => p.gameAccountKey))
      .toEqual(['uid:200002', 'uid:100001']);
    expect(await listManualPairs(d1, 'acc-a', { gameAccountKey: 'uid:200002', eggGameId: 3005 })).toEqual([]);
    expect(await listManualPairs(d1, 'acc-a', { gameAccountKey: 'uid:100001', eggGameId: 3005 }))
      .toEqual([role1]);
    db.close();
  });

  test('唯一索引兜底：直接插第二条同 scope 会被数据库拒绝', async () => {
    const db = openManualPairsDb();
    await upsertManualPair(asD1(db), pairInput());
    expect(() =>
      db.prepare(
        `INSERT INTO manual_pairs
           (id, account_id, game_account_key, egg_game_id, mother_pet_id, father_pet_id,
            created_at, updated_at, deleted_at)
         VALUES ('dup', 'acc-a', 'uid:100001', 3005, 'm2', 'f2', ?, ?, NULL)`,
      ).run(NOW, NOW),
    ).toThrow(/UNIQUE constraint failed/i);
    db.close();
  });

  test('非法输入返回 INVALID_INPUT，且不落库', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const cases: Array<[string, Partial<UpsertManualPairInput>]> = [
      ['角色不是 uid:<正整数>', { gameAccountKey: '2987777' }],
      ['角色为 uid:0', { gameAccountKey: 'uid:0' }],
      ['物种为 0', { eggGameId: 0 }],
      ['物种不是整数', { eggGameId: 1.5 }],
      ['物种是字符串', { eggGameId: '3005' as unknown as number }],
      ['母本为空', { motherPetId: '   ' }],
      ['母本超 128 字', { motherPetId: 'm'.repeat(129) }],
      ['父本含控制字符', { fatherPetId: 'f\u0001' }],
      ['父母同一只', { fatherPetId: 'capture_100001_11' }],
    ];
    for (const [name, overrides] of cases) {
      expect(await errorCode(upsertManualPair(d1, pairInput(overrides))), name).toBe('INVALID_INPUT');
    }
    expect(countRows(db)).toBe(0);
    db.close();
  });
});

describe('软删 / tombstone / 跨账号', () => {
  test('DELETE 软删：默认列表隐藏，includeDeleted 可见', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const pair = await upsertManualPair(d1, pairInput());
    const deleted = await deleteManualPair(d1, 'acc-a', pair.id, NOW + SECOND);

    expect(deleted.id).toBe(pair.id);
    expect(deleted.deletedAt).toBe(NOW + SECOND);
    expect(deleted.updatedAt).toBe(NOW + SECOND);
    expect(await listManualPairs(d1, 'acc-a')).toEqual([]);
    expect(await listManualPairs(d1, 'acc-a', { includeDeleted: true })).toEqual([deleted]);
    db.close();
  });

  test('重复 DELETE 幂等：200 语义，deletedAt / updatedAt 不变', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const pair = await upsertManualPair(d1, pairInput());
    const first = await deleteManualPair(d1, 'acc-a', pair.id, NOW + SECOND);
    const again = await deleteManualPair(d1, 'acc-a', pair.id, NOW + 5 * SECOND);

    expect(again).toEqual(first);
    expect(again.deletedAt).toBe(NOW + SECOND);
    expect(again.updatedAt).toBe(NOW + SECOND);
    db.close();
  });

  test('删除后再 PUT：原行复活，id / createdAt 不变，deletedAt 清空', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const first = await upsertManualPair(d1, pairInput());
    await deleteManualPair(d1, 'acc-a', first.id, NOW + SECOND);
    const revived = await upsertManualPair(
      d1,
      pairInput({ motherPetId: 'capture_100001_33', now: NOW + 2 * SECOND }),
    );

    expect(revived.id).toBe(first.id);
    expect(revived.createdAt).toBe(NOW);
    expect(revived.updatedAt).toBe(NOW + 2 * SECOND);
    expect(revived.deletedAt).toBeNull();
    expect(revived.motherPetId).toBe('capture_100001_33');
    expect(countRows(db)).toBe(1);
    expect(await listManualPairs(d1, 'acc-a')).toEqual([revived]);
    db.close();
  });

  test('跨账号隔离：A 看不到 B 的行', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    await upsertManualPair(d1, pairInput({ accountId: 'acc-b' }));
    expect(await listManualPairs(d1, 'acc-a')).toEqual([]);
    expect(await listManualPairs(d1, 'acc-b')).toHaveLength(1);
    db.close();
  });

  test('删别人的行：NOT_PAIR_OWNER，且行还在', async () => {
    const db = openManualPairsDb();
    const d1 = asD1(db);
    const pair = await upsertManualPair(d1, pairInput({ accountId: 'acc-b' }));
    expect(await errorCode(deleteManualPair(d1, 'acc-a', pair.id))).toBe('NOT_PAIR_OWNER');
    expect(await listManualPairs(d1, 'acc-b')).toHaveLength(1);
    db.close();
  });

  test('删不存在的 id：PAIR_NOT_FOUND', async () => {
    const db = openManualPairsDb();
    expect(await errorCode(deleteManualPair(asD1(db), 'acc-a', 'missing-id'))).toBe('PAIR_NOT_FOUND');
    db.close();
  });

  test('账号删除时 manual_pairs 级联清掉', async () => {
    const db = openManualPairsDb();
    await upsertManualPair(asD1(db), pairInput());
    expect(countRows(db)).toBe(1);
    db.prepare('DELETE FROM accounts WHERE id = ?').run('acc-a');
    expect(countRows(db)).toBe(0);
    db.close();
  });
});
