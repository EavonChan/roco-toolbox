import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { eggGroupNames, species } from '../data/catalog';
import { petBodyMedalIcon, petVoiceMedalIcon, voiceMedalName } from '../domain/petIcons';
import { heightMetersOf, weightKgOf } from '../domain/petFilters';
import type { SizeUnit } from '../domain/petFilters';
import { speciesDisplayName } from '../domain/speciesName';
import type { OwnedPet, SpeciesEntry } from '../domain/types';
import { useAccountFilter } from './accountFilterStore';
import { GenderMark } from './GenderMark';
import { PetAvatar } from './PetAvatar';
import { compactPetName } from './petNameLabel';
import { formatPercent } from './formatPercent';
import { useMyPetsFilters, type CardDetailMetric } from './myPetsFilterStore';
import {
  readPageTurnMode,
  setPageTurnMode,
  subscribePageTurn,
  type PageTurnMode,
} from './scrollPageTurnPreference';
import { buildSimBackpack, type SimBackpackPage } from './simBackpackLayout';
import { useOwnedPets } from './useOwnedPets';
import { useFirstScreenStagger } from './primitives/useStagger';
import { ScrollPageTurn, type ScrollPageTurnHandle } from './primitives/ScrollPageTurn';
import BlindsSwap from './primitives/BlindsSwap';

/** 底部页号最多显示 10 个（2026-11-23 用户口径）。 */
const PAGE_CHIP_LIMIT = 10;

/** 底部左右各有一个 ±10 跳页（2026-11-30 用户口径）。 */
const PAGE_JUMP = 10;

/** 仿真背包头部快速切换：与「我的 → 设置 → 翻页效果」共用同一份偏好。 */
const PAGE_TURN_LABELS: Record<PageTurnMode, string> = {
  scroll: '滚动翻页',
  blinds: '百叶切换',
  off: '关闭',
};
const PAGE_TURN_CYCLE: readonly PageTurnMode[] = ['scroll', 'blinds', 'off'];

function nextPageTurnMode(current: PageTurnMode): PageTurnMode {
  const index = PAGE_TURN_CYCLE.indexOf(current);
  return PAGE_TURN_CYCLE[(index + 1) % PAGE_TURN_CYCLE.length];
}

/**
 * 固定位置的 stagger 宿主（只给第 0 页挂）：以 trigger 作 key 重挂，使首屏 stagger 在
 * 切账号 / 切卡片样式时从全新实例播一次。trigger 不含页码，翻页不改变 key/trigger，
 * 不会重播；其余页不挂本组件，翻到时内容完整可见、没有入场动画。
 */
function SimStaggerGrid({
  trigger,
  render,
  gridRef,
}: {
  trigger: string;
  render: (ref: ((node: HTMLElement | null) => void) | undefined) => ReactNode;
  /** 把网格节点同步给父组件（翻页时用来收尾第 0 页可能还在跑的首屏入场动画） */
  gridRef?: MutableRefObject<HTMLElement | null>;
}) {
  const gridStaggerRef = useFirstScreenStagger<HTMLElement>(trigger);
  const setGridNode = useCallback(
    (node: HTMLElement | null) => {
      if (gridRef) gridRef.current = node;
      gridStaggerRef(node);
    },
    [gridRef, gridStaggerRef],
  );
  return <>{render(setGridNode)}</>;
}

/**
 * 翻页时把第 0 页可能还在跑的首屏入场动画直接收尾（WAAPI finish），
 * 保证滚回上一页（第 0 页）时所有卡片立即完整可见，而不是继续逐张淡入。
 */
function finishStaggerAnimations(root: HTMLElement | null): void {
  if (!root || typeof root.getAnimations !== 'function') return;
  try {
    root.getAnimations({ subtree: true }).forEach((animation) => {
      // lib.dom 的 AnimationPlayState 未含规范里的 'pending'，按 string 比较
      const state: string = animation.playState;
      if (state !== 'running' && state !== 'pending') return;
      try {
        animation.finish();
      } catch {
        // 无限循环等无法 finish 的动画忽略
      }
    });
  } catch {
    // 环境不支持 getAnimations 选项时忽略
  }
}

/** 收集页右栏入口：从本机快照取数；传入 pets 时用右侧筛选后的结果画格子。 */
export function SimulatedBackpack({
  pets,
  standardCards = false,
  activeAccount,
}: {
  pets?: readonly OwnedPet[];
  standardCards?: boolean;
  /** 当前账号（由收集页右侧标题栏切换） */
  activeAccount?: string;
} = {}) {
  const { all, accounts } = useOwnedPets();
  const { excluded } = useAccountFilter();
  return (
    <SimulatedBackpackView
      pets={pets ?? all}
      accounts={accounts}
      excludedAccounts={excluded}
      hasAnyPets={all.length > 0}
      standardCards={standardCards}
      activeAccount={activeAccount}
    />
  );
}

export interface SimulatedBackpackViewProps {
  pets: readonly OwnedPet[];
  accounts: readonly string[];
  /** 和右栏账号筛选共用：被排除的账号不进入仿真背包。 */
  excludedAccounts: ReadonlySet<string>;
  /** 本机是否有任何精灵（区分「真没数据」与「筛选后为空」） */
  hasAnyPets?: boolean;
  /** 收起筛选时（railCollapsed）：卡片换成精灵背包同款标准卡，仍是一行六个、五行 30 格 */
  standardCards?: boolean;
  /** 当前账号：由收集页右侧标题栏切换（2026-12-06） */
  activeAccount?: string;
}

/**
 * 仿真背包页（2026-11-23 用户口径）：
 * - 是收集页里的整页视图，不是悬浮窗；
 * - 6 列 × 5 行 = 30 格，一页一个盒子，按真实 `slotOrder` 落位；
 * - 卡片从上到下：头像 → 名字 → 性别 + 性格 → 奖牌 → 声音 dB；
 * - 顶部切账号，底部翻盒子；盒外精灵排在每个账号最后一页；
 * - 底部分页左右各一个 ±10 跳页（总页数不到 11 页不显示），页码窗口只在越界时滑动。
 */
export function SimulatedBackpackView({
  pets,
  accounts,
  excludedAccounts,
  hasAnyPets = true,
  standardCards = false,
  activeAccount: activeAccountProp,
}: SimulatedBackpackViewProps) {
  const chipsRef = useRef<HTMLDivElement | null>(null);
  /** 卡片显示口径：百分比/数值 + 只显示体重或身高（与精灵背包筛选头部同一份设置，2026-12-06） */
  const { sizeUnit, detailMetric } = useMyPetsFilters();

  const selectedAccounts = useMemo(
    () => accounts.filter((account) => !excludedAccounts.has(account)),
    [accounts, excludedAccounts],
  );
  const bags = useMemo(
    () => buildSimBackpack(pets, selectedAccounts),
    [pets, selectedAccounts],
  );

  /** 当前账号由收集页右侧标题栏控制（2026-12-06：仿真页上方不再有自己的账号栏） */
  const activeAccount =
    activeAccountProp && selectedAccounts.includes(activeAccountProp)
      ? activeAccountProp
      : (selectedAccounts[0] ?? '');
  const [pageIndex, setPageIndex] = useState(0);
  /** 底部页号窗口的起点：只在当前页越界时滑动，点窗口内页码不动（2026-11-30 用户口径）。 */
  const [chipStart, setChipStart] = useState(0);
  /** 翻页效果（仿真背包头部快速切换 / 我的 → 设置 → 动效 → 翻页效果）：滚动翻页 / 百叶切换 / 关闭。 */
  const [pageTurnMode, setPageTurnModeState] = useState<PageTurnMode>(() => readPageTurnMode());
  const scrollTurnRef = useRef<ScrollPageTurnHandle>(null);
  /** 第 0 页 stagger 网格节点；翻页时收尾其入场动画 */
  const firstStaggerGridRef = useRef<HTMLElement | null>(null);
  /** 记录上一轮的账号 key：切账号复位触发的 onIndexChange(0) 不收尾新账号的首屏 stagger */
  const staggerResetKeyRef = useRef(activeAccount);

  // 切账号（或账号筛选变化）时在同一帧回到第一页：渲染期重置（2026-12-22 百叶切换），
  // 不再用 effect 延后一拍，避免先闪旧账号的页再被重置翻回
  const [lastAccount, setLastAccount] = useState(activeAccount);
  if (lastAccount !== activeAccount) {
    setLastAccount(activeAccount);
    setPageIndex(0);
    setChipStart(0);
  }

  useLayoutEffect(() => {
    staggerResetKeyRef.current = activeAccount;
  }, [activeAccount]);

  // 「翻页效果」偏好变化（头部快速切换 / 设置里点选 / 其它标签页改动）时立即生效；卸载时取消订阅。
  useEffect(() => subscribePageTurn(() => setPageTurnModeState(readPageTurnMode())), []);

  const cyclePageTurnMode = useCallback(() => {
    const next = nextPageTurnMode(readPageTurnMode());
    setPageTurnMode(next);
    setPageTurnModeState(next);
  }, []);

  const activeBag = bags.find((bag) => bag.account === activeAccount);
  const pages = activeBag?.pages ?? [];
  // 切账号时页数会变；用安全的页号渲染，不让越界页把画面清空
  const safePageIndex = pages.length === 0 ? 0 : Math.min(pageIndex, pages.length - 1);
  const activePage = pages[safePageIndex];
  // 底部最多只显示 10 个页号：窗口由 chipStart 控制，只在当前页越出窗口时才滑动；
  // 点窗口内的页码不挪窗，周围页码保持不动（2026-11-30 用户口径）
  const maxChipStart = Math.max(0, pages.length - PAGE_CHIP_LIMIT);
  const clampedChipStart = Math.min(Math.max(chipStart, 0), maxChipStart);
  const chipWindowStart = pages.length <= PAGE_CHIP_LIMIT
    ? 0
    : safePageIndex < clampedChipStart
      ? safePageIndex
      : safePageIndex >= clampedChipStart + PAGE_CHIP_LIMIT
        ? safePageIndex - PAGE_CHIP_LIMIT + 1
        : clampedChipStart;
  const visiblePageEntries = pages
    .slice(chipWindowStart, chipWindowStart + PAGE_CHIP_LIMIT)
    .map((page, offset) => ({ page, index: chipWindowStart + offset }));

  const speciesByGameId = useMemo(
    () => new Map(species.map((entry) => [entry.gameId, entry])),
    [],
  );

  // 页签很多时（一个账号可能 50 盒）把当前页滚进可视区；
  // 只滚到「露出来」为止（inline: nearest），点已可见的页码时这一行不动 → 周围页码保持不动
  useEffect(() => {
    const node = chipsRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    node?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [safePageIndex, activeAccount]);

  /** 滚动翻页接管后由滚动位置回调页号；窗口逻辑与点击翻页共用。 */
  const handleIndexChange = useCallback(
    (index: number) => {
      const target = Math.max(0, Math.min(index, pages.length - 1));
      // 翻页（非切账号复位）时收尾第 0 页可能还在跑的首屏 stagger；滚回第 0 页即完整可见
      if (staggerResetKeyRef.current === activeAccount) {
        finishStaggerAnimations(firstStaggerGridRef.current);
      }
      setPageIndex(target);
      // 目标页还在窗口内就不挪窗（点页码时周围页码保持不动）；越界才把窗口滑到包含它
      setChipStart((prev) => {
        if (pages.length <= PAGE_CHIP_LIMIT) return 0;
        const start = Math.min(Math.max(prev, 0), pages.length - PAGE_CHIP_LIMIT);
        if (target < start) return target;
        if (target >= start + PAGE_CHIP_LIMIT) return target - PAGE_CHIP_LIMIT + 1;
        return start;
      });
    },
    [activeAccount, pages.length],
  );

  const goToPage = (next: number) => {
    if (pages.length === 0) return;
    const target = Math.max(0, Math.min(next, pages.length - 1));
    // 已接管（多页且测得高度）时交给滚动翻页：goTo 滚动后由 scroll 事件回调 handleIndexChange；
    // 未接管 / 单页时返回 false，走原来的直接切页。
    if (scrollTurnRef.current?.goTo(target)) return;
    setPageIndex(target);
    // 目标页还在窗口内就不挪窗（点页码时周围页码保持不动）；越界才把窗口滑到包含它
    setChipStart((prev) => {
      if (pages.length <= PAGE_CHIP_LIMIT) return 0;
      const start = Math.min(Math.max(prev, 0), pages.length - PAGE_CHIP_LIMIT);
      if (target < start) return target;
      if (target >= start + PAGE_CHIP_LIMIT) return target - PAGE_CHIP_LIMIT + 1;
      return start;
    });
  };

  // 总页数不到 11 时，±10 都跳不出什么，干脆不显示（2026-11-30 用户口径）
  const showPageJump = pages.length > PAGE_CHIP_LIMIT;

  const emptyText =
    selectedAccounts.length === 0
      ? '没有选中的账号'
      : !hasAnyPets
        ? '还没有导入精灵数据'
        : '没有符合筛选条件的精灵';

  /**
   * 单页内容：保留原 testid / data-page / aria-label / data-stagger-grid。
   * 滚动翻页模式：只有固定位置（第 0 页）挂 stagger，其余页不参与首屏 stagger，
   * 翻到任意页（含滚回上一页）卡片立即完整可见。
   * 关闭滚动翻页（replayOnPage）：回到原单页行为，trigger 含 page.key，翻页时原 stagger 重播、旧页卸载。
   */
  const renderPageContent = (
    page: SimBackpackPage,
    withStagger: boolean,
    replayOnPage = false,
  ): ReactNode => {
    const content = (staggerRef: ((node: HTMLElement | null) => void) | undefined): ReactNode =>
      standardCards ? (
        <ul
          className="sim-standard-grid"
          data-stagger-grid
          ref={staggerRef}
          data-testid="sim-standard-cards"
          data-page={page.key}
          aria-label={`${activeAccount} ${page.label} 精灵卡片`}
        >
          {page.slots.map((slot) => (
            <li
              key={slot.slot}
              className={`sim-standard-card${slot.pet ? '' : ' sim-standard-empty'}`}
              data-testid={slot.pet ? 'sim-standard-card' : 'sim-standard-empty'}
              data-slot={slot.slot}
              aria-hidden={slot.pet ? undefined : 'true'}
            >
              {slot.pet ? (
                <SimStandardCard
                  pet={slot.pet}
                  speciesEntry={speciesByGameId.get(slot.pet.gameId)}
                  sizeUnit={sizeUnit}
                />
              ) : (
                <span className="sim-standard-empty-no">
                  {page.kind === 'box' ? slot.slot : ''}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div
          className="sim-page-grid"
          data-stagger-grid
          ref={staggerRef}
          data-testid="sim-backpack-grid"
          data-page={page.key}
          aria-label={`${activeAccount} ${page.label} 背包格子`}
        >
          {page.slots.map((slot) =>
            slot.pet ? (
              <SimBackpackCard
                key={slot.slot}
                pet={slot.pet}
                slot={slot.slot}
                speciesEntry={speciesByGameId.get(slot.pet.gameId)}
                sizeUnit={sizeUnit}
                detailMetric={detailMetric}
              />
            ) : (
              <div
                key={slot.slot}
                className="sim-card sim-card-empty"
                data-testid="sim-backpack-empty-slot"
                data-slot={slot.slot}
                aria-hidden="true"
              >
                {page.kind === 'box' ? slot.slot : ''}
              </div>
            ),
          )}
        </div>
      );
    if (!withStagger) return content(undefined);
    const trigger = replayOnPage
      ? `${activeAccount}|${page.key}|${standardCards ? 'standard' : 'card'}`
      : `${activeAccount}|${standardCards ? 'standard' : 'card'}`;
    return (
      <SimStaggerGrid
        key={trigger}
        trigger={trigger}
        gridRef={firstStaggerGridRef}
        render={content}
      />
    );
  };

  const pageNodes = pages.map((page, index) => (
    <Fragment key={page.key}>{renderPageContent(page, index === 0)}</Fragment>
  ));

  /** 百叶切换键：账号 / 当前页 / 卡片样式任一变化都让整块网格播一次百叶（2026-12-22） */
  const swapKey = `${activeAccount}|${activePage?.key ?? '∅'}|${standardCards ? 'standard' : 'card'}`;
  const scrollClassName = `sim-page-scroll${standardCards ? ' sim-page-scroll-standard' : ''}`;

  return (
    <main
      className="mx-auto max-w-md collection-sim-page"
      data-testid="sim-backpack"
      data-page-turn={pageTurnMode}
      aria-label="仿真背包"
    >
      <div className="sim-page-toolbar" data-testid="sim-backpack-toolbar">
        <button
          type="button"
          className="sim-page-turn-toggle"
          data-testid="sim-backpack-turn-toggle"
          data-mode={pageTurnMode}
          aria-label={`翻页效果：${PAGE_TURN_LABELS[pageTurnMode]}，点击切换`}
          title="切换翻页效果（滚动翻页 / 百叶切换 / 关闭），与设置实时同步"
          onClick={cyclePageTurnMode}
        >
          翻页效果：{PAGE_TURN_LABELS[pageTurnMode]}
        </button>
      </div>
      {!activePage ? (
        pageTurnMode === 'blinds' ? (
          <div className={scrollClassName}>
            <BlindsSwap swapKey={swapKey}>
              <div className="sim-page-empty">
                <p className="sim-page-empty-text">{emptyText}</p>
              </div>
            </BlindsSwap>
          </div>
        ) : (
          <div className={scrollClassName}>
            <div className="sim-page-empty">
              <p className="sim-page-empty-text">{emptyText}</p>
            </div>
          </div>
        )
      ) : pageTurnMode === 'scroll' ? (
        <ScrollPageTurn
          ref={scrollTurnRef}
          pages={pageNodes}
          activeIndex={safePageIndex}
          onIndexChange={handleIndexChange}
          resetKey={activeAccount}
          className={scrollClassName}
          ariaLabel="仿真背包页面，按左右方向键或左右滑动翻页"
        />
      ) : pageTurnMode === 'blinds' ? (
        <div className={scrollClassName}>
          <BlindsSwap swapKey={swapKey}>{renderPageContent(activePage, true)}</BlindsSwap>
        </div>
      ) : (
        <div className={scrollClassName}>
          {renderPageContent(activePage, true, true)}
        </div>
      )}

      <footer className="sim-page-footer" data-testid="sim-backpack-footer">
        <div className="sim-page-footer-left">
          {activePage ? (
            <span className="sim-page-box" data-testid="sim-backpack-box">
              {activePage.label} · {activePage.filled}/30
            </span>
          ) : null}
        </div>
        {activePage ? (
          <>
          <div className="sim-page-pager">
            {showPageJump ? (
              <button
                type="button"
                className="sim-page-nav sim-page-jump min-w-[2.4rem] whitespace-nowrap px-1"
                onClick={() => goToPage(safePageIndex - PAGE_JUMP)}
                disabled={safePageIndex <= 0}
                aria-label={`后退 ${PAGE_JUMP} 页`}
                data-testid="sim-backpack-back10"
              >
                -10
              </button>
            ) : null}
            <button
              type="button"
              className="sim-page-nav"
              onClick={() => goToPage(safePageIndex - 1)}
              disabled={safePageIndex <= 0}
              aria-label="上一页"
              data-testid="sim-backpack-prev"
            >
              ‹
            </button>
            <div className="sim-page-chips" ref={chipsRef} data-testid="sim-backpack-pages">
              {visiblePageEntries.map(({ page, index }) => (
                <button
                  key={page.key}
                  type="button"
                  className="sim-page-chip"
                  aria-current={index === safePageIndex ? 'page' : undefined}
                  aria-label={`第 ${index + 1} 页 ${page.label}`}
                  title={page.label}
                  onClick={() => goToPage(index)}
                  data-testid={`sim-backpack-page-${index}`}
                >
                  {pageChipLabel(page, index)}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="sim-page-nav"
              onClick={() => goToPage(safePageIndex + 1)}
              disabled={safePageIndex >= pages.length - 1}
              aria-label="下一页"
              data-testid="sim-backpack-next"
            >
              ›
            </button>
            {showPageJump ? (
              <button
                type="button"
                className="sim-page-nav sim-page-jump min-w-[2.4rem] whitespace-nowrap px-1"
                onClick={() => goToPage(safePageIndex + PAGE_JUMP)}
                disabled={safePageIndex >= pages.length - 1}
                aria-label={`前进 ${PAGE_JUMP} 页`}
                data-testid="sim-backpack-forward10"
              >
                +10
              </button>
            ) : null}
          </div>
          <span
            className="sim-page-count"
            data-testid="sim-backpack-page-count"
            title={`第 ${safePageIndex + 1} 页 / 共 ${pages.length} 页`}
          >
            {safePageIndex + 1}/{pages.length}
          </span>
          </>
        ) : (
          <>
            <span />
            <span />
          </>
        )}
      </footer>
    </main>
  );
}

/** 账号页签只显示基础名（如「洛筱」），全名放在 title 里，免得 2/3 宽度下挤成一团。 */

function pageChipLabel(page: SimBackpackPage, index: number): string {
  if (page.kind === 'offbox') return '外';
  const number = page.boxNumber;
  if (number != null && Number.isFinite(number) && number !== Number.MAX_SAFE_INTEGER) {
    return String(number).padStart(2, '0');
  }
  return String(index + 1).padStart(2, '0');
}

function SimStandardCard({
  pet,
  speciesEntry,
  sizeUnit,
}: {
  pet: OwnedPet;
  speciesEntry: SpeciesEntry | undefined;
  sizeUnit: SizeUnit;
}) {
  const fullName = speciesDisplayName(speciesEntry, pet.name) || '未知精灵';
  const nature = pet.nature || '未知';
  const groups = (speciesEntry?.eggGroups ?? [])
    .filter((group) => group >= 2 && group <= 15)
    .map((group) => eggGroupNames[group] ?? `蛋组${group}`);
  const bodyIcon = petBodyMedalIcon(pet.medalBody, pet.weightPercent);
  const voiceIcon = petVoiceMedalIcon(pet.voiceDb);
  const voiceName = voiceMedalName(pet.voiceDb);
  const dbText =
    typeof pet.voiceDb === 'number' && Number.isFinite(pet.voiceDb) ? `${pet.voiceDb}dB` : '—dB';
  const sizeValue = sizeUnit === 'value';
  const meters = heightMetersOf(speciesEntry?.heightSize, pet.heightPercent);
  const kilograms = weightKgOf(speciesEntry?.bodySize, pet.weightPercent);
  const heightText =
    sizeValue && meters !== null ? `${meters.toFixed(2)}m` : formatPercent(pet.heightPercent);
  const weightText =
    sizeValue && kilograms !== null ? `${kilograms.toFixed(1)}kg` : formatPercent(pet.weightPercent);
  const boxLabel = pet.boxGroup || '盒外精灵';
  const position =
    boxLabel === '盒外精灵'
      ? '盒外精灵'
      : pet.slotOrder != null
        ? `第 ${pet.slotOrder} 位`
        : '';
  const genderTone =
    pet.gender === '母'
      ? 'sim-card-female'
      : pet.gender === '公'
        ? 'sim-card-male'
        : 'sim-card-unknown';
  /** 没有奖牌时 CSS 把声音上移到奖牌行（2026-11-30 用户口径）。 */
  const hasMedal = Boolean(bodyIcon || voiceIcon);

  return (
    <article
      className={`sim-std-card ${genderTone}${hasMedal ? '' : ' sim-std-no-medal'}`}
      title={`${fullName} · ${pet.account} · ${boxLabel}${position ? ` ${position}` : ''}`}
      aria-label={`${fullName}，${pet.gender}，性格${nature}，声音${dbText}，高${heightText}，重${weightText}`}
    >
      <span className="sim-std-top">
        <span className="sim-std-avatar">
          <PetAvatar
            gameId={speciesEntry?.gameId ?? pet.gameId}
            name={fullName}
            shiny={Boolean(pet.isShiny)}
            size={48}
          />
        </span>
        <span className="sim-std-right">
          {speciesEntry?.number ? (
            <span className="sim-std-no">No.{speciesEntry.number}</span>
          ) : null}
          <span className="sim-std-eggs">
            {groups.slice(0, 2).map((group) => (
              <span key={group} title={group}>
                {group}
              </span>
            ))}
          </span>
          <span className="sim-std-nature">
            <GenderMark gender={pet.gender} />
            <span className="sim-std-nature-text" title={nature}>
              {nature}
            </span>
          </span>
          <span className="sim-std-medals">
            {bodyIcon ? <img src={bodyIcon} alt={pet.medalBody} title={pet.medalBody} /> : null}
            {voiceIcon ? <img src={voiceIcon} alt={voiceName ?? ''} title={voiceName ?? ''} /> : null}
          </span>
          <span className="sim-std-db">{dbText}</span>
        </span>
      </span>
      <span
        className="sim-std-name"
        title={fullName}
        data-name-length={fullName.length > 10 ? 'long' : fullName.length > 7 ? 'mid' : 'short'}
      >
        {fullName}
      </span>
      <span className="sim-std-details">
        高{heightText} · 重{weightText}
      </span>
    </article>
  );
}

function SimBackpackCard({
  pet,
  slot,
  speciesEntry,
  sizeUnit,
  detailMetric,
}: {
  pet: OwnedPet;
  slot: number;
  speciesEntry: SpeciesEntry | undefined;
  sizeUnit: SizeUnit;
  detailMetric: CardDetailMetric;
}) {
  const fullName = speciesDisplayName(speciesEntry, pet.name) || '未知精灵';
  const displayName = compactPetName(fullName) || fullName;
  const nature = pet.nature || '未知';
  const bodyIcon = petBodyMedalIcon(pet.medalBody, pet.weightPercent);
  const voiceIcon = petVoiceMedalIcon(pet.voiceDb);
  const voiceName = voiceMedalName(pet.voiceDb);
  const dbText =
    typeof pet.voiceDb === 'number' && Number.isFinite(pet.voiceDb) ? `${pet.voiceDb}dB` : '—dB';
  // 只显示筛选头部「体重 / 身高」当前选中的那一个成长数据，位置在声音上方（2026-12-06 用户口径）
  const sizeValue = sizeUnit === 'value';
  const meters = heightMetersOf(speciesEntry?.heightSize, pet.heightPercent);
  const kilograms = weightKgOf(speciesEntry?.bodySize, pet.weightPercent);
  const heightText =
    sizeValue && meters !== null ? `${meters.toFixed(2)}m` : formatPercent(pet.heightPercent);
  const weightText =
    sizeValue && kilograms !== null ? `${kilograms.toFixed(1)}kg` : formatPercent(pet.weightPercent);
  const sizeText = detailMetric === 'weight' ? `重${weightText}` : `高${heightText}`;
  const boxLabel = pet.boxGroup || '盒外精灵';
  const position =
    boxLabel === '盒外精灵'
      ? '盒外精灵'
      : pet.slotOrder != null
        ? `第 ${pet.slotOrder} 位`
        : `第 ${slot} 格`;
  const positionText = boxLabel === '盒外精灵' ? '盒外精灵' : `${boxLabel} ${position}`;

  const genderTone =
    pet.gender === '母'
      ? 'sim-card-female'
      : pet.gender === '公'
        ? 'sim-card-male'
        : 'sim-card-unknown';
  /** 没有奖牌时 CSS 把声音上移贴着性格（2026-11-27 用户口径）。 */
  const hasMedal = Boolean(bodyIcon || voiceIcon);

  return (
    <article
      className={`sim-card ${genderTone}${hasMedal ? '' : ' sim-card-no-medal'}`}
      data-testid="sim-backpack-pet"
      data-slot={slot}
      data-account={pet.account}
      data-box={boxLabel}
      title={`${fullName} · ${pet.account} · ${positionText}`}
      aria-label={`${fullName}，${pet.gender}，性格${nature}，声音${dbText}，高${heightText}，重${weightText}，${pet.account} ${positionText}`}
    >
      <span className="sim-card-body">
        <span className="sim-card-avatar">
          <PetAvatar
            gameId={speciesEntry?.gameId ?? pet.gameId}
            name={fullName}
            shiny={Boolean(pet.isShiny)}
            size={48}
          />
        </span>
        <span className="sim-card-stats">
          <span className="sim-card-nature">
            <GenderMark gender={pet.gender} />
            <span className="sim-card-nature-text" title={`性格：${nature}`}>
              {nature}
            </span>
          </span>
          <span className="sim-card-medals">
            {bodyIcon ? <img src={bodyIcon} alt={pet.medalBody} title={pet.medalBody} /> : null}
            {voiceIcon ? <img src={voiceIcon} alt={voiceName ?? ''} title={voiceName ?? ''} /> : null}
          </span>
          <span className="sim-card-db">{dbText}</span>
        </span>
      </span>
      <span className="sim-card-name" title={fullName}>
        {displayName}
      </span>
      <span className="sim-card-size" title={sizeText} data-testid="sim-backpack-size">
        {sizeText}
      </span>
    </article>
  );
}
