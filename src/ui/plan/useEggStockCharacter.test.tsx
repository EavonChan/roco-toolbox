import { act, renderHook } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { AccountSnapshot } from '../../domain/parseBackup';
import { eggCharactersOf } from './eggCharacter';
import { useEggStockCharacter } from './useEggStockCharacter';

/** 只要 accountKey + accountName：账号列表的顺序就是下拉的顺序（第一个主号）。 */
const snapshotsOf = (...names: string[]) => names.map((name, index) => ({
  accountKey: `uid:${index + 1}`, accountName: name,
})) as unknown as readonly AccountSnapshot[];

const eggOf = (key: string, id: string, accountName = '') => ({ id, gameAccountKey: key, accountName });

test('默认全选（2026-12-08 口径，取代 2026-11-24 单选）', () => {
  const { result } = renderHook(() => useEggStockCharacter({
    eggs: [eggOf('uid:1', 'a'), eggOf('uid:1', 'b'), eggOf('uid:2', 'c', '阿乙')],
    snapshots: snapshotsOf('阿甲', '阿乙'),
  }));
  expect(result.current.selectedKeys).toEqual(['uid:1', 'uid:2']);
  expect(result.current.characters).toEqual([
    { key: 'uid:1', name: '阿甲', count: 2 },
    { key: 'uid:2', name: '阿乙', count: 1 },
  ]);
});

test('主号一颗蛋都没有也不藏：仍在列表里、蛋数 0，且默认被选中', () => {
  const { result } = renderHook(() => useEggStockCharacter({
    eggs: [eggOf('uid:2', 'x', '阿乙')],
    snapshots: snapshotsOf('阿甲', '阿乙'),
  }));
  expect(result.current.characters).toEqual([
    { key: 'uid:1', name: '阿甲', count: 0 },
    { key: 'uid:2', name: '阿乙', count: 1 },
  ]);
  expect(result.current.selectedKeys).toEqual(['uid:1', 'uid:2']);
});

test('可同时勾多个；最后一个不能取消', () => {
  const { result } = renderHook(() => useEggStockCharacter({
    eggs: [eggOf('uid:1', 'a'), eggOf('uid:2', 'b'), eggOf('uid:3', 'c')],
    snapshots: snapshotsOf('阿甲', '阿乙', '阿丙'),
  }));
  expect(result.current.selectedKeys).toEqual(['uid:1', 'uid:2', 'uid:3']);
  act(() => result.current.toggleCharacter('uid:2'));
  expect(result.current.selectedKeys).toEqual(['uid:1', 'uid:3']);
  act(() => result.current.toggleCharacter('uid:1'));
  expect(result.current.selectedKeys).toEqual(['uid:3']);
  // 最后一个不能取消
  act(() => result.current.toggleCharacter('uid:3'));
  expect(result.current.selectedKeys).toEqual(['uid:3']);
});

test('全选按钮把取消掉的重新勾回来', () => {
  const { result } = renderHook(() => useEggStockCharacter({
    eggs: [eggOf('uid:1', 'a'), eggOf('uid:2', 'b')],
    snapshots: snapshotsOf('阿甲', '阿乙'),
  }));
  act(() => result.current.toggleCharacter('uid:1'));
  expect(result.current.selectedKeys).toEqual(['uid:2']);
  act(() => result.current.selectAll());
  expect(result.current.selectedKeys).toEqual(['uid:1', 'uid:2']);
});

test('选中的角色从列表里消失（换号 / 换组）时剔除；剔除后为空则回到全选', () => {
  const { result, rerender } = renderHook(
    ({ snapshots, eggs }: { snapshots: readonly AccountSnapshot[]; eggs: ReturnType<typeof eggOf>[] }) =>
      useEggStockCharacter({ eggs, snapshots }),
    {
      initialProps: {
        snapshots: snapshotsOf('阿甲', '阿乙'),
        eggs: [eggOf('uid:1', 'a'), eggOf('uid:2', 'b', '阿乙')],
      },
    },
  );
  act(() => result.current.toggleCharacter('uid:1'));
  expect(result.current.selectedKeys).toEqual(['uid:2']);
  // 换号后阿乙（uid:2）既不在账号列表里、蛋也没有了 → 剔除后为空 → 回到全选（只剩阿甲）
  rerender({ snapshots: snapshotsOf('阿甲'), eggs: [eggOf('uid:1', 'a')] });
  expect(result.current.selectedKeys).toEqual(['uid:1']);
});

test('没有账号也没有蛋时列表为空、选中为空（标题行不出下拉）', () => {
  const { result } = renderHook(() => useEggStockCharacter({ eggs: [], snapshots: [] }));
  expect(result.current.characters).toEqual([]);
  expect(result.current.selectedKeys).toEqual([]);
});

test('和 eggCharactersOf 同一份口径（家园 / 广场两处调的是同一个函数）', () => {
  const snapshots = snapshotsOf('阿甲', '阿乙');
  const eggs = [eggOf('uid:1', 'a'), eggOf('uid:3', 'c', '阿丙')];
  const { result } = renderHook(() => useEggStockCharacter({ eggs, snapshots }));
  expect(result.current.characters).toEqual(eggCharactersOf(eggs, snapshots));
});
