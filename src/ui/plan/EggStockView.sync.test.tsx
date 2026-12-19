import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { emptyEggWorkflow, type WorkflowEgg } from '../../shared/eggWorkflow';
import { eggStoreOverlayKey, readEggStoreOverlay } from './eggStoreOverlay';
import { EggStoreScreen } from './EggStockView';

vi.mock('./useManualPairs', () => ({
  useManualPairs: () => ({ pairs: [], save: vi.fn(), remove: vi.fn(), reload: vi.fn() }),
}));

const fullParents = {
  mother: {
    id: 'm-1', gameId: 3001, name: '小独角兽', nature: '固执', body: '大块头', voice: '+100',
    voiceDb: 100, heightPercent: 51.16, weightPercent: 98.21,
    academy: true, nestName: '学院小窝', individualBonuses: [{ name: '生命', value: 9 }],
  },
  fathers: [{
    id: 'f-1', gameId: 3001, name: '火红尾', nature: '固执', body: '大块头', voice: '+100',
    voiceDb: 98, heightPercent: 50, weightPercent: 98.13, nestName: '普通小窝',
  }],
  confirmed: true,
};

const eggOf = (over: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id: 'egg-1', accountId: 'acc-1', gameAccountKey: 'uid:1', eggGameId: 3001,
  nature: '', body: 'unknown', voice: 'unknown', provenance: 'self-bred',
  confidence: 'unknown', kind: 'ordinary', status: 'available', listed: false,
  location: 'bag', labelSource: 'unknown', heightCm: 31, weightGrams: 18_800,
  parents: fullParents, ...over,
});

const apiOf = (mutate: ReturnType<typeof vi.fn>, state = { ...emptyEggWorkflow(), eggs: [eggOf()] }) => ({
  data: { version: 1, state },
  loading: false, busy: false, error: null,
  refresh: vi.fn(),
  mutate,
});

const openAndLabel = async () => {
  fireEvent.click(screen.getByTestId('egg-store-tab-pending'));
  await screen.findAllByTestId('egg-stock-card');
  fireEvent.click(screen.getByTestId('pending-egg-detail'));
  fireEvent.click(screen.getByTestId('egg-detail-label'));
  fireEvent.click(screen.getByTestId('egg-detail-label'));
};

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

test('2026-12-19 蛋详情手动标注保存后调用 API 写回完整父母/高重/分贝，并保留本地 overlay 即时结果', async () => {
  const mutate = vi.fn().mockResolvedValue(undefined);
  render(
    <EggStoreScreen
      api={apiOf(mutate) as never}
      groupId="g"
      me="acc-1"
      snapshots={[]}
      onRetrySync={() => undefined}
    />,
  );
  await openAndLabel();
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(mutate.mock.calls[0][0]).toMatchObject({
    type: 'label', id: 'egg-1', nature: '', body: '大块头', voice: '婉转声', greenNest: false,
    parents: fullParents,
  });
  const overlay = readEggStoreOverlay(eggStoreOverlayKey('g', 'acc-1'));
  expect(overlay.eggs['egg-1']).toMatchObject({
    body: '大块头', voice: '婉转声', labelSource: 'manual', confidence: 'manual',
  });
  expect(overlay.eggs['egg-1']).not.toHaveProperty('listed');
  expect(overlay.eggs['egg-1']).not.toHaveProperty('status');
});

test('2026-12-19 标注同步失败时保留本机 overlay 并显示可见错误', async () => {
  const mutate = vi.fn().mockRejectedValue(new Error('网络失败'));
  render(
    <EggStoreScreen
      api={apiOf(mutate) as never}
      groupId="g"
      me="acc-1"
      snapshots={[]}
      onRetrySync={() => undefined}
    />,
  );
  await openAndLabel();
  await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
  expect(await screen.findByText(/标注同步失败：网络失败/)).toBeTruthy();
  const overlay = readEggStoreOverlay(eggStoreOverlayKey('g', 'acc-1'));
  expect(overlay.eggs['egg-1']).toMatchObject({ body: '大块头', labelSource: 'manual' });
});
