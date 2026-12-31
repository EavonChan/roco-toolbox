import { describe, expect, test } from 'vitest';
import {
  buildPosterGroups,
  posterAccountLabel,
  posterDateStamp,
  posterTotals,
  type PosterPet,
} from './poster';

const pet = (over: Partial<PosterPet> = {}): PosterPet => ({
  account: '千度月',
  uid: '8736494',
  speciesId: 3457,
  name: '月牙雪熊',
  isShiny: true,
  nature: '勇敢',
  speciality: '同乘',
  bonuses: [{ name: '物攻', value: 10 }, { name: '速度', value: 9 }],
  ...over,
});

describe('导出图片的分组模型', () => {
  test('按账号分组：账号顺序 = 第一次出现的顺序，序号从 1 开始；账号内异色 / 原色分开', () => {
    const groups = buildPosterGroups([
      // 先选千度月：一只异色、一只原色、再一只异色
      pet({ account: '千度月', uid: '8736494', name: '月牙雪熊', isShiny: true }),
      pet({ account: '千度月', uid: '8736494', speciesId: 3014, name: '阿米亚特', isShiny: false, nature: '调皮', speciality: '无畏' }),
      pet({ account: '千度月', uid: '8736494', speciesId: 2600, name: '恶魔狼', isShiny: true, nature: '急躁' }),
      // 再选哈基米
      pet({ account: '哈基米', uid: '7033299', name: '月牙雪熊', isShiny: true }),
      pet({ account: '哈基米', uid: '7033299', speciesId: 3122, name: '帽兜娃娃', isShiny: false, nature: '固执' }),
    ]);

    expect(groups.map((g) => [g.seq, g.account, g.uid])).toEqual([
      [1, '千度月', '8736494'],
      [2, '哈基米', '7033299'],
    ]);
    expect(groups[0].shiny.map((p) => p.name)).toEqual(['月牙雪熊', '恶魔狼']);
    expect(groups[0].normal.map((p) => p.name)).toEqual(['阿米亚特']);
    expect(groups[0].total).toBe(3);
    expect(groups[1].shiny.map((p) => p.name)).toEqual(['月牙雪熊']);
    expect(groups[1].normal.map((p) => p.name)).toEqual(['帽兜娃娃']);
    expect(groups[1].total).toBe(2);
    expect(posterTotals(groups)).toEqual({ total: 5, shiny: 3, normal: 2 });
  });

  test('账号标题带 UID；没有 UID 时只写账号名', () => {
    expect(posterAccountLabel({ account: '千度月', uid: '8736494' })).toBe('千度月（UID 8736494）');
    expect(posterAccountLabel({ account: '千度月', uid: '' })).toBe('千度月');
  });

  test('同一账号选了多只时合到同一组、不重复建组；只有异色时不产生原色组', () => {
    const groups = buildPosterGroups([
      pet({ account: '哈基米', uid: '7033299' }),
      pet({ account: '千度月', uid: '8736494' }),
      pet({ account: '哈基米', uid: '7033299', name: '恶魔狼', speciesId: 2600 }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].account).toBe('哈基米');
    expect(groups[0].shiny).toHaveLength(2);
    expect(groups[0].normal).toHaveLength(0);
    expect(groups[1].account).toBe('千度月');
  });

  test('文件名日期戳为 YYYYMMDD', () => {
    expect(posterDateStamp(new Date(2026, 11, 31))).toBe('20261231');
  });
});
