import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, test } from 'vitest';
import type { SpeciesEntry } from '../../domain/types';
import type { BirthRecord } from '../../shared/birthLog';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../shared/eggWorkflow';
import type { EggParentsInfo } from '../../shared/eggMatching';
import { EggStorePage } from './EggStorePage';

/**
 * S30 页面级用例：整页渲染（三个 tab 一起挂），S0 空 / S1 有数据。
 *
 * 对应验收用例：
 * - A1/A3/A5/A6/A7/A8：蛋仓只读背包快照、显示蛋图/名字/身高/体重/奖牌/来源/状态；
 * - I1/I2/I3 反向：页面不得出现「已换出 / 换蛋中 / 待认领 / 家园蛋」；
 * - B1/B4/B5/B8/B10：生蛋记录两段时间、父母、窝型、删单条、无标注/上架按钮；
 * - D1/D5/D6/D11：左候选 / 右多选 / 完成后移除 / 串窝不可勾；
 * - H4：批量标注确认弹窗数字；
 * - K2/K3：批量挂出确认弹窗数字与状态变化。
 */

const species: SpeciesEntry[] = [
  { key: 'sword', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  { key: 'monkey', gameId: 3002, name: '可爱猿', number: '2', eggGroups: [2] },
  { key: 'lazy', gameId: 3003, name: '白发懒人', number: '3', eggGroups: [4] },
  { key: 'stone', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
];

const parent = (id: string, gameId: number, overrides: Record<string, unknown> = {}) => ({
  id,
  gameId,
  name: id,
  nature: '平和',
  body: '大块头',
  voice: '婉转声',
  ...overrides,
});

const parentsOf = (mother: ReturnType<typeof parent>, fathers: ReturnType<typeof parent>[] = []): EggParentsInfo => ({
  mother,
  ...(fathers.length ? { fathers } : {}),
});

const egg = (id: string, overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id,
  accountId: 'A',
  gameAccountKey: 'uid:1',
  eggGameId: 3001,
  nature: '',
  body: '大块头',
  voice: 'unknown',
  provenance: 'self-bred',
  confidence: 'unknown',
  kind: 'ordinary',
  status: 'available',
  listed: false,
  location: 'bag',
  labelSource: 'unknown',
  heightCm: 31,
  weightGrams: 18_800,
  ...overrides,
});

const record = (id: string, parents: EggParentsInfo, overrides: Partial<BirthRecord> = {}): BirthRecord => ({
  id,
  accountId: 'A',
  gameAccountKey: 'uid:1',
  eggGameId: parents.mother?.gameId ?? 3001,
  nestKey: `nest-${id}`,
  parents,
  firstSeenAt: Date.UTC(2026, 11, 6, 6, 30),
  lastConfirmedAt: Date.UTC(2026, 11, 6, 6, 30),
  takenAt: Date.UTC(2026, 11, 6, 7, 0),
  takenAtSource: 'patrol',
  takenAtApprox: true,
  ...overrides,
});

function stateS1(): EggWorkflowState {
  return {
    ...emptyEggWorkflow(),
    eggs: [
      egg('annotated', {
        nature: '平和', body: '大块头', voice: '婉转声',
        provenance: 'self-bred', greenNest: true, labelSource: 'manual', confidence: 'manual',
        parents: parentsOf(parent('annotated-m', 3001), [parent('annotated-f', 3004)]),
      }),
      egg('batch-peer', { eggGameId: 3001 }),
      egg('pending', { eggGameId: 3002 }),
      egg('chuanwo', {
        eggGameId: 3003, nature: '平和', body: '大块头', voice: '婉转声',
        provenance: 'external', chuanwo: true, labelSource: 'manual', confidence: 'manual',
      }),
    ],
    birthLog: [
      record('r1', parentsOf(parent('monkey-m', 3002), [parent('stone-f', 3004)]), {
        firstSeenAt: Date.UTC(2026, 11, 6, 6, 30),
        takenAt: Date.UTC(2026, 11, 6, 7, 0),
      }),
      record('r2', parentsOf(parent('monkey-m2', 3002, { nature: '固执' }), [parent('stone-f2', 3004, { nature: '固执' })]), {
        firstSeenAt: Date.UTC(2026, 11, 6, 6, 40),
        takenAt: Date.UTC(2026, 11, 6, 8, 19),
        takenAtSource: 'capture',
        takenAtApprox: false,
      }),
      record('r3', parentsOf(parent('sword-m', 3001), [parent('stone-f3', 3004)])),
    ],
  };
}

function Harness({ initial, listedEggIds, hiddenEggIds, initialSelectedId }: {
  initial: EggWorkflowState;
  listedEggIds?: ReadonlySet<string>;
  hiddenEggIds?: ReadonlySet<string>;
  initialSelectedId?: string | null;
}) {
  const [state, setState] = useState(initial);
  return (
    <EggStorePage
      state={state}
      accountId="A"
      gameAccountKey="uid:1"
      species={species}
      listedEggIds={listedEggIds}
      hiddenEggIds={hiddenEggIds}
      initialSelectedId={initialSelectedId}
      onChange={setState}
    />
  );
}

const renderPage = (initial: EggWorkflowState = stateS1()) => {
  render(<Harness initial={initial} />);
  const onlyTradable = screen.getByTestId('egg-stock-only-tradable');
  if (onlyTradable.getAttribute('aria-checked') === 'true') fireEvent.click(onlyTradable);
};

/** 保留默认「只看可上架」状态，用于 C2 / 持久化用例。 */
const renderDefaultPage = (initial: EggWorkflowState = stateS1()) =>
  render(<Harness initial={initial} />);

beforeEach(() => {
  window.localStorage.clear();
});

const cardOf = (id: string): HTMLElement => {
  const card = screen.getAllByTestId('egg-stock-card').find((item) => item.getAttribute('data-egg-id') === id);
  if (!card) throw new Error(`找不到蛋卡 ${id}`);
  return card;
};

/* ─────────── S0 ─────────── */

test('S0：三个 tab 都在；蛋仓 / 生蛋记录 / 待标注各自显示空态', () => {
  renderPage(emptyEggWorkflow());
  expect(screen.getByTestId('egg-store-tabs')).toBeTruthy();
  expect(screen.getByTestId('egg-stock-empty')).toHaveTextContent('还没有采集到背包蛋');
  fireEvent.click(screen.getByTestId('egg-store-tab-birth'));
  expect(screen.getByTestId('birth-log-empty')).toHaveTextContent('还没有生蛋记录');
  fireEvent.click(screen.getByTestId('egg-store-tab-pending'));
  expect(screen.getByTestId('pending-empty')).toHaveTextContent('现在没有待标注的蛋');
});

/* ─────────── A 组 + I 组 ─────────── */

test('S1 蛋仓：每颗蛋显示蛋图/名字/身高/体重/体型与声音奖牌/来源/状态', () => {
  renderPage();
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(4);

  const annotated = cardOf('annotated');
  expect(within(annotated).getByTestId('egg-card-self-bred')).toHaveTextContent('自产');
  expect(annotated).toHaveTextContent('圣剑侍从');
  expect(within(annotated).getByTestId('egg-card-measure')).toHaveTextContent('0.310 m');
  expect(within(annotated).getByTestId('egg-card-measure')).toHaveTextContent('18.800 kg');
  expect(within(annotated).getByTestId('egg-body-medal')).toHaveAttribute('alt', '大块头');
  expect(within(annotated).getByTestId('egg-voice-medal')).toHaveAttribute('alt', '婉转声');
  expect(within(annotated).queryByTestId('egg-card-source')).toBeNull();
  expect(within(annotated).getByTestId('egg-card-status')).toHaveTextContent('未上架');

  const unlabeled = cardOf('batch-peer');
  expect(within(unlabeled).getByTestId('egg-voice-unlabeled')).toHaveTextContent('—');
  expect(within(cardOf('chuanwo')).getByTestId('egg-card-chuanwo')).toHaveTextContent('串窝');
});

test('S1 蛋仓：顶部工具行只保留批量挂出，待标注入口已移除（2026-12-08 标注）', () => {
  renderPage();
  expect(screen.getByTestId('egg-batch-list')).toHaveTextContent('批量挂出');
  expect(screen.queryByTestId('egg-pending-link')).toBeNull();
});

test('C2：默认只看可上架；关闭后恢复串窝 / 未标注，切页保持', () => {
  const first = renderDefaultPage();
  const toggle = screen.getByTestId('egg-stock-only-tradable');
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(1);
  expect(screen.queryByTestId('egg-stock-card')?.getAttribute('data-egg-id')).toBe('annotated');

  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(4);
  expect(screen.getAllByTestId('egg-stock-card').some((card) => card.getAttribute('data-egg-id') === 'chuanwo')).toBe(true);
  expect(within(cardOf('batch-peer')).getByTestId('egg-card-status')).toHaveAttribute('data-tradable', 'pending');
  expect(within(cardOf('batch-peer')).getByTestId('egg-card-status')).toHaveTextContent('待标注');
  expect(within(cardOf('chuanwo')).getByTestId('egg-card-chuanwo')).toHaveTextContent('串窝');

  first.unmount();
  renderDefaultPage();
  expect(screen.getByTestId('egg-stock-only-tradable')).toHaveAttribute('aria-checked', 'false');
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(4);
});

test('C1：折叠 / 展开状态按账号持久化，切页回来保持', () => {
  const first = renderDefaultPage();
  const toggle = screen.getByTestId('egg-stock-tools-toggle');
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('egg-stock-grid')).toHaveAttribute('data-collapsed', 'true');

  first.unmount();
  renderDefaultPage();
  expect(screen.getByTestId('egg-stock-tools-toggle')).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('egg-stock-grid')).toHaveAttribute('data-collapsed', 'true');
});

test('AC-A4 页面：采集快照无效时提示数据可能过期', () => {
  render(
    <EggStorePage
      state={stateS1()}
      accountId="A"
      gameAccountKey="uid:1"
      species={species}
      onChange={() => {}}
      stale
    />,
  );
  expect(screen.getByTestId('egg-store-stale')).toBeTruthy();
});

test('反向：蛋仓 / 生蛋记录 / 待标注页不得出现已换出、换蛋中、待认领、家园蛋', () => {
  renderPage();
  expect(screen.queryByText(/已换出|换蛋中|待认领|家园蛋/)).toBeNull();
  fireEvent.click(screen.getByTestId('egg-store-tab-birth'));
  expect(screen.queryByText(/已换出|换蛋中|待认领|家园蛋/)).toBeNull();
  fireEvent.click(screen.getByTestId('egg-store-tab-pending'));
  expect(screen.queryByText(/已换出|换蛋中|待认领|家园蛋/)).toBeNull();
});

test('AC-A6/A7：蛋详情只有标注，没有上架/下架按钮；外观不出现送人状态', () => {
  renderPage();
  fireEvent.click(cardOf('annotated'));
  const detail = screen.getByTestId('egg-detail');
  expect(within(detail).queryByRole('button', { name: /挂出|下架|上架|送人/ })).toBeNull();
  expect(screen.getByTestId('egg-detail-label')).toHaveTextContent('标注此蛋');
  expect(within(detail).queryByText(/送人|待送出/)).toBeNull();
});

/* ─────────── B 组 ─────────── */

test('S1 生蛋记录：两段取蛋时间（巡查发现标约 / 采集）、父母、窝型都在；没有标注/上架按钮', () => {
  renderPage();
  fireEvent.click(screen.getByTestId('egg-store-tab-birth'));
  const rows = screen.getAllByTestId('birth-record');
  expect(rows).toHaveLength(3);
  const page = screen.getByTestId('birth-log-page');
  expect(within(page).queryByRole('button', { name: /标注|挂出|上架/ })).toBeNull();

  const patrol = rows.find((row) => row.textContent?.includes('（巡查发现）'));
  expect(patrol).toBeTruthy();
  expect(within(patrol!).getByTestId('birth-taken-at')).toHaveTextContent('取蛋 约 ');
  expect(within(patrol!).getByTestId('birth-first-seen')).toHaveTextContent('发现 ');
  expect(within(patrol!).getByTestId('birth-parents')).toHaveTextContent('父母：monkey-m × stone-f');
  expect(within(patrol!).getByTestId('birth-nest')).toHaveTextContent(/绿窝|普窝|窝型未知/);

  const captured = rows.find((row) => row.textContent?.includes('（采集）'));
  expect(captured).toBeTruthy();
});

test('AC-B8：生蛋记录可删单条；删除只影响记录，不影响蛋仓', () => {
  renderPage();
  fireEvent.click(screen.getByTestId('egg-store-tab-birth'));
  const rows = screen.getAllByTestId('birth-record');
  fireEvent.click(within(rows[0]).getByTestId('birth-delete'));
  fireEvent.click(within(rows[0]).getByTestId('birth-delete-confirm'));
  expect(screen.getAllByTestId('birth-record')).toHaveLength(2);
  fireEvent.click(screen.getByTestId('egg-store-tab-stock'));
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(4);
});

/* ─────────── D / E 组 ─────────── */

test('S1 待标注：左列候选父母、右列待标注蛋；串窝蛋单独区且不可勾', () => {
  renderPage();
  fireEvent.click(screen.getByTestId('egg-store-tab-pending'));
  expect(screen.getByTestId('egg-store-tab-pending')).toHaveTextContent('待标注2');
  expect(screen.getAllByTestId('pending-pair')).toHaveLength(3);
  expect(screen.getAllByTestId('pending-egg')).toHaveLength(2);
  expect(screen.getByTestId('pending-chuanwo')).toHaveTextContent('串窝');
  expect(screen.getByTestId('pending-chuanwo')).not.toHaveTextContent('本批剩');
  const chuanwo = screen.getByTestId('pending-chuanwo-egg');
  expect(within(chuanwo).queryByRole('checkbox')).toBeNull();
});

test('蛋仓只留未挂出、未下单、未完成的蛋；其余不显示', () => {
  const state = { ...emptyEggWorkflow(), eggs: [
    egg('A', { eggGameId: 3005, listed: true, nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', parents: parentsOf(parent('am', 3005), [parent('af', 3005)]) }),
    egg('B', { eggGameId: 3005, nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', parents: parentsOf(parent('bm', 3005), [parent('bf', 3005)]) }),
    egg('C', { eggGameId: 3005, nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', parents: parentsOf(parent('cm', 3005), [parent('cf', 3005)]) }),
    egg('D', { eggGameId: 3005, nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual', parents: parentsOf(parent('dm', 3005), [parent('df', 3005)]) }),
  ] };
  const hidden = new Set(['A', 'B', 'C']);
  render(<Harness initial={state} hiddenEggIds={hidden} />);
  fireEvent.click(screen.getByTestId('egg-stock-only-tradable'));
  expect(screen.getByTestId('egg-store-tab-stock')).toHaveTextContent('蛋仓1');
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(1);
  expect(cardOf('D')).toBeTruthy();
  for (const id of ['A', 'B', 'C']) {
    expect(document.querySelector(`[data-testid="egg-stock-card"][data-egg-id="${id}"]`)).toBeNull();
  }
  expect(within(cardOf('D')).getByTestId('egg-card-status')).toHaveTextContent('未上架');
});

test('服务端没有 listing 时，本地 listed 不能冒充已上架', () => {
  const state = { ...emptyEggWorkflow(), eggs: [egg('local-listed', {
    body: '大块头', voice: 'unknown', labelSource: 'system', listed: true,
    parents: parentsOf(parent('ll2-m', 3001), [parent('ll2-f', 3004)]),
  })] };
  render(<Harness initial={state} listedEggIds={new Set()} />);
  fireEvent.click(screen.getByTestId('egg-stock-only-tradable'));
  expect(document.querySelector('[data-testid="egg-card-tradable"]')).toBeNull();
  expect(within(cardOf('local-listed')).getByTestId('egg-card-status')).toHaveTextContent('待标注');
});

test('已上架的蛋在详情里标注只读', () => {
  const state = {
    ...emptyEggWorkflow(),
    eggs: [egg('listed-label', {
      nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'system', listed: true,
      parents: parentsOf(parent('ll-m', 3001), [parent('ll-f', 3004)]),
    })],
  };
  render(<Harness initial={state} initialSelectedId="listed-label" />);
  expect(screen.queryByTestId('egg-detail-label')).toBeNull();
  expect(screen.getByText('已上架，标注只读')).toBeInTheDocument();
});

test('已上架的蛋不进待标注，卡面显示已上架', () => {
  const state = {
    ...emptyEggWorkflow(),
    eggs: [egg('listed-pending', {
      body: '大块头', voice: 'unknown', labelSource: 'system', listed: true,
      parents: parentsOf(parent('lp-m', 3001), [parent('lp-f', 3004)]),
    })],
  };
  renderPage(state);
  expect(screen.getByTestId('egg-store-tab-pending')).toHaveTextContent('待标注0');
  expect(document.querySelector('[data-testid="egg-stock-card"][data-egg-id="listed-pending"]')).toBeNull();
});

test('系统标注缺声音：进待标注，详情写明父母无声音数据', () => {
  const state = {
    ...emptyEggWorkflow(),
    eggs: [egg('system-voice', {
      nature: '平和', body: '大块头', voice: 'unknown', labelSource: 'system',
      parents: parentsOf(
        parent('voice-m', 3001, { voice: 'unknown', voiceDb: undefined }),
        [parent('voice-f', 3004, { voice: 'unknown', voiceDb: undefined })],
      ),
    })],
  };
  renderPage(state);
  const tab = screen.getByTestId('egg-store-tab-pending');
  expect(tab).toHaveTextContent('待标注1');
  fireEvent.click(tab);
  expect(screen.getAllByTestId('pending-egg')).toHaveLength(1);
  fireEvent.click(screen.getByTestId('pending-egg-open'));
  expect(screen.getByTestId('egg-detail-voice-reason')).toHaveTextContent('父母无声音数据');
});

test('待标注列表里的蛋可以直接打开标注编辑器', () => {
  renderPage();
  fireEvent.click(screen.getByTestId('egg-store-tab-pending'));
  fireEvent.click(screen.getAllByTestId('pending-egg-open')[0]);
  expect(screen.getByTestId('egg-detail')).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('egg-detail-label'));
  expect(screen.getByTestId('egg-label-editor')).toBeInTheDocument();
});

test('AC-D5/D6：选一对父母 + 勾一颗蛋 → 完成标注；蛋从待标注消失、配对重算', () => {
  renderPage();
  fireEvent.click(screen.getByTestId('egg-store-tab-pending'));
  fireEvent.click(screen.getAllByTestId('pending-pair')[0]);
  fireEvent.click(screen.getByLabelText('选择 可爱猿的蛋'));
  fireEvent.click(screen.getByTestId('pending-complete'));
  expect(screen.queryByLabelText('选择 可爱猿的蛋')).toBeNull();
  expect(screen.getAllByTestId('pending-egg').map((egg) => egg.getAttribute('data-egg-id'))).not.toContain('pending');
  expect(screen.getByTestId('egg-store-notice')).toHaveTextContent('已标注 1 颗');

  fireEvent.click(screen.getByTestId('egg-store-tab-stock'));
  fireEvent.click(cardOf('pending'));
  expect(screen.getByTestId('egg-detail-label-source')).toHaveTextContent('手动标注');
  expect(screen.getByTestId('egg-detail-parents')).toBeTruthy();
});

test('D1：绿窝蛋选项保持单选行为，并显示图标 + 文字', () => {
  renderPage();
  expect(within(cardOf('annotated')).getByTestId('egg-card-green-nest')).toBeInTheDocument();
  fireEvent.click(cardOf('annotated'));
  fireEvent.click(screen.getByTestId('egg-detail-label'));
  const editor = screen.getByTestId('egg-label-editor');
  const label = within(editor).getByText('绿窝蛋').closest('label');
  expect(label).not.toBeNull();
  expect(within(label as HTMLElement).getByTestId('egg-label-green-nest-icon')).toBeInTheDocument();
  const checkbox = within(label as HTMLElement).getByRole('checkbox');
  expect(checkbox).toBeChecked();
  fireEvent.click(checkbox);
  expect(checkbox).not.toBeChecked();
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByTestId('egg-detail-label'));
  expect(screen.getAllByText('绿窝').length).toBeGreaterThan(0);
});

test('E：父母卡两列同宽，分层显示性别性格 / 物种 / 蛋组', () => {
  const initial = stateS1();
  const annotated = initial.eggs.find((item) => item.id === 'annotated')!;
  annotated.parents = {
    mother: parent('mother-1', 3001, { name: '母本' }),
    fathers: [parent('father-1', 3004, { name: '父本' })],
  };
  renderPage(initial);
  fireEvent.click(cardOf('annotated'));
  const parentCards = screen.getAllByTestId('egg-detail-parent');
  expect(parentCards).toHaveLength(2);
  expect(parentCards[0]).toHaveTextContent('♀');
  expect(parentCards[0]).toHaveTextContent('平和');
  expect(parentCards[0]).toHaveTextContent('母本');
  expect(parentCards[0]).not.toHaveTextContent('蛋组未知');
  expect(parentCards[1]).toHaveTextContent('♂');
  expect(parentCards[1]).toHaveTextContent('父本');
  expect(screen.getByTestId('egg-detail-parents').querySelector('.grid-cols-2')).not.toBeNull();
});

test('AC-E8：串窝蛋可从待标注区打开详情手动标注，串窝标保留', () => {  renderPage();
  fireEvent.click(screen.getByTestId('egg-store-tab-pending'));
  fireEvent.click(screen.getByTestId('pending-chuanwo-egg'));
  expect(screen.getByTestId('egg-detail-chuanwo')).toHaveTextContent('串窝');
  expect(screen.getByTestId('egg-detail-label')).toHaveTextContent('标注此蛋');
  fireEvent.click(screen.getByTestId('egg-detail-label'));
  fireEvent.click(screen.getByTestId('egg-detail-label'));
  expect(screen.getByTestId('egg-detail-chuanwo')).toHaveTextContent('串窝');
  expect(screen.getByTestId('egg-detail-label-source')).toHaveTextContent('手动标注');
});

/* ─────────── H 组 ─────────── */

test('AC-H4：批量标注确认弹窗写明改 N 颗、跳过 M 颗（已标注 K / 待标注 J）', () => {
  renderPage();
  fireEvent.click(cardOf('annotated'));
  fireEvent.click(screen.getByTestId('egg-detail-batch-label'));
  expect(screen.getByTestId('egg-batch-label-text')).toHaveTextContent('将改 1 颗，跳过 1 颗（已标注 1 / 待标注 0）');
  fireEvent.click(screen.getByTestId('egg-batch-label-confirm'));
  expect(screen.getByTestId('egg-store-notice')).toHaveTextContent('已更新 1 颗，跳过 1 颗（已标注 1 / 待标注 0）');
  fireEvent.click(cardOf('batch-peer'));
  expect(screen.getByTestId('egg-detail-nature')).toHaveTextContent('平和');
});

/* ─────────── K 组 ─────────── */

test('AC-K2/K3：批量挂出只挂符合条件的蛋，弹窗给出 N/M/已标注/待标注', () => {
  renderPage();
  fireEvent.click(screen.getByTestId('egg-batch-list'));
  expect(screen.getByTestId('egg-batch-list-text')).toHaveTextContent('将挂出 1 颗，跳过 3 颗（已标注 1 / 待标注 2）');
  expect(screen.getByTestId('egg-batch-list-sheet')).toHaveTextContent('串窝 1');
  fireEvent.click(screen.getByTestId('egg-batch-list-confirm'));
  expect(document.querySelector('[data-testid="egg-stock-card"][data-egg-id="annotated"]')).toBeNull();
  // 串窝 / 未标注的蛋不动；蛋仓仍展示，但标出不可交易原因
  expect(within(cardOf('chuanwo')).getByTestId('egg-card-status')).toHaveTextContent('串窝');
  expect(within(cardOf('batch-peer')).getByTestId('egg-card-status')).toHaveTextContent('待标注');
});

test('异色 / 首领蛋留在蛋仓（库存），标「不可交易」且不进批量挂出候选', () => {
  const state: EggWorkflowState = {
    ...emptyEggWorkflow(),
    eggs: [
      egg('ok', {
        nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual',
        parents: parentsOf(parent('ok-m', 3001), [parent('ok-f', 3004)]),
      }),
      egg('shiny', {
        nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual',
        kind: 'shiny', specialCategory: 'shiny',
      }),
      egg('boss', {
        nature: '平和', body: '大块头', voice: '婉转声', labelSource: 'manual',
        kind: 'special', specialCategory: 'boss',
      }),
    ],
  };
  renderPage(state);

  // 不可交易的蛋仍然是库存：三张卡都在，只是状态写原因。
  expect(screen.getAllByTestId('egg-stock-card')).toHaveLength(3);
  expect(within(cardOf('shiny')).getByTestId('egg-card-status')).toHaveTextContent('异色');
  expect(within(cardOf('boss')).getByTestId('egg-card-status')).toHaveTextContent('特殊');
  expect(within(cardOf('ok')).getByTestId('egg-card-status')).toHaveTextContent('未上架');

  // 批次只算可交易的那颗；异色 / 特殊各单列原因。
  fireEvent.click(screen.getByTestId('egg-batch-list'));
  expect(screen.getByTestId('egg-batch-list-text')).toHaveTextContent('将挂出 1 颗，跳过 2 颗');
  const sheet = screen.getByTestId('egg-batch-list-sheet');
  expect(sheet).toHaveTextContent('异色 1');
  expect(sheet).toHaveTextContent('特殊 1');
  fireEvent.click(screen.getByTestId('egg-batch-list-confirm'));
  expect(document.querySelector('[data-testid="egg-stock-card"][data-egg-id="ok"]')).toBeNull();
  expect(within(cardOf('shiny')).getByTestId('egg-card-status')).toHaveTextContent('异色');
  expect(within(cardOf('boss')).getByTestId('egg-card-status')).toHaveTextContent('特殊');
});

test('AC-K4：右侧开关折叠「同种蛋」，收起后每个精灵只留一张卡（2026-12-08 标注）', () => {
  renderPage();
  const grid = screen.getByTestId('egg-stock-grid');
  expect(grid).toHaveAttribute('data-collapsed', 'false');
  const before = grid.querySelectorAll('[data-testid="egg-stock-card"]').length;

  fireEvent.click(screen.getByTestId('egg-stock-tools-toggle'));
  expect(screen.getByTestId('egg-stock-grid')).toHaveAttribute('data-collapsed', 'true');
  const after = screen.getByTestId('egg-stock-grid').querySelectorAll('[data-testid="egg-stock-card"]').length;
  expect(after).toBeLessThanOrEqual(before);
  // 工具行本身不受影响
  expect(screen.getByTestId('egg-batch-list')).toBeTruthy();

  fireEvent.click(screen.getByTestId('egg-stock-tools-toggle'));
  expect(screen.getByTestId('egg-stock-grid')).toHaveAttribute('data-collapsed', 'false');
});

test('AC-K5：折叠后组卡只显示头像 / 名字 / N颗，点开在下方展开子卡（2026-12-08 标注）', () => {
  renderPage();
  fireEvent.click(screen.getByTestId('egg-stock-tools-toggle'));

  const groups = screen.getAllByTestId('egg-stock-group');
  expect(groups.length).toBeGreaterThan(0);
  expect(within(groups[0]).getByTestId('egg-stock-group-count')).toHaveTextContent('颗');
  // 组卡不带奖牌 / 尺寸行
  expect(within(groups[0]).queryByTestId('egg-body-medal')).toBeNull();
  expect(within(groups[0]).queryByTestId('egg-card-measure')).toBeNull();

  const cardsBefore = screen.getAllByTestId('egg-stock-card').length;
  fireEvent.click(groups[0]);
  expect(screen.getAllByTestId('egg-stock-card').length).toBeGreaterThan(cardsBefore);
  fireEvent.click(screen.getAllByTestId('egg-stock-group')[0]);
  expect(screen.getAllByTestId('egg-stock-card').length).toBe(cardsBefore);
});
