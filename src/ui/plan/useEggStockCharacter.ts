import { useEffect, useMemo, useState } from 'react';
import type { AccountSnapshot } from '../../domain/parseBackup';
import { eggCharactersOf, type EggCharacter } from './eggCharacter';

export interface EggStockCharacterState {
  /** 本机账号列表（第一个是主号）+ 蛋上出现过但快照里没有的角色，各带蛋数 */
  characters: EggCharacter[];
  /** 当前选中的角色 key 列表；默认全选（2026-12-08 用户口径） */
  selectedKeys: readonly string[];
  /** 勾/取消一个角色；最后一个不允许取消 */
  toggleCharacter: (key: string) => void;
  /** 重新全选 */
  selectAll: () => void;
}

/**
 * 蛋仓的游戏角色筛选（2026-11-25 从 `EggStockView` 提出来，家园蛋仓与换蛋广场蛋仓共用）。
 *
 * 口径（2026-12-08 用户拍板，取代 2026-11-24「一次只显示一个角色、没有全部角色」）：
 * - 默认全选：进去看到所有角色的蛋；
 * - 可同时勾多个；至少留一个，最后一个不能取消；
 * - 角色列表变化时剔除不存在的 key；剔除后为空则回到全选；
 * - 角色列表为空（一个号都没有）时选中项为空，标题行不出下拉。
 *
 * **只影响本机这一屏画哪些蛋**：不发请求、不改库存、不写库（别人的可见性只看服务端
 * `listed && available`，见 `EggMatchingHub` 的 `offers`）。
 */
export function useEggStockCharacter({ eggs, snapshots }: {
  /** 参与统计的蛋（调用方决定范围：家园 / 广场都传「本账号、未换出」） */
  eggs: readonly { gameAccountKey?: string; accountName?: string }[];
  snapshots: readonly AccountSnapshot[];
}): EggStockCharacterState {
  const characters = useMemo(() => eggCharactersOf(eggs, snapshots), [eggs, snapshots]);
  const allKeys = useMemo(() => characters.map((item) => item.key), [characters]);
  /** null = 还没选过（首帧按全选渲染，不闪一下单角色）；[] = 主动清空（角色列表空） */
  const [selected, setSelected] = useState<readonly string[] | null>(null);

  useEffect(() => {
    if (!allKeys.length) {
      if (selected !== null && selected.length) setSelected([]);
      return;
    }
    if (selected === null) {
      setSelected(allKeys);
      return;
    }
    const valid = selected.filter((key) => allKeys.includes(key));
    if (valid.length) {
      if (valid.length !== selected.length) setSelected(valid);
    } else {
      // 剔除后为空 → 回到全选（2026-12-08 口径）
      setSelected(allKeys);
    }
  }, [allKeys, selected]);

  /** 首帧就按全选渲染，别先闪一下空列表。 */
  const selectedKeys = selected === null ? allKeys : selected;
  const toggleCharacter = (key: string) => setSelected((current) => {
    const keys = current ?? allKeys;
    if (keys.includes(key)) {
      if (keys.length <= 1) return keys; // 至少留一个
      return keys.filter((item) => item !== key);
    }
    // 按角色列表顺序补齐，别按点击顺序乱排
    return allKeys.filter((item) => keys.includes(item) || item === key);
  });
  const selectAll = () => setSelected(allKeys);
  return { characters, selectedKeys, toggleCharacter, selectAll };
}
