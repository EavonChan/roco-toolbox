import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GRADE_BODY, GRADE_VOICE, type MotherGroup, type PetGrade, type TargetMode } from '../domain/petFilters';
import type { OwnedPet } from '../domain/types';
import { species as catalogSpecies } from '../data/catalog';
import {
  effectiveMotherVoices,
  isChainCollected as chainCollectedBy,
  isQualifiedMother as isQualifiedMotherBy,
  motherVoicesForMode,
  type MotherCriteria,
} from '../domain/motherCriteria';
import { useLandscape, useViewportWidth, useWideLandscape } from './useWideLandscape';
import { PetAvatar } from './PetAvatar';
import { PetCardLayout, type PetCardStatus } from './PetCardLayout';
import { shouldUseThreeColumnsEstimated } from './motherColumnLayout';
import {
  eggGroupRowCapacity,
} from './motherEggGroupPacking';
import { SearchField } from './primitives/SearchField';
import { InlineMultiSelect } from './primitives/InlineMultiSelect';
import { useNoScrollThrough } from './primitives/useNoScrollThrough';
import { SegmentedControl } from './primitives/SegmentedControl';
import { useFirstScreenStagger } from './primitives/useStagger';
import { setPersonalQuery, usePersonalList } from './listViewStore';
import {
  getMotherCriteria,
  setMotherCriteria,
  useMotherCriteria,
} from './motherCriteriaStore';
import { useCoverageFilter } from './coverageFilterStore';
import {
  mergeMotherPlan,
  toggleMotherPlan,
  useMotherPlan,
} from './motherPlanStore';
import { createNaturesResolver, eggNatures } from '../domain/recommendedNatures';
import { useNatureOverrides } from './natureOverrideStore';
import { RecommendedNatureEditor } from './RecommendedNatureEditor';
import { MotherCriteriaMedals, selectedGradesFor } from './MotherCriteriaMedals';
import { findMotherGapFill, type GapFill } from '../domain/gapFill';
import type { MotherNestAccount } from '../domain/motherNest';
import { GapFillDialog, type GapTargetView } from './GapFillDialog';
import { setMarketIntent } from './market/marketIntent';
import { gapMarketIntentOf } from './market/gapMarketIntent';
import { setDemandDraftIntent } from './market/demandDraftIntent';
import { MotherCollectingView } from './plan/MotherCollectingView';
import type { NavigationIntent } from './navigation';
import {
  MOTHER_OVERSCAN_ROWS,
  estimateAutoFitColumns,
  fallbackMotherRowMetrics,
  fallbackMotherSectionBounds,
  findMotherScrollContainer,
  localMotherRowWindow,
  measureAutoFitColumns,
  readWindowScrollY,
  sectionWindowPadding,
  type MotherRowWindow,
} from './motherChainVirtual';

/** 未收集母本的跨号/本号补法摘要（卡片角标与顶部统计共用）。 */
export interface MotherFillRoute {
  /** 真实概率：性格 × 出母 */
  chance: number;
  /** 跨号来源；本号直配为空 */
  sourceAccount?: string;
  /** 本号自己配（true）还是别的号传蛋（false） */
  self: boolean;
}

/** 点「查看」带到精灵背包的筛选：进化链名 + 标签（不再带身高范围，见 jumpBase）。 */
export interface MotherInventoryJump {
  name: string;
  tags: string[];
}

export interface MotherViewProps {
  owned: OwnedPet[];
  /**
   * 全部账号的精灵（账号筛选之前）。
   *
   * 2026-12-05 用户口径：筛选到单个号时，「未收集 / 别的号能补」的卡上，
   * 别的号已经收到同性格合格母本的也要显示绿色——绿色是「已收集」，不是「本号已有」。
   */
  allOwned?: OwnedPet[];
  /** 蛋搜索索引（`egg:<蛋物种 gameId>` → 归属这颗蛋的全部形态名 + 图鉴号） */
  searchIndex: Map<string, string>;
  eggGroupNames: Record<number, string>;
  motherGroups: MotherGroup[];
  mode: TargetMode;
  /** 从收集页直达的状态（未收集 / 收集中 / 已收集）；计划分区独立展示 */
  status?: 'missing' | 'collecting' | 'collected';
  /** 点卡片底部「查看」：带到精灵背包的筛选条件 */
  onOpenInventory?: (jump: MotherInventoryJump) => void;
  /** 母本配窝建议（与看板同一份口径）：未收集卡点开悬浮窗时找「本号直配 / 跨号传蛋」 */
  motherSuggestions?: ReadonlyMap<string, MotherNestAccount>;
  /** 当前选中的号（悬浮窗按号的顺序找线） */
  accountNames?: readonly string[];
  /** 悬浮窗目标卡：目标说明与奖牌图标 */
  gapTarget?: {
    label: string;
    bodyMedal: string | null;
    /** 声音目标标签（+100 / -100 / 婉转声 / 粗嗓门）：悬浮窗按它区分满分与双牌 */
    voiceTarget?: string | null;
    voiceDb: number | null;
    weightPercent: number | null;
  };
  /** 收集中页的返回 / 去换蛋引导 */
  onNavigate?: (intent: NavigationIntent) => void;
  /** 收集页右侧筛选栏是否收起：收起后才考虑把蛋组排成三列（2026-11-21 用户口径） */
  filterCollapsed?: boolean;
}

/** 链清单的收/未收开关（2026-10-06 用户拍板：由「只看未收集」开关改成两态分段） */
const CHAIN_FILTERS = [
  { value: 'uncollected', label: '未收集' },
  { value: 'collecting', label: '收集中' },
  { value: 'collected', label: '已收集' },
] as const;
type ChainFilter = (typeof CHAIN_FILTERS)[number]['value'];
/** 没有推荐性格时的稳定空数组：避免每次查表都新建（保持引用一致） */
const EMPTY_NATURES: readonly string[] = [];
/** 空列表 / 缺省 props 的稳定引用：避免 memo 行被每次新建的 [] / new Map() 打破浅比较 */
const EMPTY_ACCOUNT_NAMES: readonly string[] = [];
const EMPTY_PETS: readonly OwnedPet[] = [];
const EMPTY_EGG_GROUP_LABELS: readonly string[] = [];
const EMPTY_SUGGESTIONS: ReadonlyMap<string, MotherNestAccount> = new Map();

/** 2026-12-02: 未收集/已收集排序档位（收集中不改） */
const SORT_OPTIONS = [
  { value: 'group', label: '按蛋组' },
  { value: 'number', label: '按图鉴号' },
] as const;
type ChainSort = (typeof SORT_OPTIONS)[number]['value'];

/** 母本卡与组标题共用同一套自适应列模板，避免标题 4 列、卡片 7 列错位（RV-97）。 */
const MOTHER_CARD_GRID_COLUMNS = 'repeat(auto-fit, minmax(44px, 1fr))';
/**
 * 2026-12-19 PERF3：长列表改为按分区局部行窗口挂载（替代旧「首帧 2 组 + 空闲补齐 + 骨架」）。
 * 现行母本卡固定 104px 高 + gap-1(4px)；竖屏 / 横屏一致，不再取已被 RV-97/106 撤掉的旧大卡高度。
 */
const MOTHER_ROW_METRICS = fallbackMotherRowMetrics();
/** 母本整屏 stagger 用连续 delay（0,35,70,…）；不沿用其它页的 12 步封顶 */
const MOTHER_STAGGER_MAX_DELAY_STEPS = Number.POSITIVE_INFINITY;
/** 与现行 CSS 一致：.mother-chain-list 横屏 ≥1000px 两列，收起筛选够宽时三列；分区间 gap-2 = 8px */
const MOTHER_SECTION_GRID_GAP_PX = 8;

/**
 * 分区局部窗口的合法化：允许空窗口（完全在视口上方 / 下方）保留在原位，
 * 不能用全局窗口的 clamp（它会把「上方空窗口 rows..rows」压成最后一行又挂出来）。
 */
function normalizeSectionWindow(window: MotherRowWindow, totalRows: number): MotherRowWindow {
  if (totalRows <= 0) return { startRow: 0, endRow: 0 };
  const startRow = Math.max(0, Math.min(window.startRow, totalRows));
  const endRow = Math.max(startRow, Math.min(window.endRow, totalRows));
  return { startRow, endRow };
}

/**
 * 母本视角：
 *
 * - **已收集**：按满分四档各自一节（与看板的四档计数同口径），行是两列紧凑卡（PetCard）；
 * - **计划收集**：用户从「待补齐母本」里挑出来的待办（存 localStorage / 随备份走），
 *   自动判定达成（该链已有合格母本）并支持「清除已达成」；
 * - **待补齐母本**：所有还没有合格母本的链（无母本 ∪ 有母本但不够档），
 *   默认收起、可搜索、勾选即加入计划；
 * - **收集中**（2026-11-20 好友 UI）：挑中的链按收集计划卡展示求蛋进度，
 *   与小组需求联动，可直接发布 / 查看。
 */
export function MotherView({
  owned,
  allOwned,
  searchIndex,
  eggGroupNames,
  motherGroups,
  mode,
  status,
  onOpenInventory,
  motherSuggestions,
  accountNames = EMPTY_ACCOUNT_NAMES,
  gapTarget,
  onNavigate,
  filterCollapsed = false,
}: MotherViewProps) {
  /** 「未收集母本怎么补」悬浮窗（2026-11-19 用户口径）：与看板共用同一块内容 */
  const [gapDialog, setGapDialog] = useState<{ chainKey: string; target: GapTargetView; fill: GapFill } | null>(
    null,
  );
  const plan = useMotherPlan();
  const criteria = useMotherCriteria();
  /**
   * 2026-12-02 用户口径：母本达标判定与看板「目标奖牌组合」共用同一档。
   * 共享档位为空（旧数据 / 云端清空）时才回退到母本自己的旧口径。
   */
  const coverageFilter = useCoverageFilter();
  const sharedGrade = (coverageFilter.grades[0] ?? null) as PetGrade | null;
  const natureOverrides = useNatureOverrides();
  /** 推荐性格解析器：蛋覆盖 → 图鉴 PVP → 种族值兜底（与小组同一口径） */
  const naturesOf = useMemo(
    () => createNaturesResolver({ species: catalogSpecies, overrides: natureOverrides }),
    [natureOverrides],
  );
  const [natureEditorOpen, setNatureEditorOpen] = useState(false);
  // 搜索是本次会话的临时查看条件（切页保留、重启清空）
  const query = usePersonalList('mothers').query;
  const setQuery = (value: string) => setPersonalQuery('mothers', value);
  // 默认看「未收集」（待补齐才是主场景；看板「母本全收集」卡跳过来也是它）
  const [chainFilter, setChainFilter] = useState<ChainFilter>('uncollected');
  /** 2026-12-02: 排序档位，默认按蛋组（原行为） */
  const [chainSort, setChainSort] = useState<ChainSort>('group');
  /**
   * 首屏蛋组数（2026-11-21 用户口径）：宽横屏 10 组；4:3 这类 1000px 起的横屏给 6 组，
   * 避免只渲染 2 组、半屏空白；竖屏仍是 2 组。
   */
  const wideLandscape = useWideLandscape();
  /** 2026-12-02 整块打包：横屏每行容量按可用宽度反推，竖屏固定 4 */
  const landscape = useLandscape();
  /* 窗口变化要重算每行容量（REV RV-2）：不能只在渲染那一下读 innerWidth */
  const viewportWidth = useViewportWidth();
  /** 2026-12-05：展开筛选时左侧只剩约 2/3（手机横屏）或扣掉 22rem 右栏（宽屏），
      容量要按左栏实际宽度算，否则卡片被压到 50px 宽。 */
  const filterRailWidth = wideLandscape ? 22 * 16 : viewportWidth / 3;
  const usableForCards = landscape && !filterCollapsed
    ? Math.max(0, viewportWidth - filterRailWidth)
    : viewportWidth;
  /** 排版用的容量：按左栏实际宽度算，展开筛选时少排几列，卡片不被压扁。 */
  const eggGroupCapacity = eggGroupRowCapacity({ landscape, viewportWidth: usableForCards });

  // 收集页的「未收集 / 收集中 / 已收集」直达：同步到本页的状态开关
  useEffect(() => {
    if (status === 'missing') setChainFilter('uncollected');
    else if (status === 'collecting') setChainFilter('collecting');
    else if (status === 'collected') setChainFilter('collected');
  }, [status]);

  /**
   * 声音选项随目标模式联动（2026-10-05 用户拍板）：
   * 追满分 → +100 / -100；追双牌 → 婉转声 / 粗嗓门。
   * 模式切换后若旧选择与此模式无交集，重置为该模式的默认全选（避免隐藏选项仍在暗中过滤）。
   */
  const modeVoices = motherVoicesForMode(mode);
  const activeVoices = effectiveMotherVoices(criteria.voices, mode);
  useEffect(() => {
    if (criteria.voices.length > 0 && !criteria.voices.some((voice) => modeVoices.includes(voice))) {
      setMotherCriteria({ ...getMotherCriteria(), voices: [...modeVoices] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  /**
   * 统一的「母本达标 = 已收集」口径（2026-10-05 用户拍板）。
   *
   * 定义本身在领域层 `src/domain/motherCriteria.ts`（看板「母本全收集」卡共用同一份），
   * 这里只是把当前模式下的有效声音选择传进去。
   */
  /**
   * 判定条件里唯一会随「换奖牌档位」变的是 `grades`。
   *
   * 2026-12-02 回归：下面这些 useMemo 的依赖里只有 `criteria`（母本自己的 store），
   * 而换档只写 `coverageFilter.grades`，于是顶部摘要（渲染期现算）变了、
   * 未收集 / 已收集清单（走 useMemo）还停在旧档位。
   * 把条件本身做成按档位重算的 memo，再让清单依赖它，就不会再漏一处。
   */
  const effectiveCriteria: MotherCriteria = useMemo(
    () => ({
      bodies: criteria.bodies,
      voices: activeVoices,
      grades: sharedGrade ? [sharedGrade] : criteria.grades,
      targetMode: mode,
      recommendedNatures: criteria.recommendedNatures === true,
    }),
    // activeVoices 由 criteria.voices + mode 派生，直接用它当依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [criteria, activeVoices.join(','), sharedGrade, mode],
  );
  const isQualifiedMother = (pet: OwnedPet): boolean =>
    isQualifiedMotherBy(pet, effectiveCriteria, naturesOf);
  const isChainCollected = (group: MotherGroup): boolean =>
    chainCollectedBy(group, owned, effectiveCriteria, naturesOf);

  /**
   * 「查看」带到精灵背包的公共条件：按钮上显示的那一档奖牌（强制单选）。
   *
   * 体型按**奖牌 或 身高到顶 / 到底**取并集，与母本达标口径（`breedingBodyGradeOf`）一致：
   * - 有奖牌：真实数据里存在身高不是 100% / 0% 的个体（如大块头 98.48%），只按身高筛会漏；
   * - 无奖牌：身高 100% / 0% 也算大块头 / 小不点，只按奖牌标签筛会漏。
   * 两个标签同属 body 类，`filterByTags` 内取并集，所以不再额外设身高范围。
   */
  const jumpBase = useMemo(() => {
    const grade = sharedGrade ?? selectedGradesFor(criteria, mode)[0] ?? '大婉';
    const body = GRADE_BODY[grade];
    const voice =
      mode === 'medal' ? GRADE_VOICE[grade] : GRADE_VOICE[grade] === '婉转声' ? '+100' : '-100';
    const heightTag = body === '大块头' ? 'body:满身高' : 'body:零身高';
    return {
      tags: ['gender:母', `body:${body}`, heightTag, `voice:${voice}`],
    };
  }, [criteria, mode, sharedGrade]);

  const plannedSet = useMemo(() => new Set(plan), [plan]);

  const targetBody = criteria.bodies.includes('小不点') && !criteria.bodies.includes('大块头')
    ? '小不点'
    : '大块头';
  const targetVoice =
    mode === 'perfect'
      ? activeVoices.includes('-100') && !activeVoices.includes('+100')
        ? '-100'
        : '+100'
      : activeVoices.includes('粗嗓门') && !activeVoices.includes('婉转声')
        ? '粗嗓门'
        : '婉转声';

  /**
   * 每颗蛋的推荐性格：**一次建表**，行渲染 / 缺口汇总 / 悬浮窗都查这一份
   * （2026-11-25 P3：原来每渲染一次就按行现算一遍 `eggNatures`，
   * `defaultEggNatures` 内部是 665 条线性扫，165 行一帧 11～21ms；
   * 见 docs/分析-收集页卡顿-2026-11-25.md）。
   */
  const naturesByEgg = useMemo(() => {
    const map = new Map<number, readonly string[]>();
    for (const group of motherGroups) {
      map.set(group.eggGameId, eggNatures(catalogSpecies, group.eggGameId, natureOverrides));
    }
    return map;
  }, [motherGroups, natureOverrides]);
  const naturesOfEgg = useCallback(
    (eggGameId: number): readonly string[] => naturesByEgg.get(eggGameId) ?? EMPTY_NATURES,
    [naturesByEgg],
  );

  const missingNaturesByEgg = useMemo(() => {
    const map = new Map<number, readonly string[]>();
    for (const group of motherGroups) {
      const natures = naturesByEgg.get(group.eggGameId) ?? EMPTY_NATURES;
      map.set(
        group.eggGameId,
        natures.filter(
          (nature) =>
            !group.memberIndexes.some(
              (index) =>
                owned[index]?.nature === nature &&
                isQualifiedMother(owned[index]),
            ),
        ),
      );
    }
    return map;
  }, [motherGroups, owned, effectiveCriteria, naturesOf, naturesByEgg]);

  /** 物种 → 图鉴条目：按蛋血脉归拢「别的号已收的性格」时要用 */
  const speciesByGameId = useMemo(
    () => new Map(catalogSpecies.map((entry) => [entry.gameId, entry])),
    [],
  );

  /**
   * 别的号已收的性格（2026-12-05 用户口径）。
   *
   * 账号筛选只剩本号时，未收集卡（多是「别的号能补」）按现状会把所有性格都画成灰色；
   * 但绿色表达的是「这个性格已经有合格母本」，别的号收到了就不该再算没有。
   * 按蛋血脉一次汇总，卡片渲染时直接查表，不在渲染期逐只扫。
   */
  const collectedNaturesAnyAccount = useMemo(() => {
    const map = new Map<number, Set<string>>();
    for (const pet of allOwned ?? owned) {
      const eggGameId = speciesByGameId.get(pet.gameId)?.eggGameId;
      if (eggGameId == null) continue;
      if (!isQualifiedMotherBy(pet, effectiveCriteria, naturesOf)) continue;
      if (!pet.nature) continue;
      const bucket = map.get(eggGameId) ?? new Set<string>();
      bucket.add(pet.nature);
      map.set(eggGameId, bucket);
    }
    return map;
  }, [allOwned, owned, speciesByGameId, effectiveCriteria, naturesOf]);

  /** 搜索（进化链全员命中）+ 蛋组筛选：同时作用于已收集 / 计划 / 待补齐 */
  const keyword = query.trim().toLowerCase();
  const [eggGroupFilter, setEggGroupFilter] = useState<string[]>([]);
  /** 空态判断用：有没有主动筛过（决定「清除筛选」是否可点） */
  const hasFilter = keyword.length > 0 || eggGroupFilter.length > 0;

  /** 蛋组筛选选项：按母本链实际覆盖的蛋组给（带链数） */
  const eggGroupOptions = useMemo(() => {
    const counts = new Map<number, number>();
    for (const group of motherGroups) {
      for (const groupId of group.eggGroups) counts.set(groupId, (counts.get(groupId) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([groupId, count]) => ({
        value: String(groupId),
        label: `${eggGroupNames[groupId] ?? `蛋组${groupId}`} (${count})`,
      }));
  }, [motherGroups, eggGroupNames]);

  const matchedGroups = useMemo(
    () =>
      motherGroups.filter((group) => {
        if (keyword) {
          const text =
            searchIndex.get(group.chainKey) ??
            `${group.formLabel} ${group.number}`.toLowerCase();
          if (!text.includes(keyword)) return false;
        }
        if (eggGroupFilter.length > 0) {
          const picked = new Set(eggGroupFilter);
          if (!group.eggGroups.some((groupId) => picked.has(String(groupId)))) return false;
        }
        return true;
      }),
    [motherGroups, keyword, searchIndex, eggGroupFilter],
  );

  /**
   * 归属这颗蛋的合格母本（可能多只，含火神这类已进化形态）。
   * 预计算成 Map：行组件拿到的数组引用稳定，React.memo 才不会被每次渲染新 filter 数组打破。
   */
  const mothersByChain = useMemo(() => {
    const map = new Map<string, OwnedPet[]>();
    for (const group of motherGroups) {
      map.set(
        group.chainKey,
        group.memberIndexes.map((i) => owned[i]).filter((pet) => pet != null && isQualifiedMother(pet)),
      );
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motherGroups, owned, effectiveCriteria, naturesOf]);

  /** 每张卡的蛋组名标签：同样预计算成稳定数组（memo 行浅比较需要） */
  const eggGroupLabelsByChain = useMemo(() => {
    const map = new Map<string, readonly string[]>();
    for (const group of motherGroups) {
      map.set(
        group.chainKey,
        group.eggGroups.map((groupId) => eggGroupNames[groupId] ?? `蛋组${groupId}`),
      );
    }
    return map;
  }, [motherGroups, eggGroupNames]);

  /** 命中链总数 / 已收集数（列表顶部给一行整体进度）：memo 化，点计划等交互不重复过滤判定 */
  const collectedChainCount = useMemo(
    () => matchedGroups.filter(isChainCollected).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matchedGroups, owned, effectiveCriteria, naturesOf],
  );

  /**
   * 未收集母本的可补路线（2026-11-24 用户口径，A+B）：
   *
   * - 账号筛选只决定“看哪个号”，不能决定“谁能补”；建议本身已经用全部账号算过，
   *   这里按选中的目标号汇总；
   * - 本号直配（pairings）和跨号传蛋（tasks）都算可补；同一条蛋取概率最高的一条；
   * - “其他号可补”只数跨号来源，用于顶部统计；卡片角标本号/跨号都显示。
   */
  const accountKey = accountNames.join('\u0000');
  const fillRoutes = useMemo(() => {
    const map = new Map<number, MotherFillRoute>();
    const suggestions = motherSuggestions ?? EMPTY_SUGGESTIONS;
    for (const account of accountKey ? accountKey.split('\u0000') : []) {
      const entry = suggestions.get(account);
      if (!entry) continue;
      for (const pairing of entry.pairings) {
        const current = map.get(pairing.eggGameId);
        if (!current || pairing.motherGain > current.chance) {
          map.set(pairing.eggGameId, { chance: pairing.motherGain, self: true });
        }
      }
      // 低概率、以及窝位排不下的本号线也算可补（2026-12-05：有配法就算）
      for (const pairing of [...(entry.lowPairings ?? []), ...(entry.noRoomPairings ?? [])]) {
        const current = map.get(pairing.eggGameId);
        if (!current || pairing.motherGain > current.chance) {
          map.set(pairing.eggGameId, { chance: pairing.motherGain, self: true });
        }
      }
      for (const task of entry.tasks) {
        const current = map.get(task.eggGameId);
        if (!current || task.chance > current.chance) {
          map.set(task.eggGameId, {
            chance: task.chance,
            sourceAccount: task.sourceAccount,
            self: false,
          });
        }
      }
      // 只能求助的线也是「有配法」：少母蛋概率低，但仍要标可补
      for (const help of entry.helps) {
        const chance = help.bestNatureChance * help.femaleChance;
        const current = map.get(help.eggGameId);
        if (!current || chance > current.chance) {
          map.set(help.eggGameId, { chance, self: help.mother != null });
        }
      }
    }
    return map;
  }, [motherSuggestions, accountKey]);

  /** 当前筛选下未收集、且其他号有跨号传蛋线的蛋数（同一条蛋只算一次） */
  /** 当前筛选下未收集、且别的号有可补路线的蛋数（低概率 / 只能求助也算，同一条蛋只算一次） */
  const otherFillCount = useMemo(() => {
    const uncollected = new Set(
      matchedGroups.filter((group) => !isChainCollected(group)).map((group) => group.eggGameId),
    );
    let count = 0;
    for (const [eggGameId, route] of fillRoutes) {
      if (!route.self && uncollected.has(eggGameId)) count += 1;
    }
    return count;
  }, [fillRoutes, matchedGroups, owned, effectiveCriteria, naturesOf]);

  /**
   * 链清单（按蛋组分区、图鉴号排序；每行四张精灵卡）：
   * 按**主蛋组**（链的最小可孵蛋组）分区，组内按图鉴号排序；每条链一行。
   */
  const chainSections = useMemo(() => {
    /**
     * 分母口径（2026-11-22 用户拍板，未收集 / 已收集共用）：
     * - 分母 = **该蛋组内有多少只精灵**（按链算，不按性格分摊），不是"当前筛出来几条"；
     * - 开了「只算推荐性格」→ 分母只算**有推荐性格的精灵**；
     * - 分子 = 该蛋组**实际已收集**的数量，与筛选无关。
     */
    const recommendedOnly = criteria.recommendedNatures === true;
    const hasNatureTarget = (group: MotherGroup) => naturesOfEgg(group.eggGameId).length > 0;
    const byNumber = (a: MotherGroup, b: MotherGroup) =>
      a.number.localeCompare(b.number) || a.formLabel.localeCompare(b.formLabel);
    const sections: Array<{
      groupId: number;
      label: string;
      /** 这一行是不是由多个小蛋组共享（合并行不写「组名 + 组名」） */
      merged: boolean;
      /** 行内每个蛋组各自的名称与计数：合并行的计数落在各组第一张卡上 */
      parts: Array<{ groupId: number; name: string; collected: number; total: number }>;
      collected: number;
      total: number;
      groups: MotherGroup[];
    }> = [];
    const rowsOf = (all: MotherGroup[]) =>
      all.filter((group) =>
        chainFilter === 'collected' ? isChainCollected(group) : !isChainCollected(group),
      );
    if (chainSort === 'number') {
      // 2026-12-02「按图鉴号」：打散蛋组分区，整列按图鉴号升序
      const rows = rowsOf(matchedGroups);
      if (rows.length > 0) {
        sections.push({
          groupId: -1,
          label: '全部（按图鉴号）',
          merged: false,
          parts: [
            {
              groupId: -1,
              name: '全部（按图鉴号）',
              collected: matchedGroups.filter(isChainCollected).length,
              total: recommendedOnly ? matchedGroups.filter(hasNatureTarget).length : matchedGroups.length,
            },
          ],
          collected: matchedGroups.filter(isChainCollected).length,
          total: recommendedOnly ? matchedGroups.filter(hasNatureTarget).length : matchedGroups.length,
          groups: [...rows].sort(byNumber),
        });
      }
    } else {
      /**
       * 按主蛋组分区 + 整块打包（2026-12-02 用户口径）：
       * **未收集 / 已收集两档共用同一套规则** —— 相邻小组共享一行、大组独占多行；
       * 容量与计数都按「本档命中多少条」算（已收集时命中 = 已收集条数，
       * 一条都没收集的组不占位）。按图鉴号分支在上面保持原样。
       */
      /**
       * 2026-12-16 RV-102：每组自己一行（整行标题 + 卡片 auto-fit），
       * 不再按旧的 packCapacity=4 合并小组；这样 3 卡组能铺满行、右侧不留空列。
       */
      const byGroup = new Map<number, MotherGroup[]>();
      for (const group of matchedGroups) {
        const primary = group.eggGroups[0];
        if (primary === undefined) continue;
        const bucket = byGroup.get(primary) ?? [];
        bucket.push(group);
        byGroup.set(primary, bucket);
      }
      const orderedGroups = [...byGroup.entries()].sort((a, b) => a[0] - b[0]);
      const sectionOf = (groupId: number) => {
        const all = byGroup.get(groupId) ?? [];
        const matching = rowsOf(all);
        const groupCollected = all.filter(isChainCollected).length;
        const part = {
          groupId,
          name: eggGroupNames[groupId] ?? `蛋组${groupId}`,
          collected: groupCollected,
          total: recommendedOnly ? all.filter(hasNatureTarget).length : all.length,
        };
        return {
          groupId,
          label: part.name,
          merged: false,
          parts: [part],
          collected: part.collected,
          total: part.total,
          groups: [...matching].sort(byNumber),
        };
      };
      for (const [groupId] of orderedGroups) {
        if (rowsOf(byGroup.get(groupId) ?? []).length === 0) continue;
        sections.push(sectionOf(groupId));
      }
    }
    return sections;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedGroups, chainFilter, chainSort, owned, effectiveCriteria, naturesOf, natureOverrides, eggGroupNames]);
  /**
   * 三列蛋组（2026-11-21 用户口径）：收起筛选且屏幕够宽时，
   * 只有「两列一屏放不下全部蛋组」才排三列；两列能一屏放下就保持两列大卡。
   *
   * P4（2026-11-27）：不再在 useLayoutEffect 里临时改两列、逐个
   * getBoundingClientRect 量真实高度（≥1200px 宽横屏一次收起筛选要 149.5ms，
   * 因为测量本身便宜但引起整页重排贵）。改用估算高度：分区高度 = header 30px
   * + ceil(链数/4) × 108px，gap 固定 8px，列表顶部按视口 15% 估算。
   *
   * 仍然留在 useLayoutEffect：估算只是算术，不读 DOM 就不会强制重排；
   * 放回 layout 阶段才能保持「收起/展开筛选时列数在第一帧就是对的」，不会 2 列闪一下再跳 3 列。
   */
  const [threeColumns, setThreeColumns] = useState(false);
  const [layoutTick, setLayoutTick] = useState(0);
  const chainListRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onResize = () => setLayoutTick((tick) => tick + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useLayoutEffect(() => {
    if (!filterCollapsed || chainFilter === 'collecting') {
      setThreeColumns(false);
      return;
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setThreeColumns(false);
      return;
    }
    if (!window.matchMedia('(orientation: landscape) and (min-width: 1200px)').matches) {
      setThreeColumns(false);
      return;
    }
    // 2026-12-02：不再保留「显示更多蛋组」，所有组都会被挂上，只按估算高度决定三列
    setThreeColumns(
      shouldUseThreeColumnsEstimated({
        sectionGroupCounts: chainSections.map((section) => section.groups.length),
        viewportHeight: window.innerHeight,
        listTopRatio: 0.15,
      }),
    );
    // layoutTick 只在 resize 时变化，用于重算；chainListRef 不再需要读 DOM
  }, [filterCollapsed, chainFilter, chainSections, layoutTick, plan.length]);

  /**
   * 2026-12-19 PERF3：长列表行级虚拟化（替代 2026-11-25 的「首帧 2 组 + 骨架，空闲补齐」）。
   *
   * 只在**每个分区内部**按局部 grid 行开窗：现行 RV-107「每组独立一行 + auto-fit」不变，
   * 横屏 ≥1000px 时 `.mother-chain-list` 仍按 2 列（收起够宽时 3 列）摆分区。
   * 隐藏行用 ul 的 paddingTop/paddingBottom 等高占位；分区标题与外壳全部保留。
   * 首帧 / 筛选 / 排序 / 列数变化先同步重置为空行窗口（只留占位），useLayoutEffect 在绘制前
   * 按实测（无布局时按确定性估算）把视口附近的行扩到「可见行 ± overscan」。
   */
  const sectionsKey = `${chainFilter}|${chainSort}|${keyword}|${eggGroupFilter.join(',')}`;
  const sectionCols = landscape && viewportWidth >= 1000
    ? (filterCollapsed && threeColumns ? 3 : 2)
    : 1;
  const estimatedListWidth = Math.max(0, usableForCards);
  const estimatedSectionWidth = sectionCols > 1
    ? (estimatedListWidth - MOTHER_SECTION_GRID_GAP_PX * (sectionCols - 1)) / sectionCols
    : estimatedListWidth;
  const columnsKey = `${sectionsKey}|${sectionCols}|${estimatedListWidth}|${chainSections
    .map((section) => section.groups.length)
    .join(',')}`;
  const fallbackCardColumns = estimateAutoFitColumns(estimatedSectionWidth);
  const [measuredColumns, setMeasuredColumns] = useState<{ key: string; columns: number } | null>(null);
  const cardColumns = measuredColumns && measuredColumns.key === columnsKey
    ? measuredColumns.columns
    : fallbackCardColumns;
  const layoutKey = `${columnsKey}|${cardColumns}`;
  const { stride, gap } = MOTHER_ROW_METRICS;
  const listActive = chainFilter !== 'collecting' && chainSections.length > 0;
  const sectionTotals = chainSections.map((section) => Math.ceil(section.groups.length / cardColumns));
  const [gridState, setGridState] = useState<{ key: string; windows: MotherRowWindow[] }>(() => ({
    key: layoutKey,
    windows: chainSections.map(() => ({ startRow: 0, endRow: 0 })),
  }));
  let activeWindows: MotherRowWindow[];
  if (gridState.key !== layoutKey || gridState.windows.length !== chainSections.length) {
    // 渲染期同步重置（同旧 PERF-01 写法）：换筛选 / 搜索 / 列数后的第一次提交就只留占位，
    // 不会先按旧窗口整屏挂一遍新结果；下一帧绘制前由下面的 layout effect 扩到可见行。
    activeWindows = chainSections.map(() => ({ startRow: 0, endRow: 0 }));
    setGridState({ key: layoutKey, windows: activeWindows });
  } else {
    activeWindows = gridState.windows.map((window, index) =>
      normalizeSectionWindow(window, sectionTotals[index] ?? 0),
    );
  }

  /**
   * 整屏 stagger：用已合入的 #118 `useFirstScreenStagger`，不另造动效。
   * trigger 只在列表内容 / 布局换新屏时变化；滚动只平移窗口，不换 epoch，新挂出的行不重播。
   * 等 layout effect 把窗口从空占位扩到可见行后才结算 epoch，避免在空种子上播放。
   */
  const staggerScreenKey = `${layoutKey}|${chainSections.map((section) => section.groups[0]?.chainKey ?? '').join(',')}`;
  const [staggerSettled, setStaggerSettled] = useState<{ key: string | null; epoch: number }>({
    key: null,
    epoch: 0,
  });
  const staggerScreenRef = useRef<string | null>(null);
  const staggerRootRef = useFirstScreenStagger<HTMLDivElement>(staggerSettled.epoch, {
    replayOnTrigger: true,
    maxDelaySteps: MOTHER_STAGGER_MAX_DELAY_STEPS,
    enabled: staggerSettled.key === staggerScreenKey && staggerSettled.epoch > 0,
  });

  const sectionElsRef = useRef<Array<HTMLElement | null>>([]);
  const lastScrollEventRef = useRef<Event | null>(null);
  const liveRef = useRef({
    active: listActive,
    layoutKey,
    staggerScreenKey,
    cardColumns,
    sectionCols,
    counts: chainSections.map((section) => section.groups.length),
    rows: sectionTotals,
    windows: activeWindows,
    stride,
    gap,
    viewportHeight: typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 768,
  });

  /**
   * 读当前视口与各分区内容框，按需更新每个分区的局部行窗口。
   * 真实浏览器用 ul 实测 rect（总高由 padding 守恒，坐标不随窗口平移漂移）；
   * jsdom / 无布局时按确定性 est 坐标（含当前 2/3 列分区网格）计算。
   * 窗口没变不 setState；滚动由 rAF 合并。
   */
  const syncWindows = useCallback(() => {
    const live = liveRef.current;
    const settleScreen = () => {
      if (staggerScreenRef.current === live.staggerScreenKey) return;
      staggerScreenRef.current = live.staggerScreenKey;
      setStaggerSettled((prev) => ({ key: live.staggerScreenKey, epoch: prev.epoch + 1 }));
    };
    if (!live.active || live.counts.length === 0) {
      settleScreen();
      return;
    }
    const listEl = chainListRef.current;
    if (!listEl) return;
    const firstUl = sectionElsRef.current[0]?.querySelector('ul') as HTMLElement | null;
    const hasLayout = !!firstUl && firstUl.getBoundingClientRect().height > 0;
    let next: MotherRowWindow[];
    if (hasLayout) {
      const scroller = findMotherScrollContainer(listEl);
      let viewTop = 0;
      let viewBottom = live.viewportHeight;
      if (scroller) {
        const scrollerRect = scroller.getBoundingClientRect();
        viewTop = scrollerRect.top;
        viewBottom = viewTop + (scroller.clientHeight || live.viewportHeight);
      }
      next = live.counts.map((_, index) => {
        const rows = live.rows[index] ?? 0;
        const ul = sectionElsRef.current[index]?.querySelector('ul') as HTMLElement | null;
        const rect = ul?.getBoundingClientRect();
        if (!rect || !(rect.height > 0)) return { startRow: 0, endRow: rows };
        return localMotherRowWindow(
          rect.top,
          rect.bottom,
          viewTop,
          viewBottom,
          rows,
          live.stride,
          live.gap,
          MOTHER_OVERSCAN_ROWS,
        );
      });
    } else {
      const scroller = findMotherScrollContainer(listEl);
      const fallbackViewport = scroller && scroller.clientHeight > 0
        ? scroller.clientHeight
        : live.viewportHeight;
      const bounds = fallbackMotherSectionBounds(
        live.counts,
        live.cardColumns,
        live.stride,
        live.gap,
        live.sectionCols,
      );
      const contentBottom = bounds.reduce((max, bound) => Math.max(max, bound.bottom), 0);
      // jsdom 里 window.scrollY 可手动设很大；按浏览器最大滚动量夹一下，避免滚过内容尾部
      const scrollTop = Math.min(
        scroller ? scroller.scrollTop : readWindowScrollY(),
        Math.max(0, contentBottom - fallbackViewport),
      );
      const viewTop = scrollTop;
      const viewBottom = scrollTop + fallbackViewport;
      next = bounds.map((bound, index) =>
        localMotherRowWindow(
          bound.top,
          bound.bottom,
          viewTop,
          viewBottom,
          live.rows[index] ?? 0,
          live.stride,
          live.gap,
          MOTHER_OVERSCAN_ROWS,
        ),
      );
    }
    const changed = next.some(
      (window, index) =>
        window.startRow !== live.windows[index]?.startRow ||
        window.endRow !== live.windows[index]?.endRow,
    );
    if (changed) {
      setGridState((prev) =>
        prev.key === live.layoutKey ? { key: prev.key, windows: next } : prev,
      );
    }
    settleScreen();
  }, []);

  /** 每次 commit 后把已提交的窗口 / 布局参数同步给滚动回调（不在渲染期写 ref） */
  useLayoutEffect(() => {
    liveRef.current = {
      active: listActive,
      layoutKey,
      staggerScreenKey,
      cardColumns,
      sectionCols,
      counts: chainSections.map((section) => section.groups.length),
      rows: sectionTotals,
      windows: activeWindows,
      stride,
      gap,
      viewportHeight: typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 768,
    };
  });

  /**
   * 布局 / 数据变化后：真实浏览器先实测一个分区 ul 的 auto-fit 列数（与 RV-97 的 inline
   * auto-fit 模板一致），列数变了就重渲染再开窗；随后按当前滚动位置同步各分区窗口并结算 stagger。
   * 依赖只在布局签名 / 列数变化时触发，滚动只走 syncWindows，不重复跑本 effect。
   */
  useLayoutEffect(() => {
    if (!listActive) {
      if (staggerScreenRef.current !== staggerScreenKey) {
        staggerScreenRef.current = staggerScreenKey;
        setStaggerSettled((prev) => ({ key: staggerScreenKey, epoch: prev.epoch + 1 }));
      }
      return;
    }
    const firstUl = sectionElsRef.current[0]?.querySelector('ul') as HTMLElement | null;
    const measured = measureAutoFitColumns(firstUl);
    if (measured !== null && measured !== cardColumns) {
      setMeasuredColumns({ key: columnsKey, columns: measured });
      return;
    }
    syncWindows();
  }, [listActive, columnsKey, cardColumns, sectionCols, staggerScreenKey, syncWindows]);

  /** 滚动 / resize 监听：竖屏滚 window，横屏滚 .collection-main；document 捕获 + window 兜底去重 */
  useEffect(() => {
    if (!listActive) return undefined;
    let frameHandle: number | null = null;
    let frameIsTimeout = false;
    const run = () => {
      frameHandle = null;
      syncWindows();
    };
    const requestSync = () => {
      if (frameHandle !== null) return;
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        frameIsTimeout = false;
        frameHandle = window.requestAnimationFrame(run);
      } else {
        frameIsTimeout = true;
        frameHandle = window.setTimeout(run, 0);
      }
    };
    const handleScroll = (event: Event) => {
      if (event === lastScrollEventRef.current) return;
      lastScrollEventRef.current = event;
      requestSync();
    };
    const handleResize = () => requestSync();
    document.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    let resizeObserver: ResizeObserver | null = null;
    const listEl = chainListRef.current;
    if (listEl && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(listEl);
    }
    return () => {
      document.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      resizeObserver?.disconnect();
      if (frameHandle !== null) {
        if (frameIsTimeout) window.clearTimeout(frameHandle);
        else window.cancelAnimationFrame(frameHandle);
      }
    };
  }, [listActive, syncWindows]);

  /** 打开「未收集母本怎么补」悬浮窗：目标卡用当前目标奖牌，路线按本号优先找 */
  const openGapFor = useCallback((group: MotherGroup) => {
    if (!gapTarget) return;
    const name = group.formLabel || '未知精灵';
    setGapDialog({
      chainKey: group.chainKey,
      target: {
        kind: 'mother',
        name,
        number: group.number,
        gameId: group.eggGameId,
        natures: [...naturesOfEgg(group.eggGameId)],
        eggGroupLabels: group.eggGroups.map((groupId) => eggGroupNames[groupId] ?? `蛋组${groupId}`),
        tag: '未收集',
        targetLabel: gapTarget.label,
        bodyMedal: gapTarget.bodyMedal,
        voiceTarget: gapTarget.voiceTarget ?? null,
        voiceDb: gapTarget.voiceDb,
        weightPercent: gapTarget.weightPercent,
      },
      fill: findMotherGapFill(group.eggGameId, motherSuggestions ?? EMPTY_SUGGESTIONS, accountNames),
    });
  }, [gapTarget, naturesOfEgg, eggGroupNames, motherSuggestions, accountNames]);

  /** 行回调按 chainKey 传参且引用稳定：点计划 / 开悬浮窗不重建所有行的闭包 props */
  const handleTogglePlan = useCallback((chainKey: string) => toggleMotherPlan(chainKey), []);
  const groupsByChain = useMemo(() => {
    const map = new Map<string, MotherGroup>();
    for (const section of chainSections) {
      for (const group of section.groups) map.set(group.chainKey, group);
    }
    return map;
  }, [chainSections]);
  const handleOpenGap = useCallback(
    (chainKey: string) => {
      const group = groupsByChain.get(chainKey);
      if (group) openGapFor(group);
    },
    [groupsByChain, openGapFor],
  );

  useNoScrollThrough(landscape);

  return (
    <div className="collection-layout" data-tour="collection-mothers" ref={staggerRootRef}>
      <div className="collection-rail space-y-2">
      {/* 搜索 + 蛋组筛选同一行：蛋组用页内下拉多选，不再单开一段面板（2026-10-25 用户要求） */}
      <div className="flex items-center gap-1.5">
        <SearchField
          className="min-w-0 flex-1"
          label="搜索母本"
          value={query}
          onValueChange={setQuery}
          placeholder="搜索母本名称或图鉴号（支持进化链）"
          testId="mother-search"
        />
        <InlineMultiSelect
          label="蛋组筛选"
          values={eggGroupFilter}
          options={eggGroupOptions}
          onValuesChange={setEggGroupFilter}
          allLabel="全部蛋组"
          unit="个蛋组"
          testId="mother-egg-group-filter"
          menuTestId="mother-egg-group-options"
          optionTestId={(value) => `mother-egg-filter-option-${value || 'all'}`}
          align="right"
          className="max-w-[116px] shrink-0"
        />
      </div>

      {/* 2026-12-02 用户口径：母本与看板共用同一档奖牌，这里换档等于改看板 / 覆盖度的目标档位 */}
      <MotherCriteriaMedals testIdPrefix="mother-criteria" />
        <div className="flex flex-wrap items-center justify-between gap-1 px-1">
          <span className="text-[11px] text-slate-400" data-testid="mother-chain-summary">
            共 {matchedGroups.length} 条链 · 已收集 {collectedChainCount}
          </span>
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <button
              type="button"
              aria-pressed={criteria.recommendedNatures === true}
              onClick={() =>
                setMotherCriteria({ ...criteria, recommendedNatures: criteria.recommendedNatures !== true })
              }
              data-testid="mother-recommended-only"
              className={`min-h-[28px] rounded-lg border px-1.5 text-[11px] ${
                criteria.recommendedNatures
                  ? 'border-emerald-500 bg-emerald-50 font-medium text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              只算推荐性格
            </button>
            <button
              type="button"
              onClick={() => setNatureEditorOpen(true)}
              data-testid="mother-nature-editor"
              className="min-h-[28px] rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] text-slate-500"
            >
              编辑推荐性格
            </button>
            <SegmentedControl
              label="母本收集状态"
              value={chainFilter}
              options={CHAIN_FILTERS.map((item) => ({ value: item.value, label: item.label }))}
              onValueChange={(next) => setChainFilter(next as ChainFilter)}
              optionTestId={(value) => `mother-chain-filter-${value}`}
              className="w-[186px]"
            />
          </div>
          {/* 2026-12-02：排序切换，仅未收集/已收集显示；收集中保持现状 */}
          {chainFilter !== 'collecting' ? (
            <div className="flex items-center gap-2 px-1 [&_button]:whitespace-nowrap" data-testid="mother-sort-bar">
              <span className="text-[11px] text-slate-400">排序</span>
              <SegmentedControl
                label="母本列表排序"
                value={chainSort}
                options={SORT_OPTIONS.map((item) => ({ value: item.value, label: item.label }))}
                onValueChange={(next) => setChainSort(next as ChainSort)}
                optionTestId={(value) => `mother-sort-${value}`}
                className="flex-1"
              />
            </div>
          ) : null}
        </div>
        {otherFillCount > 0 && chainFilter === 'uncollected' ? (
          <p
            className="mx-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] text-sky-700"
            data-testid="mother-fill-summary"
          >
            未收集 {matchedGroups.length - collectedChainCount} · 其他号可补 {otherFillCount}
          </p>
        ) : null}
      </div>

      <div className="collection-main space-y-2">
      {/* 链清单按蛋组分区，每行四只；收集中使用同一母本卡但不按蛋组分区 */}
      <section
        ref={chainListRef}
        className="space-y-2"
        data-testid={chainFilter === 'collecting' ? 'mother-collecting-shell' : 'mother-chain-list'}
        data-three-columns={threeColumns ? 'true' : undefined}
      >
        {chainFilter === 'collecting' ? (
          <MotherCollectingView
            motherGroups={motherGroups}
            missingNaturesByEgg={missingNaturesByEgg}
            eggGroupNames={eggGroupNames}
            targetBody={targetBody}
            targetVoice={targetVoice}
            mode={mode}
            onNavigate={onNavigate ?? (() => {})}
          />
        ) : chainSections.length === 0 ? (
          /* 已收集空态给两个出口：筛没了 → 清除筛选；真没有 → 去未收集挑计划（2026-11-22） */
          <div
            className="rounded-2xl bg-white p-3 shadow-sm"
            data-testid="mother-chain-empty"
          >
            <p className="text-xs text-slate-400">
              {chainFilter === 'collected'
                ? '当前筛选下没有已收集的母本链。'
                : '当前筛选下没有匹配的母本链。'}
            </p>
            {chainFilter === 'collected' ? (
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={!hasFilter}
                  onClick={() => {
                    setQuery('');
                    setEggGroupFilter([]);
                  }}
                  data-testid="mother-chain-empty-clear"
                  className="min-h-[32px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 disabled:text-slate-300"
                >
                  清除筛选
                </button>
                <button
                  type="button"
                  onClick={() => setChainFilter('uncollected')}
                  data-testid="mother-chain-empty-uncollected"
                  className="min-h-[32px] rounded-lg border border-emerald-500 bg-emerald-50 px-3 text-xs font-medium text-emerald-700"
                >
                  去未收集挑计划
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          chainSections.map((section, sectionIndex) => {
            const totalRows = sectionTotals[sectionIndex] ?? 0;
            const activeWindow = normalizeSectionWindow(
              activeWindows[sectionIndex] ?? { startRow: 0, endRow: 0 },
              totalRows,
            );
            const pad = sectionWindowPadding(
              { startRow: 0, rows: totalRows },
              activeWindow,
              stride,
              gap,
            );
            const startIndex = activeWindow.startRow * cardColumns;
            const endIndex = Math.min(section.groups.length, activeWindow.endRow * cardColumns);
            const windowGroups = section.groups.slice(startIndex, endIndex);
            // auto-fit 在只挂最后一行且不足一行时会把少数卡拉宽成全宽；补不可见占位格保持原列宽。
            const fillers = windowGroups.length > 0
              && windowGroups.length < cardColumns
              && section.groups.length >= cardColumns
              ? cardColumns - windowGroups.length
              : 0;
            return (
            <div
              key={section.groupId}
              ref={(element) => {
                sectionElsRef.current[sectionIndex] = element;
              }}
              className="overflow-hidden rounded-2xl bg-white shadow-sm"
              data-testid={`mother-chain-group-${section.groupId === -1 ? 'all' : section.groupId}`}
            >
              {/* 2026-12-16 RV-97/102：每组独立一整行标题 + 卡片 auto-fit，标题不占列、不换行错位 */}
              {(() => {
                const part = section.parts[0];
                return (
                  <div
                    className="mx-2 flex items-center justify-between gap-1 bg-slate-50 py-1 text-[11px] font-medium text-slate-500"
                    data-testid="mother-chain-group-title"
                  >
                    <p
                      className="flex min-w-0 flex-1 items-center justify-between gap-1"
                      data-testid={section.groupId === -1 ? 'mother-group-title-all' : `mother-group-title-${part.groupId}`}
                    >
                      <span className="min-w-0 truncate">{part.name}</span>
                      <span className="shrink-0 text-slate-400">
                        {part.collected}/{part.total}
                        {part.total === 0 ? (
                          <span className="ml-1 text-amber-600" data-testid="mother-section-nodata">
                            本组暂无推荐性格数据
                          </span>
                        ) : null}
                      </span>
                    </p>
                  </div>
                );
              })()}
              <ul
                className="grid gap-1 px-2"
                style={{
                  gridTemplateColumns: MOTHER_CARD_GRID_COLUMNS,
                  // 行级虚拟化：隐藏行用上下等高 padding 撑住（单分区总高守恒见 motherChainVirtual.ts）
                  paddingTop: pad.top,
                  paddingBottom: pad.bottom,
                }}
                data-stagger-grid
                data-testid={`mother-chain-group-list-${section.groupId === -1 ? 'all' : section.groupId}`}
                data-chain-capacity={chainSort === 'group' ? eggGroupCapacity : undefined}
              >
                {windowGroups.map((group) => (
                  <MotherEggRow
                    key={group.chainKey}
                    chainKey={group.chainKey}
                    eggName={group.formLabel || '未知精灵'}
                    eggGameId={group.eggGameId}
                    number={group.number}
                    recommendedNatures={naturesOfEgg(group.eggGameId)}
                    mothers={mothersByChain.get(group.chainKey) ?? EMPTY_PETS}
                    collectedElsewhere={collectedNaturesAnyAccount.get(group.eggGameId)}
                    eggGroupLabels={eggGroupLabelsByChain.get(group.chainKey) ?? EMPTY_EGG_GROUP_LABELS}
                    planned={plannedSet.has(group.chainKey)}
                    onTogglePlan={handleTogglePlan}
                    jumpBase={jumpBase}
                    fill={fillRoutes.get(group.eggGameId) ?? null}
                    onOpenInventory={onOpenInventory}
                    onOpenGap={gapTarget ? handleOpenGap : undefined}
                  />
                ))}
                {Array.from({ length: fillers }, (_, index) => (
                  <li
                    key={`__virtual-filler-${index}`}
                    aria-hidden="true"
                    data-virtual-filler
                    data-stagger-skip
                  />
                ))}
              </ul>
            </div>
            );
          })
        )}
      </section>

      </div>

      <GapFillDialog
        target={gapDialog?.target ?? null}
        fill={gapDialog?.fill ?? null}
        eyebrow="母本缺口 · 怎么补"
        targetReady={gapTarget != null && gapTarget.label !== '目标未选'}
        onClose={() => setGapDialog(null)}
        onAddToPlan={() => {
          if (gapDialog) mergeMotherPlan([gapDialog.chainKey]);
          setGapDialog(null);
        }}
        onGoMarket={() => {
          const gapTarget = gapDialog?.target ?? null;
          if (gapTarget) setMarketIntent(gapMarketIntentOf(gapTarget));
          setGapDialog(null);
          onNavigate?.({ type: 'open-market', view: 'browse' });
        }}
        onPublishDemand={
          gapDialog?.target.gameId != null
            ? () => {
                const gapTarget = gapDialog?.target;
                if (!gapTarget || gapTarget.gameId == null) return;
                setDemandDraftIntent({ eggGameId: gapTarget.gameId });
                setGapDialog(null);
                onNavigate?.({ type: 'open-plan-draft' });
              }
            : undefined
        }
      />

      <RecommendedNatureEditor open={natureEditorOpen} onClose={() => setNatureEditorOpen(false)} />
    </div>
  );
}

/**
 * 母本清单卡片（四列）：已收集点「查看」跳精灵背包，未收集可加入计划。
 *
 * 2026-12-19 PERF3：React.memo 化；推荐性格 / 母本 / 蛋组名都由父级 memo 查表给稳定引用，
 * 行回调统一按 chainKey 传参且父级 useCallback 稳定，所以点「计划」只重渲染被点的行。
 */
const MotherEggRow = memo(function MotherEggRow({
  chainKey,
  eggName,
  eggGameId,
  number,
  recommendedNatures,
  mothers,
  collectedElsewhere,
  eggGroupLabels,
  planned,
  onTogglePlan,
  jumpBase,
  fill,
  onOpenInventory,
  onOpenGap,
}: {
  chainKey: string;
  eggName: string;
  eggGameId: number;
  number: string;
  recommendedNatures: readonly string[];
  mothers: readonly OwnedPet[];
  /** 别的号已收的推荐性格（本号未收集时参与上色，2026-12-05） */
  collectedElsewhere?: ReadonlySet<string>;
  eggGroupLabels: readonly string[];
  planned: boolean;
  onTogglePlan: (chainKey: string) => void;
  jumpBase: { tags: string[] };
  /** 这条未收集母本怎么补（本号直配 / 其他号传蛋）；null = 没有过线的线 */
  fill?: MotherFillRoute | null;
  onOpenInventory?: (jump: MotherInventoryJump) => void;
  /** 未收集的卡点开「怎么补」悬浮窗 */
  onOpenGap?: (chainKey: string) => void;
}) {
  const collected = mothers.length > 0;
  const collectedNatures = new Set(mothers.map((mother) => mother.nature));
  /**
   * 卡片上的绿色 = 这个性格已经有达标母本：本号有，或（本号未收集时）别的号已经收到。
   * 2026-12-05 用户口径：「别的号能补」的卡上，别号已收的性格也要绿，不能因为账号筛选画成灰。
   */
  const isNatureCollected = (nature: string): boolean =>
    collectedNatures.has(nature) || (!collected && (collectedElsewhere?.has(nature) ?? false));
  // 只带卡片上显示为绿色的推荐性格：点「查看」就是看这几只已经达标母本的性格
  // （「查看」只出现在本号已收集的卡上，所以这里仍按本号的性格取，别号的性格不在本号背包里）
  const natureTags = recommendedNatures
    .filter((nature) => collectedNatures.has(nature))
    .map((nature) => `nature:${nature}`);

  /**
   * 底色（2026-11-24 用户口径）：未收集白底 / 计划中淡蓝 / 已收集淡绿 /
   * 可补浅绿（本号或其他号有能补的线）。计划中的卡仍用淡蓝，不抢计划状态。
   */
  const cardStatus: PetCardStatus = collected
    ? 'collected'
    : planned
      ? 'planned'
      : fill
        ? 'fillable'
        : 'uncollected';
  const gapClick = onOpenGap ? () => onOpenGap(chainKey) : undefined;

  return (
    <li data-testid="mother-chain-row" data-mother-status={cardStatus} className="min-w-0">
      <PetCardLayout
        name={eggName}
        number={number}
        eggGroups={eggGroupLabels}
        natures={recommendedNatures}
        natureCollected={isNatureCollected}
        size="gap"
        status={cardStatus}
        fitName
        avatar={<PetAvatar gameId={eggGameId} name={eggName} size={48} />}
        eggGroupsTestId="mother-card-egg-groups"
        naturesTestId="mother-card-natures"
        title={collected || !gapClick ? eggName : `${eggName} · 点卡片看怎么补`}
        onClick={collected ? undefined : gapClick}
        footer={
          collected ? (
            <button
              type="button"
              onClick={() =>
                onOpenInventory?.({
                  name: eggName,
                  tags: [...jumpBase.tags, ...natureTags],
                })
              }
              data-testid="mother-chain-open"
              className="h-full w-full truncate bg-emerald-50 px-1 text-center text-[10px] font-medium leading-[18px] text-emerald-700"
            >
              查看
            </button>
          ) : (
            <button
              type="button"
              onClick={(event) => {
                // 卡片本身是「怎么补」入口，点底部的计划按钮不要顺手把悬浮窗也打开
                event.stopPropagation();
                onTogglePlan(chainKey);
              }}
              className={`h-full w-full truncate px-1 text-center text-[10px] leading-[18px] ${
                planned
                  ? 'bg-sky-50 font-medium text-sky-700'
                  : 'bg-emerald-50 font-medium text-emerald-700'
              }`}
              data-testid="mother-plan-toggle"
              aria-pressed={planned}
            >
              {planned ? '已计划' : '计划'}
            </button>
          )
        }
      />
    </li>
  );
});
