import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EggCharacterSelect } from './EggCharacterSelect';

/**
 * 2026-12-08 多选口径：默认全选、可同时勾多个、至少留一个（由 hook 保证）。
 * 这里锁住：按钮文案（单选/多选两种）、全选按钮、选项 aria-pressed、testId 透传。
 */
afterEach(cleanup);

const characters = [
  { key: 'uid:1', name: '主号', count: 53 },
  { key: 'uid:2', name: '小号', count: 8 },
];

describe('EggCharacterSelect', () => {
  test('多选时按钮写「全部 N / 已选 M」，默认不展开', () => {
    render(<EggCharacterSelect selectedKeys={['uid:1', 'uid:2']} characters={characters} onToggle={() => undefined} onSelectAll={() => undefined} />);
    const trigger = screen.getByTestId('egg-stock-character');
    expect(trigger).toHaveTextContent('全部 2 / 已选 2');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('egg-stock-character-options')).toBeNull();
  });

  test('单选时按钮写「主号（53）」（兼容旧调用）', () => {
    render(<EggCharacterSelect selectedKeys={['uid:1']} characters={characters} onToggle={() => undefined} onSelectAll={() => undefined} />);
    expect(screen.getByTestId('egg-stock-character')).toHaveTextContent('主号（53）');
  });

  test('点开后能看到全选 + 选项（testId 透传到每一项）', () => {
    render(<EggCharacterSelect selectedKeys={['uid:1', 'uid:2']} characters={characters} onToggle={() => undefined} onSelectAll={() => undefined} />);
    fireEvent.click(screen.getByTestId('egg-stock-character'));
    expect(screen.getByTestId('egg-stock-character-options')).toBeInTheDocument();
    expect(screen.getByTestId('egg-stock-character-select-all')).toHaveTextContent('全选（2）');
    const options = screen.getAllByTestId(/^egg-stock-character-option-/);
    expect(options.map((option) => option.textContent)).toEqual(['主号（53）', '小号（8）']);
    expect(screen.getByTestId('egg-stock-character')).toHaveAttribute('aria-expanded', 'true');
  });

  test('点选项调 onToggle、点全选调 onSelectAll，浮层保持展开（可连勾多个）', () => {
    const onToggle = vi.fn();
    const onSelectAll = vi.fn();
    const { rerender } = render(
      <EggCharacterSelect selectedKeys={['uid:1']} characters={characters} onToggle={onToggle} onSelectAll={onSelectAll} testId="pick" />,
    );
    fireEvent.click(screen.getByTestId('pick'));
    expect(screen.getByTestId('pick-option-uid:1')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('pick-option-uid:2')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('pick-option-uid:2'));
    expect(onToggle).toHaveBeenCalledWith('uid:2');
    expect(screen.getByTestId('pick-options')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('pick-select-all'));
    expect(onSelectAll).toHaveBeenCalledTimes(1);

    rerender(<EggCharacterSelect selectedKeys={['uid:1', 'uid:2']} characters={characters} onToggle={onToggle} onSelectAll={onSelectAll} testId="pick" />);
    expect(screen.getByTestId('pick')).toHaveTextContent('全部 2 / 已选 2');
    expect(screen.getByTestId('pick-option-uid:2')).toHaveAttribute('aria-pressed', 'true');
  });

  test('旧的单选接口 value / onChange 仍可用（横屏旧蛋仓面板）', () => {
    const onChange = vi.fn();
    const { rerender } = render(<EggCharacterSelect value="uid:1" characters={characters} onChange={onChange} testId="pick" />);
    fireEvent.click(screen.getByTestId('pick'));
    fireEvent.click(screen.getByTestId('pick-option-uid:2'));
    expect(onChange).toHaveBeenCalledWith('uid:2');
    expect(screen.queryByTestId('pick-options')).toBeNull(); // 旧接口选完收起
    rerender(<EggCharacterSelect value="uid:2" characters={characters} onChange={onChange} testId="pick" />);
    expect(screen.getByTestId('pick')).toHaveTextContent('小号（8）');
  });

  test('testId 参数用在哪里就在哪里（不写死 egg-stock-character）', () => {
    render(
      <EggCharacterSelect selectedKeys={['uid:1']} characters={characters} onToggle={() => undefined} testId="egg-stock-character-rail" compact />,
    );
    expect(screen.queryByTestId('egg-stock-character')).toBeNull();
    expect(screen.getByTestId('egg-stock-character-rail')).toHaveTextContent('主号（53）');
  });
});
