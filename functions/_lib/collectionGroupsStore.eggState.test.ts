// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { leaveCollectionGroup } from './collectionGroupsStore';
import { createGroupState, loadGroupState } from './eggGroupState';
import { createDemand } from '../../src/shared/eggMatching';
import {
  emptyEggWorkflow,
  type EggWorkflowState,
  type PublishedEggLine,
  type WorkflowEgg,
  type WorkflowTrade,
} from '../../src/shared/eggWorkflow';
import { asD1, openFullDb } from './market/testing/sqliteD1';

/**
 * 2026-12-18：退组清理原先用 SQL json_set/json_each 改 state_json（eggs/trades/demands/lines），
 * 现在改成 JS 变换 + group-state 子表写回，并与成员删除 / 锁清理保持同一事务。
 */

const NOW = Date.UTC(2026, 11, 18, 0, 0, 0);

const eggOf = (id: string, accountId = 'acc-seller', gameAccountKey = 'uid:100001', overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId,
  gameAccountKey,
  eggGameId: 3001,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  provenance: 'self-bred',
  confidence: 'manual',
  status: 'available',
  kind: 'ordinary',
  listed: false,
  location: 'bag',
  labelSource: 'manual',
  ...overrides,
});

const tradeOf = (id: string, demanderAccountId: string, overrides: Partial<WorkflowTrade> = {}): WorkflowTrade => ({
  id,
  groupId: 'g1',
  demandId: 'demand-1',
  supplierAccountId: 'acc-seller',
  demanderAccountId,
  give: eggOf('give'),
  receive: eggOf('receive', demanderAccountId, 'uid:200002'),
  type: 'spot',
  status: 'accepted',
  placed: false,
  createdAt: NOW,
  ...overrides,
});

const lineOf = (id: string, accountId: string): PublishedEggLine => ({
  id,
  accountId,
  eggGameId: 3001,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  gameAccountKey: accountId === 'acc-buyer' ? 'uid:200002' : 'uid:100001',
  motherId: 'm1',
  fatherId: 'f1',
});

const stateOf = (): EggWorkflowState => ({
  ...emptyEggWorkflow(),
  eggs: [
    eggOf('give', 'acc-seller', 'uid:100001', { status: 'reserved', listed: true }),
    eggOf('receive', 'acc-buyer', 'uid:200002', { status: 'reserved', listed: true }),
    eggOf('missing', 'acc-seller', 'uid:100001', { missingFromCapture: true }),
    eggOf('keep', 'acc-seller', 'uid:100001'),
  ],
  trades: [
    tradeOf('trade-1', 'acc-buyer'),
    tradeOf('trade-2', 'acc-buyer', { status: 'proposed' }),
    tradeOf('trade-3', 'acc-other', { status: 'proposed' }),
  ],
  demands: [
    createDemand({
      id: 'demand-buyer', groupId: 'g1', demanderAccountId: 'acc-buyer',
      eggGameId: 3001, natures: ['平和'], body: '大块头', voice: '婉转声', quantity: 1,
    }),
    createDemand({
      id: 'demand-other', groupId: 'g1', demanderAccountId: 'acc-other',
      eggGameId: 3001, natures: ['平和'], body: '大块头', voice: '婉转声', quantity: 1,
    }),
  ],
  lines: [lineOf('line-buyer', 'acc-buyer'), lineOf('line-seller', 'acc-seller')],
});

describe('退组清理：state 子表 + 成员 / 锁同一事务', () => {
  test('释放预留蛋、取消交易、撤需求、删产线、删成员与锁', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    await createGroupState(d1, { groupId: 'g1', state: stateOf(), now: NOW });
    db.prepare(
      `INSERT INTO egg_matching_locks (account_id, resource_id, group_id, trade_id, status)
       VALUES ('acc-seller', 'egg:give', 'g1', 'trade-1', 'reserved')`,
    ).run();
    db.prepare(
      `INSERT INTO egg_matching_locks (account_id, resource_id, group_id, trade_id, status)
       VALUES ('acc-seller', 'egg:x', 'g1', 'trade-2', 'reserved')`,
    ).run();
    db.prepare(
      `INSERT INTO egg_matching_parent_reservations
         (account_id, game_account_key, mother_id, father_id, green_parent_id, group_id, trade_id)
       VALUES ('acc-seller', 'uid:100001', 'm1', 'f1', NULL, 'g1', 'trade-1')`,
    ).run();

    await leaveCollectionGroup(d1, 'g1', 'acc-buyer');

    const loaded = await loadGroupState(d1, 'g1');
    expect(loaded).not.toBeNull();
    expect(loaded!.state.eggs.map((egg) => egg.id)).toEqual(['give', 'receive', 'keep']);
    expect(loaded!.state.eggs[0]).toMatchObject({ status: 'available', listed: false });
    expect(loaded!.state.eggs[1]).toMatchObject({ status: 'available', listed: false });
    expect(loaded!.state.trades.find((trade) => trade.id === 'trade-1')?.status).toBe('cancelled');
    expect(loaded!.state.trades.find((trade) => trade.id === 'trade-2')?.status).toBe('cancelled');
    expect(loaded!.state.trades.find((trade) => trade.id === 'trade-3')?.status).toBe('proposed');
    expect(loaded!.state.demands.find((demand) => demand.id === 'demand-buyer')?.status).toBe('withdrawn');
    expect(loaded!.state.demands.find((demand) => demand.id === 'demand-other')?.status).toBe('open');
    expect(loaded!.state.lines?.map((line) => line.id)).toEqual(['line-seller']);
    expect(loaded!.version).toBe(1);

    const meta = db.prepare("SELECT state_json FROM egg_matching_groups WHERE group_id = 'g1'").get() as { state_json: string };
    expect(JSON.parse(meta.state_json)).not.toHaveProperty('eggs');
    expect(Number((db.prepare("SELECT COUNT(*) AS n FROM egg_matching_locks WHERE group_id = 'g1'").get() as { n: number }).n)).toBe(0);
    expect(Number((db.prepare("SELECT COUNT(*) AS n FROM egg_matching_parent_reservations WHERE group_id = 'g1'").get() as { n: number }).n)).toBe(0);
    expect(Number((db.prepare("SELECT COUNT(*) AS n FROM mother_group_members WHERE group_id = 'g1' AND account_id = 'acc-buyer'").get() as { n: number }).n)).toBe(0);
    db.close();
  });

  test('未迁移到 egg-matching 的旧组仍能退组（不要求有 state 行）', async () => {
    const db = openFullDb();
    const d1 = asD1(db);
    db.prepare(
      `INSERT INTO mother_groups (id, owner_account_id, name, invite_hash, created_at)
       VALUES ('g2', 'acc-seller', '旧组', 'invite-g2', ?)`,
    ).run(NOW);
    db.prepare(
      `INSERT INTO mother_group_members (group_id, account_id, display_name, joined_at)
       VALUES ('g2', 'acc-seller', '卖家阿甲', ?), ('g2', 'acc-buyer', '买家阿乙', ?)`,
    ).run(NOW, NOW);
    await leaveCollectionGroup(d1, 'g2', 'acc-buyer');
    expect(Number((db.prepare("SELECT COUNT(*) AS n FROM mother_group_members WHERE group_id = 'g2' AND account_id = 'acc-buyer'").get() as { n: number }).n)).toBe(0);
    db.close();
  });
});
