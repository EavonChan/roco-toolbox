import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { AccountSnapshot } from '../../domain/parseBackup';
import type { OwnedPet } from '../../domain/types';
import { makeCtx } from '../profile/testContext';
import { RareCalendarSection } from '../profile/sections/RareCalendarSection';
import { resetManualEntriesCache } from './rareManualStore';

const pet = (over: Partial<OwnedPet>): OwnedPet => ({
  gameId: 3083,
  name: '可爱猿',
  captureId: 'capture_7033299_1',
  gender: '母',
  nature: '逞强',
  voiceDb: 0,
  medalBody: '',
  isShiny: false,
  account: '哈基米',
  ...over,
});

const snap = (accountName: string, pets: OwnedPet[]): AccountSnapshot => ({
  accountName,
  gameId: 1,
  exportedAt: '2026-12-26T00:00:00.000Z',
  importedAt: '2026-12-26T00:00:00.000Z',
  pets,
  eggs: [],
});

const SNAPSHOTS: AccountSnapshot[] = [
  snap('哈基米', [
    // 自动入历：非棱镜球野外炫彩
    pet({ captureId: 'c1', name: '蓝珠天鹅', isColorful: true, sourceTypeId: 1, sourceType: '野外捕捉·自己世界', acquisitionBallName: '国王球', obtainedAt: '2026-10-29T13:51:30.000Z', acquisitionLevel: 41, acquisitionLocationName: '奥贝斯坦湖' }),
    // 棱镜球炫彩：不自动入历
    pet({ captureId: 'c2', name: '离心舞者', isShiny: true, isColorful: true, sourceTypeId: 1, sourceType: '野外捕捉·自己世界', acquisitionBallName: 'S5赛季棱镜球', obtainedAt: '2026-11-26T07:58:00.000Z' }),
  ]),
  snap('千度月', [
    // 野外纯异色：不进自动，只进候选
    pet({ captureId: 'c3', name: '幽影树', isShiny: true, account: '千度月', sourceTypeId: 1, sourceType: '野外捕捉·自己世界', acquisitionBallName: '失重球', obtainedAt: '2026-10-29T03:03:29.000Z', acquisitionLevel: 45, nature: '逞强', acquisitionLocationName: '迷雾之森' }),
    // 棱镜球异色：候选里带棱镜球标记
    pet({ captureId: 'c4', name: '帽兜娃娃', isShiny: true, isColorful: true, account: '千度月', sourceTypeId: 2, sourceType: '野外捕捉·他人世界', acquisitionBallName: 'S5赛季棱镜球', obtainedAt: '2026-12-26T11:08:03.000Z', acquisitionLevel: 33, nature: '固执', acquisitionLocationName: '彼得大道' }),
  ]),
];

beforeEach(() => {
  localStorage.clear();
  resetManualEntriesCache();
  document.body.innerHTML = '';
});
afterEach(cleanup);

describe('珍稀刷新日历（我的页入口卡 + 整屏日历）', () => {
  test('入口卡：只自动统计非棱镜球野外炫彩，并显示账号', () => {
    render(<RareCalendarSection ctx={makeCtx({ snapshots: SNAPSHOTS })} />);
    const card = screen.getByTestId('rare-calendar-card');
    expect(card).toHaveTextContent('1 条幸运');
    expect(screen.getByTestId('rare-calendar-card-summary')).toHaveTextContent('蓝珠天鹅');
    expect(card).toHaveTextContent('哈基米 1');
    expect(card).toHaveTextContent('千度月 0');
  });

  test('打开日历：默认跳到最近事件月份；快速浏览可列出并跳转到过往幸运日期', () => {
    render(<RareCalendarSection ctx={makeCtx({ snapshots: SNAPSHOTS })} />);
    fireEvent.click(screen.getByTestId('rare-calendar-card'));
    expect(screen.getByTestId('rare-calendar-overlay')).toBeTruthy();
    // 最近自动事件 2026-10-29 → 默认落在 10 月
    expect(screen.getByTestId('rare-calendar-month').textContent).toContain('2026年10月');
    expect(screen.getByTestId('rare-day-2026-10-29').textContent).toContain('蓝珠天鹅');
    // 快速浏览
    fireEvent.click(screen.getByTestId('rare-quick-open'));
    const quick = screen.getByTestId('rare-quick-sheet');
    expect(within(quick).getByTestId('rare-quick-item-2026-10-29').textContent).toContain('蓝珠天鹅');
    fireEvent.click(within(quick).getByTestId('rare-quick-item-2026-10-29'));
    // 跳到当天详情
    const daySheet = screen.getByTestId('rare-day-sheet');
    expect(daySheet.textContent).toContain('蓝珠天鹅');
    expect(daySheet.textContent).toContain('自动入历：非棱镜球野外炫彩');
  });

  test('翻页：‹ 上一月 / 下一月切换月份', () => {
    render(<RareCalendarSection ctx={makeCtx({ snapshots: SNAPSHOTS })} />);
    fireEvent.click(screen.getByTestId('rare-calendar-card'));
    expect(screen.getByTestId('rare-calendar-month').textContent).toContain('2026年10月');
    fireEvent.click(screen.getByTestId('rare-next-month'));
    expect(screen.getByTestId('rare-calendar-month').textContent).toContain('2026年11月');
    fireEvent.click(screen.getByTestId('rare-prev-month'));
    expect(screen.getByTestId('rare-calendar-month').textContent).toContain('2026年10月');
  });

  test('记录异色 · 从采集记录勾选野外异色（棱镜球带标记），勾选后入历', () => {
    render(<RareCalendarSection ctx={makeCtx({ snapshots: SNAPSHOTS })} />);
    fireEvent.click(screen.getByTestId('rare-calendar-card'));
    fireEvent.click(screen.getByTestId('rare-add-open'));
    const sheet = screen.getByTestId('rare-add-sheet');
    expect(within(sheet).queryByTestId('rare-pick-2026-10-29-蓝珠天鹅')).toBeNull(); // 已自动入历的不重复列
    const row = within(sheet).getByTestId('rare-pick-2026-10-29-幽影树');
    expect(row.textContent).toContain('异色');
    const prismRow = within(sheet).getByTestId('rare-pick-2026-12-26-帽兜娃娃');
    expect(prismRow.textContent).toContain('异色');
    expect(prismRow.textContent).toContain('棱镜球·附带炫彩');
    expect(prismRow.textContent).not.toContain('异色+炫彩');
    fireEvent.click(row);
    fireEvent.click(within(sheet).getByText('加入日历（1）'));
    const daySheet = screen.getByTestId('rare-day-sheet');
    expect(daySheet.textContent).toContain('幽影树');
    expect(daySheet.textContent).toContain('来自采集记录（玩家勾选）');
    expect(screen.getByTestId('rare-calendar-card')).toHaveTextContent('2 条幸运');
  });

  test('关闭日历：点「收起」退出日历（不退出应用）', () => {
    render(<RareCalendarSection ctx={makeCtx({ snapshots: SNAPSHOTS })} />);
    fireEvent.click(screen.getByTestId('rare-calendar-card'));
    expect(screen.getByTestId('rare-calendar-overlay')).toBeTruthy();
    fireEvent.click(screen.getByTestId('rare-calendar-close'));
    expect(screen.queryByTestId('rare-calendar-overlay')).toBeNull();
  });

  test('手动添加 · 只填日期无时间；只允许异色名单；「毛豆」错字识别帽兜并展示进化链，点选形态才选中', () => {
    render(<RareCalendarSection ctx={makeCtx({ snapshots: SNAPSHOTS })} />);
    fireEvent.click(screen.getByTestId('rare-calendar-card'));
    fireEvent.click(screen.getByTestId('rare-add-open'));
    const sheet = screen.getByTestId('rare-add-sheet');
    fireEvent.click(within(sheet).getByTestId('rare-add-tab-manual'));
    // 没有时间输入
    expect(within(sheet).queryByTestId('rare-manual-time')).toBeNull();
    // 不存在的精灵：没有命中，提交被拦
    fireEvent.change(within(sheet).getByTestId('rare-manual-pet'), { target: { value: '喷火龙' } });
    expect(within(sheet).getByTestId('rare-species-hits').textContent).toContain('没有匹配的异色精灵');
    fireEvent.click(within(sheet).getByText('添加到日历'));
    expect(within(sheet).getByTestId('rare-manual-error').textContent).toContain('请从匹配结果里选择精灵');
    // 错字同音：毛豆 → 帽兜，跳出整条进化链（不直接关面板）
    fireEvent.change(within(sheet).getByTestId('rare-manual-pet'), { target: { value: '毛豆' } });
    const hits = within(sheet).getByTestId('rare-species-hits');
    expect(hits.textContent).toContain('大耳帽兜');
    expect(hits.textContent).toContain('帽兜娃娃');
    expect(hits.textContent).toContain('雪影娃娃');
    expect(hits.textContent).toContain('雪影冰灵');
    fireEvent.click(within(sheet).getByTestId('rare-manual-member-3122'));
    // 选中后仍停留在表单里，显示已选形态的进化链
    const chain = within(sheet).getByTestId('rare-manual-chain');
    expect(chain.textContent).toContain('帽兜娃娃');
    expect(chain.textContent).toContain('大耳帽兜');
    fireEvent.change(within(sheet).getByTestId('rare-manual-date'), { target: { value: '2026-12-01' } });
    fireEvent.click(within(sheet).getByText('添加到日历'));
    const daySheet = screen.getByTestId('rare-day-sheet');
    expect(daySheet.textContent).toContain('帽兜娃娃');
    expect(daySheet.textContent).toContain('2026-12-01 00:00:00');
    expect(daySheet.textContent).toContain('手动添加');
    fireEvent.click(within(daySheet).getByText('删除'));
    expect(screen.getByTestId('rare-calendar-card')).toHaveTextContent('1 条幸运');
  });
});
