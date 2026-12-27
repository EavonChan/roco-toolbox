import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

test('体型 / 声音合并在同一奖牌要求区块，不再拆成两张卡片或下拉选择', () => {
  render(<EggDemandEditor inline demand={demand} busy={false} onSave={vi.fn()} onClose={() => {}} />);
  const medals = screen.getByTestId('demand-editor-medals');
  expect(within(medals).getByTestId('demand-editor-body')).toBeTruthy();
  expect(within(medals).getByTestId('demand-editor-voice')).toBeTruthy();
  expect(within(medals).getByRole('button', { name: '大块头' })).toBeTruthy();
  expect(within(medals).getByRole('button', { name: '婉转声' })).toBeTruthy();
  expect(screen.queryByLabelText('体型')).toBeNull();
  expect(screen.queryByLabelText('声音')).toBeNull();
  expect(within(medals).getByText('体型奖牌')).toBeTruthy();
  expect(within(medals).getByText('声音奖牌')).toBeTruthy();
});

test('新建需求：搜索（家族别名 / 编号）→ 点选精灵 → 选性格与奖牌 → 发布', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(
    <EggDemandEditor
      demand={null}
      busy={false}
      speciesOptions={[
        { gameId: 3103, name: '布是石', number: '027', searchTerms: ['布是岩', '布是皇', '028'] },
        { gameId: 3104, name: '布是岩', number: '028' },
        { gameId: 3227, name: '菊花梨', number: '101' },
      ]}
      onSave={save}
      onClose={() => {}}
    />,
  );
  const options = screen.getByTestId('demand-species-options');
  expect(options.className).toContain('overflow-y-auto');
  expect(options.className).toContain('grid-cols-2');
  expect(within(screen.getByTestId('demand-species-option-3104')).getByTestId('pet-avatar')).toBeTruthy();
  const search = screen.getByTestId('demand-species-select');
  expect(search).toHaveAttribute('type', 'text');
  expect(screen.queryByTestId('demand-species-query-clear')).toBeNull();

  // 同进化链/同蛋家族任一形态名都能搜到基础物种选项，非空时出现单叉清空按钮。
  fireEvent.change(search, { target: { value: '布是皇' } });
  expect(screen.getByTestId('demand-species-option-3103')).toBeTruthy();
  expect(screen.queryByTestId('demand-species-option-3104')).toBeNull();
  fireEvent.click(screen.getByTestId('demand-species-query-clear'));
  expect(search).toHaveValue('');
  expect(screen.queryByTestId('demand-species-query-clear')).toBeNull();
  expect(screen.getByTestId('demand-species-option-3104')).toBeTruthy();

  // 编号搜索命中目标与同家族别名。
  fireEvent.change(search, { target: { value: '028' } });
  expect(screen.getByTestId('demand-species-option-3104')).toBeTruthy();
  expect(screen.getByTestId('demand-species-option-3103')).toBeTruthy();
  fireEvent.click(screen.getByTestId('demand-species-option-3104'));

  // 选中后列表收起，展示头像 + 名称 + 重选/清除。
  expect(screen.queryByTestId('demand-species-options')).toBeNull();
  const selected = screen.getByTestId('demand-species-selected');
  expect(selected).toHaveTextContent('布是岩');
  expect(within(selected).getByTestId('pet-avatar')).toBeTruthy();
  expect(screen.getByRole('button', { name: '重选' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '清除' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '固执' }));
  fireEvent.click(screen.getByRole('button', { name: '小不点' }));
  fireEvent.click(screen.getByRole('button', { name: '粗嗓门' }));
  fireEvent.click(screen.getByRole('button', { name: /发布需求/ }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0][0]).toMatchObject({
    eggGameId: 3104,
    natures: ['固执'],
    body: '小不点',
    voice: '粗嗓门',
  });
});

test('新建需求：清除已选物种后回到候选列表，未选物种不能发布', () => {
  render(
    <EggDemandEditor
      demand={null}
      busy={false}
      speciesOptions={[
        { gameId: 3103, name: '布是石' },
        { gameId: 3104, name: '布是岩' },
      ]}
      onSave={vi.fn()}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByTestId('demand-species-option-3103'));
  expect(screen.getByTestId('demand-species-selected')).toHaveTextContent('布是石');
  fireEvent.click(screen.getByRole('button', { name: '清除' }));
  expect(screen.queryByTestId('demand-species-selected')).toBeNull();
  expect(screen.getByTestId('demand-species-options')).toBeTruthy();
  expect(screen.getByRole('button', { name: /发布需求/ })).toBeDisabled();
});

test('底部操作栏五按钮单行不换行、不竖排折行', () => {
  render(
    <EggDemandEditor
      inline
      demand={demand}
      busy={false}
      onSave={vi.fn()}
      onClose={() => {}}
      leadingActions={<button type="button" className="shrink-0 whitespace-nowrap !px-1.5 !text-[11px]">撤回</button>}
      extraActions={<button type="button" className="shrink-0 whitespace-nowrap !px-1.5 !text-[11px]">去集市筛选</button>}
    />,
  );
  const bar = screen.getByTestId('demand-editor-actions');
  expect(bar.className).toContain('flex-nowrap');
  expect(bar.className).not.toContain('-ml-');
  for (const name of ['撤回', '去集市筛选', '+0条需求', '取消', '保存调整']) {
    const button = within(bar).getByRole('button', { name });
    expect(button.className).toContain('whitespace-nowrap');
    expect(button.className).toContain('shrink-0');
  }
});

test('选中性格后保存会带上八大性格', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(<EggDemandEditor inline demand={demand} busy={false} onSave={save} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: '固执' }));
  fireEvent.click(screen.getByRole('button', { name: '保存调整' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0][0].natures).toEqual(['固执']);
});
