import { afterEach, expect, test, vi } from 'vitest';
import { setEggListingsPort, syncEggListings } from './marketListings';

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
