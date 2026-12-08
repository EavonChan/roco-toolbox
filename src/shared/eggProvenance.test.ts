import { expect, test } from 'vitest';
import { emptyEggWorkflow } from './eggWorkflow';
import { applyEggAction } from './eggWorkflow';

const sync = (state: ReturnType<typeof emptyEggWorkflow>, provenance: 'self-bred' | 'external', at: number) =>
  applyEggAction(state, 'g', 'a', {
    type: 'stock-sync',
    gameAccountKey: 'uid:1',
    capturedAt: at,
    complete: true,
    eggs: [{
      id: 'e', eggGameId: 3227, nature: '固执', body: '', voice: '', kind: 'ordinary',
      gameAccountKey: 'uid:1', provenance,
    }],
  }, at);

test('已认领的 self-bred 不会被后续采集的 external 覆盖', () => {
  const claimed = sync(emptyEggWorkflow(), 'self-bred', 1);
  expect(claimed.eggs[0].provenance).toBe('self-bred');
  const captured = sync(claimed, 'external', 2);
  expect(captured.eggs[0].provenance).toBe('self-bred');
});
