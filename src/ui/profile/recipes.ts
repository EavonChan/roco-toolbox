import { CollectNearbySection } from './sections/CollectNearbySection';
import { CollectSection } from './sections/CollectSection';
import { EggGroupSection } from './sections/EggGroupSection';
import { EntriesSection } from './sections/EntriesSection';
import { IdentitySection } from './sections/IdentitySection';
import { NewUserSection } from './sections/NewUserSection';
import { SettingsSection } from './sections/SettingsSection';
import { TodosSection } from './sections/TodosSection';
import { hasData, isNewUser, type SectionDef } from './types';

/**
 * 「我的」页配方（2026-11-28 区块化；2026-11-29 我的页 Phase 1 换成卡片版）。
 *
 * 回退 = 只改 `PROFILE_ACTIVE` 这一行，不动任何组件：
 * - `PROFILE_CARDS_V3`：卡片版首屏（身份 → 蛋仓/小组 → 采集/附近 → 设置 → 本机采集）；
 * - `PROFILE_REORDER_V2`：2026-11-28 重排版（身份 → 待处理 → 三个入口 → 采集 → 设置）；
 * - `PROFILE_STABLE_V1`：重排前的结构快照。
 *
 * 区块之间不互相 import；共享数据从 `ProfilePageContext` 进。
 */
const IDENTITY: SectionDef = {
  id: 'identity',
  title: '身份',
  render: IdentitySection,
};

const TODOS: SectionDef = {
  id: 'todos',
  title: '待处理',
  render: TodosSection,
  // 有数据、取数结束，且至少一项已知（或本机有目标）才出现；
  // 不知道时不写「没有要处理的」，避免把「没取到」当「没有」。
  when: (ctx) =>
    hasData(ctx) &&
    ctx.todos.loaded &&
    (ctx.todos.known || ctx.todos.nearbyTargets > 0),
};

const ENTRIES: SectionDef = {
  id: 'entries',
  title: '三个入口',
  render: EntriesSection,
  when: hasData,
};

const NEW_USER: SectionDef = {
  id: 'new-user',
  title: '新用户空态',
  render: NewUserSection,
  when: isNewUser,
};

/** 蛋仓 / 小组：一行两个小组件卡（Phase 1 首屏第二块）。 */
const EGG_GROUP: SectionDef = {
  id: 'egg-group',
  title: '蛋仓与小组',
  render: EggGroupSection,
  when: hasData,
};

/** 采集 / 附近：一行两个组件卡，点开在整行下方展开历史 / 筛选摘要。 */
const COLLECT_NEARBY: SectionDef = {
  id: 'collect-nearby',
  title: '采集与附近',
  render: CollectNearbySection,
  when: hasData,
};

const COLLECT: SectionDef = {
  id: 'collect',
  title: '采集与同步',
  render: CollectSection,
  when: hasData,
};

const SETTINGS: SectionDef = {
  id: 'settings',
  title: '更多与设置',
  render: SettingsSection,
  // 不设 when：引导 / 导出 / 清空对所有状态都必须可达（新用户也要能看引导）。
  // 「不进首屏」靠配方顺序实现（排在卡片后面），不靠隐藏——隐藏会让新用户永远进不去。
};

/** 重排前的「我的」页结构（拆块后的稳定快照，可整体回退用）。 */
export const PROFILE_STABLE_V1: SectionDef[] = [IDENTITY, ENTRIES, COLLECT, SETTINGS];

/** 2026-11-28 重排后的结构：首屏先回答「我现在什么状态 / 有什么要处理」。 */
export const PROFILE_REORDER_V2: SectionDef[] = [
  IDENTITY,
  TODOS,
  ENTRIES,
  NEW_USER,
  COLLECT,
  SETTINGS,
];

/**
 * 2026-11-29 卡片版首屏（我的页 Phase 1，当前线上口径）：
 * 身份 → 蛋仓/小组 → 采集/附近 → 设置；旧的本机采集面板留在首屏外（「单次采集」滚过去）。
 */
export const PROFILE_CARDS_V3: SectionDef[] = [
  IDENTITY,
  EGG_GROUP,
  COLLECT_NEARBY,
  NEW_USER,
  SETTINGS,
  COLLECT,
];

/** 线上使用哪份配方。回退一行：改成 PROFILE_REORDER_V2 / PROFILE_STABLE_V1。 */
export const PROFILE_ACTIVE: SectionDef[] = PROFILE_CARDS_V3;

export type SectionId = (typeof PROFILE_ACTIVE)[number]['id'];

/** 调试/测试用：按 id 找区块。 */
export function sectionById(recipe: readonly SectionDef[], id: string): SectionDef | undefined {
  return recipe.find((section) => section.id === id);
}
