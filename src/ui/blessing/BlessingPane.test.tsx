import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AccountSnapshot } from '../../domain/parseBackup';
import type { OwnedPet } from '../../domain/types';
import type { BlessingItem } from '../../domain/blessing';
import { petAvatarUrl } from '../../domain/petAvatar';
import {
  deleteBlessing,
  fetchBlessings,
  publishBlessings,
  updateBlessingNature,
} from '../../api/blessings';
import { BlessingPane } from './BlessingPane';

vi.mock('../../api/blessings', () => ({
  fetchBlessings: vi.fn(),
  publishBlessings: vi.fn(),
  updateBlessingNature: vi.fn(),
  deleteBlessing: vi.fn(),
}));

const mockFetch = vi.mocked(fetchBlessings);
const mockPublish = vi.mocked(publishBlessings);
const mockUpdate = vi.mocked(updateBlessingNature);
const mockDelete = vi.mocked(deleteBlessing);

const item = (over: Partial<BlessingItem> = {}): BlessingItem => ({
  id: 'b1',
  ownerId: 'acc-b',
  ownerName: '阿乙',
  petKey: 'k1',
  gameAccount: '千度月',
  speciesId: 3457,
  speciesName: '月牙雪熊',
  isShiny: true,
  nature: '勇敢',
  natureByItem: false,
  speciality: '同乘',
  specialityId: 402,
  bonuses: [{ name: '物攻', value: 8 }, { name: '速度', value: 10 }],
  note: '',
  createdAt: Date.UTC(2026, 11, 28, 2, 0, 0),
  updatedAt: Date.UTC(2026, 11, 28, 2, 0, 0),
  mine: false,
  ...over,
});

const ITEMS: BlessingItem[] = [
  item({ id: 'b1' }),
  item({
    id: 'b2',
    ownerId: 'acc-a',
    ownerName: '阿甲',
    petKey: 'k2',
    gameAccount: '哈基米',
    isShiny: false,
    nature: '固执',
    speciality: '疾行',
    specialityId: 401,
    bonuses: [{ name: '生命', value: 9 }],
    mine: true,
  }),
  item({
    id: 'b3',
    ownerId: 'acc-b',
    petKey: 'k3',
    speciesId: 3083,
    speciesName: '可爱猿',
    isShiny: false,
    nature: '固执',
    speciality: '',
    specialityId: null,
    bonuses: [],
  }),
  item({
    id: 'b4',
    petKey: 'k4',
    speciesId: 2600,
    speciesName: '恶魔狼',
    isShiny: true,
    nature: '急躁',
    natureByItem: true,
    speciality: '同乘',
    specialityId: 402,
  }),
];

const ownedPet = (over: Partial<OwnedPet> = {}): OwnedPet => ({
  gameId: 3457,
  name: '月牙雪熊',
  captureId: 'capture_7033299_9',
  gender: '母',
  nature: '勇敢',
  voiceDb: 0,
  medalBody: '',
  individualBonuses: [{ name: '物攻', value: 10 }, { name: '速度', value: 9 }],
  specialityId: 402,
  specialityText: '同乘',
  isShiny: true,
  account: '哈基米',
  ...over,
});

const SNAPSHOTS: AccountSnapshot[] = [{
  accountName: '哈基米',
  gameId: 7033299,
  exportedAt: '2026-12-28T00:00:00.000Z',
  importedAt: '2026-12-28T00:00:00.000Z',
  eggs: [],
  pets: [
    ownedPet(),
    ownedPet({ gameId: 3397, name: '圣羽翼王', captureId: 'capture_7033299_10', specialityId: undefined, specialityText: '' }),
  ],
}];

beforeEach(() => {
  vi.clearAllMocks();
  mockFetch.mockResolvedValue(ITEMS);
});
afterEach(cleanup);

const renderPane = async () => {
  render(<BlessingPane me="acc-a" snapshots={SNAPSHOTS} />);
  await screen.findByTestId('blessing-list');
};

describe('精灵赐福公共池', () => {
  test('列表：展示性格/三维/特长/发布者、异色与普通消耗、使用道具修改标注', async () => {
    await renderPane();
    expect(screen.getByTestId('blessing-count')).toHaveTextContent('共 4 只 · 我的发布 1 只');

    const shiny = screen.getByTestId('blessing-item-b1');
    expect(shiny).toHaveTextContent('月牙雪熊');
    expect(shiny).toHaveTextContent('异色');
    expect(shiny).toHaveTextContent('勇敢');
    expect(shiny).toHaveTextContent('同乘');
    expect(shiny).toHaveTextContent('物攻+8 · 速度+10');
    expect(shiny).toHaveTextContent('发布者：阿乙 · 千度月');
    expect(within(shiny).getByTestId('blessing-cost-b1')).toHaveTextContent('可赐福异色蛋 · 3 个祝福项坠');
    expect(within(shiny).queryByTestId('blessing-nature-by-item-b1')).toBeNull();

    const normal = screen.getByTestId('blessing-item-b2');
    expect(normal).toHaveTextContent('原色');
    expect(within(normal).getByTestId('blessing-cost-b2')).toHaveTextContent('可赐福普通蛋 · 1 个祝福项坠');
    // 只有自己发布的才有改性格 / 下架
    expect(within(normal).getByTestId('blessing-edit-b2')).toBeTruthy();
    expect(within(normal).getByTestId('blessing-remove-b2')).toBeTruthy();
    expect(within(shiny).queryByTestId('blessing-edit-b1')).toBeNull();

    // 手动改过性格 → 标注「使用道具修改」
    const edited = screen.getByTestId('blessing-item-b4');
    expect(edited).toHaveTextContent('急躁');
    expect(within(edited).getByTestId('blessing-nature-by-item-b4')).toHaveTextContent('使用道具修改');

    // 无特长显示「无」，三维为空显示 —
    const noSpecial = screen.getByTestId('blessing-item-b3');
    expect(noSpecial).toHaveTextContent('特长：无');
    expect(noSpecial).toHaveTextContent('三维：—');
  });

  test('筛选：性格、特长、精灵（精灵筛选项按 异色/原色 分开并各带对应头像）', async () => {
    await renderPane();

    // 性格筛选
    fireEvent.change(screen.getByTestId('blessing-filter-nature'), { target: { value: '固执' } });
    expect(screen.queryByTestId('blessing-item-b1')).toBeNull();
    expect(screen.getByTestId('blessing-item-b2')).toBeTruthy();
    expect(screen.getByTestId('blessing-item-b3')).toBeTruthy();
    fireEvent.click(screen.getByTestId('blessing-filter-clear'));

    // 特长筛选
    fireEvent.change(screen.getByTestId('blessing-filter-speciality'), { target: { value: '疾行' } });
    expect(screen.getByTestId('blessing-item-b2')).toBeTruthy();
    expect(screen.queryByTestId('blessing-item-b1')).toBeNull();
    fireEvent.change(screen.getByTestId('blessing-filter-speciality'), { target: { value: '__none__' } });
    expect(screen.getByTestId('blessing-item-b3')).toBeTruthy();
    expect(screen.queryByTestId('blessing-item-b2')).toBeNull();
    fireEvent.click(screen.getByTestId('blessing-filter-clear'));

    // 精灵筛选：打开选择弹层，异色 / 原色各一条，头像分别是异色图与原色图
    fireEvent.click(screen.getByTestId('blessing-filter-species'));
    const options = await screen.findByTestId('blessing-species-options');
    const shinyOption = within(options).getByTestId('blessing-species-option-3457:s');
    const normalOption = within(options).getByTestId('blessing-species-option-3457:n');
    expect(shinyOption).toHaveTextContent('月牙雪熊');
    expect(shinyOption).toHaveTextContent('异色');
    expect(normalOption).toHaveTextContent('原色');
    expect(within(shinyOption).getByTestId('pet-avatar').getAttribute('src')).toBe(petAvatarUrl(3457, 'shiny'));
    expect(within(normalOption).getByTestId('pet-avatar').getAttribute('src')).toBe(petAvatarUrl(3457, 'normal'));
    expect(within(shinyOption).getByTestId('pet-avatar').getAttribute('src')).toContain('icon_yise.png');
    expect(within(normalOption).getByTestId('pet-avatar').getAttribute('src')).not.toContain('icon_yise.png');

    // 只筛「月牙雪熊 · 异色」
    fireEvent.click(shinyOption);
    await waitFor(() => expect(screen.queryByTestId('blessing-species-sheet')).toBeNull());
    expect(screen.getByTestId('blessing-item-b1')).toBeTruthy();
    expect(screen.queryByTestId('blessing-item-b2')).toBeNull();
    expect(screen.queryByTestId('blessing-item-b3')).toBeNull();
    expect(screen.getByTestId('blessing-filter-species')).toHaveTextContent('月牙雪熊（异色）');

    // 筛选无结果：月牙雪熊·异色里没有固执性格
    fireEvent.change(screen.getByTestId('blessing-filter-nature'), { target: { value: '固执' } });
    expect(screen.getByTestId('blessing-no-match')).toBeTruthy();
  });

  test('手动改性格：改完列表按新性格显示并标注「使用道具修改」', async () => {
    mockUpdate.mockResolvedValue(item({
      id: 'b2',
      ownerId: 'acc-a',
      ownerName: '阿甲',
      petKey: 'k2',
      gameAccount: '哈基米',
      isShiny: false,
      nature: '大胆',
      natureByItem: true,
      speciality: '疾行',
      specialityId: 401,
      mine: true,
    }));
    await renderPane();
    fireEvent.click(screen.getByTestId('blessing-edit-b2'));
    expect(screen.getByTestId('blessing-edit-sheet')).toBeTruthy();
    fireEvent.change(screen.getByTestId('blessing-edit-select'), { target: { value: '大胆' } });
    fireEvent.click(screen.getByTestId('blessing-edit-save'));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('b2', '大胆'));
    await waitFor(() => expect(screen.getByTestId('blessing-nature-b2')).toHaveTextContent('大胆'));
    expect(screen.getByTestId('blessing-nature-by-item-b2')).toHaveTextContent('使用道具修改');
    expect(screen.getByTestId('blessing-notice')).toHaveTextContent('使用道具修改');
  });

  test('下架：只删自己发布的，删后从列表消失', async () => {
    mockDelete.mockResolvedValue(undefined);
    await renderPane();
    fireEvent.click(screen.getByTestId('blessing-remove-b2'));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('b2'));
    await waitFor(() => expect(screen.queryByTestId('blessing-item-b2')).toBeNull());
    expect(screen.getByTestId('blessing-item-b1')).toBeTruthy();
    expect(screen.getByTestId('blessing-count')).toHaveTextContent('共 3 只 · 我的发布 0 只');
  });

  test('发布：只列可赐福精灵（传说已排除），发布前可手动改性格并随请求标注使用道具修改', async () => {
    const created = item({
      id: 'new-1',
      ownerId: 'acc-a',
      ownerName: '阿甲',
      petKey: '哈基米:capture_7033299_9',
      gameAccount: '哈基米',
      speciesId: 3457,
      speciesName: '月牙雪熊',
      isShiny: true,
      nature: '固执',
      natureByItem: true,
      speciality: '同乘',
      specialityId: 402,
      bonuses: [{ name: '物攻', value: 10 }, { name: '速度', value: 9 }],
      mine: true,
    });
    mockPublish.mockResolvedValue([created]);
    await renderPane();

    fireEvent.click(screen.getByTestId('blessing-publish-open'));
    const sheet = await screen.findByTestId('blessing-publish-sheet');
    const key = '哈基米:capture_7033299_9';
    const row = within(sheet).getByTestId(`blessing-publish-pet-${key}`);
    expect(row).toHaveTextContent('月牙雪熊');
    expect(row).toHaveTextContent('异色');
    expect(row).toHaveTextContent('同乘');
    expect(row).toHaveTextContent('物攻+10 · 速度+9');
    expect(row).toHaveTextContent('可赐福异色蛋 · 3 个祝福项坠');
    // 传说精灵（圣羽翼王）不出现
    expect(sheet).not.toHaveTextContent('圣羽翼王');
    // 已经发布过的本月牙雪熊（b1 是别人发布，不算；仅自己的 k2 不在快照里）→ 可选
    fireEvent.click(within(row).getByTestId(`blessing-publish-check-${key}`));
    expect(within(row).getByTestId(`blessing-publish-nature-${key}`)).toHaveTextContent('勇敢');

    // 手动改性格为固执
    fireEvent.click(within(row).getByTestId(`blessing-publish-edit-${key}`));
    fireEvent.change(within(row).getByTestId('blessing-publish-nature-select'), { target: { value: '固执' } });
    fireEvent.click(within(row).getByTestId('blessing-publish-nature-save'));
    expect(within(row).getByTestId(`blessing-publish-nature-${key}`)).toHaveTextContent('固执');
    expect(within(row).getByTestId(`blessing-publish-by-item-${key}`)).toHaveTextContent('使用道具修改');
    expect(row).toHaveTextContent('抓包：勇敢');

    fireEvent.click(screen.getByTestId('blessing-publish-submit'));
    await waitFor(() => expect(mockPublish).toHaveBeenCalledTimes(1));
    expect(mockPublish).toHaveBeenCalledWith([expect.objectContaining({
      petKey: key,
      gameAccount: '哈基米',
      speciesId: 3457,
      speciesName: '月牙雪熊',
      isShiny: true,
      nature: '固执',
      natureByItem: true,
      speciality: '同乘',
      specialityId: 402,
      bonuses: [{ name: '物攻', value: 10 }, { name: '速度', value: 9 }],
    })]);
    // 发布成功后列表合并新条目、弹层关闭、提示已发布
    await waitFor(() => expect(screen.getByTestId('blessing-item-new-1')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('blessing-publish-sheet')).toBeNull());
    expect(screen.getByTestId('blessing-notice')).toHaveTextContent('已发布 1 只可赐福精灵');
    expect(screen.getByTestId('blessing-count')).toHaveTextContent('共 5 只 · 我的发布 2 只');
  });

  test('S0 空池：提示还没有人发布，并给发布入口', async () => {
    mockFetch.mockResolvedValue([]);
    render(<BlessingPane me="acc-a" snapshots={[]} />);
    expect(await screen.findByTestId('blessing-empty')).toHaveTextContent('还没有人发布可赐福精灵');
    expect(screen.getByTestId('blessing-publish-open')).toBeTruthy();
  });
});
