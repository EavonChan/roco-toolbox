import { afterEach, expect, test, vi } from 'vitest';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { setEggListingsPort, syncEggListings } from './marketListings';
import { emptyMarketData, myListingRows } from './marketModel';

afterEach(() => setEggListingsPort(null));

test('服务端接口位未接：批量挂出只走本地，不报错', async () => {
  await expect(syncEggListings({ eggIds: ['e1'], listed: true })).resolves.toBe(false);
});

test('服务端接口位接上后：把蛋 id 与目标状态原样交给它', async () => {
  const sync = vi.fn().mockResolvedValue(undefined);
  setEggListingsPort({ sync });
  await expect(syncEggListings({ eggIds: ['e1', 'e2'], listed: true })).resolves.toBe(true);
  expect(sync).toHaveBeenCalledWith({ eggIds: ['e1', 'e2'], listed: true });
});

test('2026-12-09：syncEggListings 后 myListingRows 能看到刚上架的蛋（未定价也算）', async () => {
  const base: WorkflowEgg = {
    id: 'e1', accountId: 'me', gameAccountKey: 'uid:me', eggGameId: 3227,
    nature: '平和', body: '大块头', voice: '婉转声', kind: 'ordinary',
    status: 'available', location: 'bag', listed: false, labelSource: 'manual',
    provenance: 'external', confidence: 'manual',
  };
  let eggs: WorkflowEgg[] = [base];
  // 接口位把 listed:true 写回集市读取的那份蛋数据（服务端 list action 的本地等价）。
  setEggListingsPort({
    sync: async ({ eggIds, listed }) => {
      const ids = new Set(eggIds);
      eggs = eggs.map((egg) => ids.has(egg.id) ? { ...egg, listed } : egg);
    },
  });
  await syncEggListings({ eggIds: ['e1'], listed: true });
  const rows = myListingRows(emptyMarketData(), eggs, 'me');
  expect(rows.map((row) => row.egg.id)).toContain('e1');
  expect(rows[0].price).toBeUndefined();
});
