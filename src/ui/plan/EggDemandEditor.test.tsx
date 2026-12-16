import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { EggDemandEditor } from './EggDemandEditor';
import { createDemand } from '../../shared/eggMatching';

const demand = createDemand({ id: 'd', groupId: 'g', demanderAccountId: 'me', eggGameId: 3227, natures: [], body: '', voice: '', quantity: 1 });

test('inline 编辑：只显示八大性格、一行四个，没有更多性格与物种卡（2026-12-08 标注）', () => {
  render(<EggDemandEditor inline demand={demand} busy={false} onSave={vi.fn()} onClose={() => {}} />);
  const content = screen.getByTestId('demand-editor-content');
  expect(content).toBeTruthy();
  expect(screen.queryByTestId('publish-egg')).toBeNull();
  // 2026-12-08 标注：其余性格默认折叠在浮层里，点开才出现
  expect(screen.queryByTestId('demand-nature-more-panel')).toBeNull();
  fireEvent.click(screen.getByTestId('demand-nature-more'));
  expect(screen.getByTestId('demand-nature-more-panel')).toBeTruthy();
  const core = screen.getByTestId('demand-nature-core');
  expect(core.querySelectorAll('button').length).toBe(8);
});

test('体型 / 声音改成奖牌按钮，不再用下拉选择', () => {
  render(<EggDemandEditor inline demand={demand} busy={false} onSave={vi.fn()} onClose={() => {}} />);
  expect(screen.getByRole('button', { name: '大块头' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '婉转声' })).toBeTruthy();
  expect(screen.queryByLabelText('体型')).toBeNull();
  expect(screen.queryByLabelText('声音')).toBeNull();
});

test('选中性格后保存会带上八大性格', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(<EggDemandEditor inline demand={demand} busy={false} onSave={save} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: '固执' }));
  fireEvent.click(screen.getByRole('button', { name: '保存调整' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0][0].natures).toEqual(['固执']);
});
