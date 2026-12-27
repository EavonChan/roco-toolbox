// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { activePatrolTasks } from './eggPatrolStore';
import { reminderCurrent, type ReminderPayload } from './eggReminders';
import { exchangeNotificationCurrent, type ExchangeNotificationPayload } from './eggExchangeNotifications';
import { createGroupState } from './eggGroupState';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg, type WorkflowTrade } from '../../src/shared/eggWorkflow';
import { asD1, openFullDb, type SqliteDatabase } from './market/testing/sqliteD1';

/**
 * 2026-12-18 拆表后，依赖小组状态的提醒 / 换蛋通知 / 巡查任务仍从统一存取层读取：
 * - activePatrolTasks 只读 meta（trades），不拉 2208 行蛋；
 * - reminderCurrent 只读 meta，缺 gameAccountKey 时按单颗蛋点查；
 * - exchangeNotificationCurrent 只读 trades。
 */

function recordingD1(db: SqliteDatabase): { d1: D1Database; queries: string[] } {
  const base = asD1(db);
  const queries: string[] = [];
  const d1 = {
    prepare(sql: string) {
      queries.push(sql);
      return base.prepare(sql);
    },
    batch: base.batch.bind(base),
    exec: base.exec.bind(base),
  } as unknown as D1Database;
  return { d1, queries };
}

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

const tradeOf = (overrides: Partial<WorkflowTrade> = {}): WorkflowTrade => ({
  id: 'trade-1',
  groupId: 'g1',
  demandId: 'demand-1',
  supplierAccountId: 'acc-seller',
  demanderAccountId: 'acc-buyer',
  give: eggOf('give'),
  receive: eggOf('receive', 'acc-buyer', 'uid:200002'),
  type: 'spot',
  status: 'accepted',
  placed: false,
  createdAt: NOW,
  ...overrides,
});

const stateWith = (overrides: Partial<EggWorkflowState> = {}): EggWorkflowState => ({
  ...emptyEggWorkflow(),
  ...overrides,
});

describe('巡查任务 / 提醒 / 换蛋通知', () => {
  test('activePatrolTasks 从 meta 的 trades 生成任务，不依赖 state_json 里的 eggs', async () => {
    const db = openFullDb();
    const trade = tradeOf({
      line: {
        eggGameId: 3001, nature: '平和', body: '大块头', voice: '婉转声',
        gameAccountKey: 'uid:100001', motherId: 'm1', fatherId: 'f1',
      },
    });
    await createGroupState(asD1(db), { groupId: 'g1', state: stateWith({ trades: [trade] }), now: NOW });
    const tasks = await activePatrolTasks(asD1(db), ['g1']);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      groupId: 'g1', tradeId: 'trade-1', side: 'give', uid: '100001',
      producerAccountId: 'acc-seller', recipientAccountId: 'acc-buyer',
      eggGameId: 3001, bindingVersion: 'binding-1',
    });
    db.close();
  });

  test('reminderCurrent 通过子表 egg 找到目标 UID，并能正确判失效', async () => {
    const db = openFullDb();
    const trade = tradeOf({ reminderAt: NOW, reminderBy: 'acc-buyer' });
    await createGroupState(asD1(db), {
      groupId: 'g1',
      state: stateWith({ eggs: [eggOf('give')], trades: [trade] }),
      now: NOW,
    });
    const payload: ReminderPayload = {
      kind: 'reminder',
      uid: '100001',
      uids: ['100001'],
      eggName: '精灵',
      recipientName: '',
      requesterName: '买家',
      requesterAccountId: 'acc-buyer',
      targetAccountId: 'acc-seller',
      reminderAt: NOW,
      message: '',
    };
    expect(await reminderCurrent(asD1(db), 'g1', 'trade-1', payload)).toBe(true);
    expect(await reminderCurrent(asD1(db), 'g1', 'trade-1', { ...payload, uids: ['999999'] })).toBe(false);
    db.close();
  });

  test('reminderCurrent 不批量拉全组蛋，只在缺 gameAccountKey 时按单颗蛋点查', async () => {
    const db = openFullDb();
    const trade = tradeOf({ reminderAt: NOW, reminderBy: 'acc-buyer' });
    await createGroupState(asD1(db), {
      groupId: 'g1',
      state: stateWith({ eggs: [eggOf('give'), eggOf('other', 'acc-seller', 'uid:100001')], trades: [trade] }),
      now: NOW,
    });
    const payload: ReminderPayload = {
      kind: 'reminder',
      uid: '100001',
      uids: ['100001'],
      eggName: '精灵',
      recipientName: '',
      requesterName: '买家',
      requesterAccountId: 'acc-buyer',
      targetAccountId: 'acc-seller',
      reminderAt: NOW,
      message: '',
    };
    const { d1, queries } = recordingD1(db);
    expect(await reminderCurrent(d1, 'g1', 'trade-1', payload)).toBe(true);
    const eggQueries = queries.filter((sql) => sql.includes('egg_matching_group_eggs'));
    expect(eggQueries).toEqual([
      'SELECT data_json FROM egg_matching_group_eggs WHERE group_id=? AND account_id=? AND egg_id=?',
    ]);
    db.close();
  });

  test('reminderCurrent 的 trade.line 已带 gameAccountKey 时不点查蛋表', async () => {
    const db = openFullDb();
    const trade = tradeOf({
      reminderAt: NOW,
      reminderBy: 'acc-buyer',
      line: {
        eggGameId: 3001, nature: '平和', body: '大块头', voice: '婉转声',
        gameAccountKey: 'uid:100001', motherId: 'm1', fatherId: 'f1',
      },
    });
    await createGroupState(asD1(db), {
      groupId: 'g1',
      state: stateWith({ eggs: [eggOf('give')], trades: [trade] }),
      now: NOW,
    });
    const payload: ReminderPayload = {
      kind: 'reminder',
      uid: '100001',
      uids: ['100001'],
      eggName: '精灵',
      recipientName: '',
      requesterName: '买家',
      requesterAccountId: 'acc-buyer',
      targetAccountId: 'acc-seller',
      reminderAt: NOW,
      message: '',
    };
    const { d1, queries } = recordingD1(db);
    expect(await reminderCurrent(d1, 'g1', 'trade-1', payload)).toBe(true);
    expect(queries.some((sql) => sql.includes('egg_matching_group_eggs'))).toBe(false);
    db.close();
  });

  test('exchangeNotificationCurrent 从 meta 的 trades 判断通知是否仍有效', async () => {
    const db = openFullDb();
    await createGroupState(asD1(db), { groupId: 'g1', state: stateWith({ trades: [tradeOf()] }), now: NOW });
    const payload: ExchangeNotificationPayload = {
      kind: 'exchange',
      event: 'accepted',
      groupId: 'g1',
      groupName: '测试群',
      tradeId: 'trade-1',
      uid: '100001',
      uids: ['100001'],
      actorAccountId: 'acc-buyer',
      targetAccountId: 'acc-seller',
      actorName: '买家',
      targetName: '卖家',
      eggName: '精灵',
      nature: '平和',
      message: '',
      createdAt: NOW,
    };
    expect(await exchangeNotificationCurrent(asD1(db), 'g1', 'trade-1', payload)).toBe(true);
    expect(await exchangeNotificationCurrent(asD1(db), 'g1', 'trade-1', { ...payload, event: 'completed' })).toBe(false);
    db.close();
  });
});
