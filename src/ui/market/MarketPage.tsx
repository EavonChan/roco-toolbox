import { useMemo, useState } from 'react';
import {
  hasSignedInToday,
  PRICE_MAX,
  PRICE_MIN,
  SIGN_IN_POINTS,
} from '../../domain/market';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import type { PetTag } from '../../domain/petFilters';
import { eggGroupNames, species } from '../../data/catalog';
import { FilterAccordion } from '../FilterAccordion';
import { Button } from '../primitives/Button';
import { FilterOptionRow } from '../primitives/FilterOptionRow';
import { ModalSurface } from '../primitives/ModalSurface';
import { SearchField } from '../primitives/SearchField';
import { CARD } from '../primitives/styles';
import { EggArt } from '../plan/EggStockPanel';
import { EggGroupCard } from '../plan/EggGroupCard';
import { MarketEggCard } from './MarketEggCard';
import { setPrice } from './marketActions';
import { marketErrorText } from './marketServerModel';
import { isEggOnShelf } from './tradable';
import {
  BODY_OPTIONS,
  VOICE_OPTIONS,
  browseGroups,
  type MarketSortOrder,
  emptyFilters,
  activeOrderForEgg,
  isSold,
  listingStatusText,
  marketEggOf,
  marketEggs,
  matchesFilters,
  myListingRows,
  myOrderRows,
  nameOf,
  natureOptions,
  orderStatusText,
  priceOf,
  sortRows,
  stateOf,
  type MarketData,
  type MarketEggDetail,
  type MarketFilters,
  type MarketRow,
  type MarketSort,
} from './marketModel';

/**
 * 集市页（2026-12-06 第 2 段；同日下午接蛋仓真实蛋 + 筛选）。
 *
 * 蛋来自蛋仓（`eggs` 与 `EggStockPanel` 同一份）；积分只认服务端（2026-12-08 用户口径：
 * 本地账本作废），没有 `data.points` 时余额写「—」，购买 / 签到 / 撤单都必须先登录。
 * 蛋仓「挂出」只是可换标记，集市「上架」必须填价后才出现在在售里。
 * 版式沿用已确认原型（三 tab + ×N 聚合卡）。
 *
 * 2026-12-06 卡片移植：点组卡不再行内展开，改为 `ModalSurface` 悬浮窗，窗内两列网格渲染
 * `MarketEggCard`（设计稿 `原型/蛋卡片-市集编辑器-2026-12-06.html`）；购买 / 改价 / 下架 /
 * 撤单 / 签到仍走原来那套动作。
 */
export type MarketTab = 'browse' | 'mine' | 'orders';

type SheetState =
  | { kind: 'price'; egg: WorkflowEgg; current?: number }
  | { kind: 'buy'; egg: WorkflowEgg; price: number; name: string; sellerName: string };

/** 服务端动作（2026-12-08）：由 `MarketPane` 调 `/api/market/*`，成功后刷新共享快照。 */
export interface MarketActions {
  list: (egg: WorkflowEgg, price: number) => Promise<void>;
  reprice: (egg: WorkflowEgg, price: number) => Promise<void>;
  unlist: (egg: WorkflowEgg) => Promise<void>;
  buy: (egg: WorkflowEgg) => Promise<void>;
  cancel: (orderId: string) => Promise<void>;
  ship: (orderId: string) => Promise<void>;
  confirm: (orderId: string) => Promise<void>;
  signIn: () => Promise<void>;
}

export interface MarketServerNotice {
  loading?: boolean;
  error?: string;
  unauthorized?: boolean;
  onRetry?: () => void;
}

export interface MarketPageProps {
  data: MarketData;
  eggs: readonly WorkflowEgg[];
  me: string;
  now: number;
  busy: boolean;
  /**
   * 嵌在「换蛋」页里（2026-12-06 入口改版）：不画自己的大标题和二级 tab，
   * 只留积分条 + 筛选 + 蛋卡 + 我的货架 / 我的订单入口。
   */
  embedded?: boolean;
  /** 首次挂载时落在哪个二级视图（从「我的」页货架 / 订单入口直达时用，2026-12-07）。 */
  initialTab?: MarketTab;
  /**
   * 卡面额外展示数据（按蛋 id）：目前只有声音分贝。
   * 不传 = 卡面分贝写「—」；蛋高 / 蛋重 / 亲本仍从蛋仓的 `heightCm` / `weightGrams` / `parents` 取。
   */
  eggDetails?: Record<string, MarketEggDetail>;
  onChange: (next: MarketData) => void;
  /** 蛋仓「下架」：与 EggStockPanel 的 `{type:'list', id, listed}` 同一个 action。 */
  onToggleListed: (eggId: string, listed: boolean) => Promise<void>;
  /** 服务端动作；不传 = 未登录，只展示商品与蛋，购买 / 签到 / 撤单不可用。 */
  actions?: MarketActions;
  /** 服务端读取状态：登录页 / 网络失败 / 重试。 */
  server?: MarketServerNotice;
}

const TABS: Array<{ id: MarketTab; label: string; testId: string }> = [
  { id: 'browse', label: '集市', testId: 'market-tab-browse' },
  { id: 'mine', label: '我的货架', testId: 'market-tab-mine' },
  { id: 'orders', label: '我的订单', testId: 'market-tab-orders' },
];

const SORTS: Array<{ id: MarketSort; label: string; testId: string }> = [
  { id: 'price', label: '价格', testId: 'market-sort-price' },
  { id: 'listed', label: '上架时间', testId: 'market-sort-listed' },
  { id: 'species', label: '物种', testId: 'market-sort-species' },
];

export function MarketPage({
  data,
  eggs,
  me,
  now,
  busy,
  embedded = false,
  initialTab,
  eggDetails,
  onChange,
  onToggleListed,
  actions,
  server,
}: MarketPageProps) {
  const [tab, setTab] = useState<MarketTab>(initialTab ?? 'browse');
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [price, setPriceText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<MarketFilters>(emptyFilters);
  const [sort, setSort] = useState<MarketSort>('price');
  /** 2026-12-08 用户要求：排序行最右侧加正序 / 倒序。 */
  const [order, setOrder] = useState<MarketSortOrder>('asc');
  const [pendingEggId, setPendingEggId] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState(false);

  // 积分只认服务端（2026-12-08 用户口径）：只有 `serverMode` 快照里的 points 才算数；
  // 没有就写「—」，不再回退本地账本，也不显示缓存里的旧服务端数字。
  const serverPoints = data.serverMode === true ? data.points : undefined;
  const available = serverPoints?.available ?? null;
  const settling = serverPoints?.settling ?? null;
  const loggedIn = Boolean(actions);
  const signed = loggedIn && data.serverMode === true && hasSignedInToday(stateOf(data), me, now);
  const actionBusy = busy || actionPending;
  const groups = useMemo(
    () => browseGroups(data, eggs, me, filters, sort, order),
    [data, eggs, me, filters, sort, order],
  );
  const myListings = useMemo(() => myListingRows(data, eggs, me), [data, eggs, me]);
  const myOrders = useMemo(() => myOrderRows(data, eggs, me), [data, eggs, me]);
  const natures = useMemo(() => natureOptions(eggs, data), [eggs, data]);
  const selectedFilterCount =
    filters.species.length +
    filters.eggGroups.length +
    filters.natures.length +
    filters.bodies.length +
    filters.voices.length +
    (filters.minPrice.trim() || filters.maxPrice.trim() ? 1 : 0);
  const priceActive = Boolean(filters.minPrice.trim() || filters.maxPrice.trim());
  const marketBase = useMemo(
    () => marketEggs(eggs, data).filter((egg) => !isSold(data, egg.id) && !activeOrderForEgg(data, egg.id)),
    [data, eggs],
  );
  const facetCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const countWith = (patch: Partial<MarketFilters>): number =>
      marketBase.filter((egg) => matchesFilters(egg, data, { ...filters, ...patch })).length;
    const speciesIds = [...new Set(marketBase.map((egg) => String(egg.eggGameId)))];
    speciesIds.forEach((id) => {
      counts[`species:${id}`] = countWith({ species: [id] });
    });
    const groupIds = [
      ...new Set(
        marketBase.flatMap(
          (egg) => species.find((entry) => entry.gameId === egg.eggGameId)?.eggGroups ?? [],
        ),
      ),
    ];
    groupIds.forEach((id) => {
      counts[`eggGroup:${id}`] = countWith({ eggGroups: [String(id)] });
    });
    natures.forEach((value) => {
      counts[`nature:${value}`] = countWith({ natures: [value] });
    });
    BODY_OPTIONS.forEach((value) => {
      counts[`body:${value}`] = countWith({ bodies: [value] });
    });
    VOICE_OPTIONS.forEach((value) => {
      counts[`voice:${value}`] = countWith({ voices: [value] });
    });
    return counts;
  }, [BODY_OPTIONS, VOICE_OPTIONS, data, filters, marketBase, natures]);
  const tag = (kind: string, value: string): PetTag => ({
    id: `${kind}:${value}`,
    kind: kind as PetTag['kind'],
    label: value,
  });
  const speciesTags = [...new Set(marketBase.map((egg) => String(egg.eggGameId)))]
    .map((id) => ({ id, label: nameOf(Number(id)) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'zh'))
    .map(({ id, label }): PetTag => ({ id: `species:${id}`, kind: 'nature' as PetTag['kind'], label }));
  const eggGroupTags = [
    ...new Set(
      marketBase.flatMap(
        (egg) => species.find((entry) => entry.gameId === egg.eggGameId)?.eggGroups ?? [],
      ),
    ),
  ]
    .map((id): PetTag => ({
      id: `eggGroup:${id}`,
      kind: 'eggGroup',
      label: eggGroupNames[id] ?? `蛋组${id}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'zh'));
  const natureTags = natures.map((value) => tag('nature', value));
  const bodyTags = BODY_OPTIONS.map((value) => tag('body', value));
  const voiceTags = VOICE_OPTIONS.map((value) => tag('voice', value));
  const selectedTagIds = new Set([
    ...filters.species.map((value) => `species:${value}`),
    ...filters.eggGroups.map((value) => `eggGroup:${value}`),
    ...filters.natures.map((value) => `nature:${value}`),
    ...filters.bodies.map((value) => `body:${value}`),
    ...filters.voices.map((value) => `voice:${value}`),
  ]);
  const selectedFilterLabels = [
    ...filters.species.map((value) => nameOf(Number(value))),
    ...filters.eggGroups.map((value) => eggGroupNames[Number(value)] ?? `蛋组${value}`),
    ...filters.natures,
    ...filters.bodies,
    ...filters.voices,
    ...(priceActive
      ? [`价格 ${filters.minPrice || '0'}–${filters.maxPrice || '不限'}`]
      : []),
  ];

  /** 服务端动作统一入口：防重复提交、401/网络失败映射、成功后关弹层。 */
  const perform = (action: () => Promise<void>, done: string): void => {
    if (actionPending) return;
    setActionPending(true);
    setError('');
    setNotice('');
    void action()
      .then(() => {
        setNotice(done);
        setSheet(null);
      })
      .catch((failure: unknown) => setError(marketErrorText(failure)))
      .finally(() => setActionPending(false));
  };

  const openPriceSheet = (egg: WorkflowEgg, current?: number): void => {
    setSheet({ kind: 'price', egg, current });
    setPriceText(current == null ? '' : String(current));
    setError('');
    setNotice('');
  };

  const confirmSheet = (): void => {
    if (!sheet) return;
    if (sheet.kind === 'buy') {
      if (!actions) {
        setError('登录后才能购买');
        return;
      }
      perform(() => actions.buy(sheet.egg), `已下单：结算中 ${sheet.price} 分，等卖家交付后确认。`);
      return;
    }
    const value = Number(price);
    if (!Number.isInteger(value) || value < PRICE_MIN || value > PRICE_MAX) {
      setError(`价格必须是 ${PRICE_MIN}~${PRICE_MAX} 的整数`);
      return;
    }
    setError('');
    setNotice('');
    // 上架 = 第一次填价（POST）；改价 = 已有挂单（PATCH）。
    const existing = data.prices[sheet.egg.id] != null;
    if (actions) {
      perform(
        () => existing ? actions.reprice(sheet.egg, value) : actions.list(sheet.egg, value),
        existing ? `已改价：${value} 分。` : `已上架：${value} 分。`,
      );
      return;
    }
    // 本地演示兜底：先写价格，再补「已上架」标记；只改价时不重复挂出。
    try {
      onChange(setPrice(data, sheet.egg.id, value, now));
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
      return;
    }
    if (existing) {
      setNotice(`已改价：${value} 分。`);
      setSheet(null);
      return;
    }
    setPendingEggId(sheet.egg.id);
    void onToggleListed(sheet.egg.id, true)
      .then(() => {
        setNotice(`已上架：${value} 分。`);
        setSheet(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : '上架失败'))
      .finally(() => setPendingEggId(null));
  };

  const toggleListed = (egg: WorkflowEgg): void => {
    setError('');
    setNotice('');
    if (actions) {
      setPendingEggId(egg.id);
      perform(
        () => actions.unlist(egg).finally(() => setPendingEggId(null)),
        '已下架，集市里不再显示。',
      );
      return;
    }
    setPendingEggId(egg.id);
    void onToggleListed(egg.id, false)
      .then(() => setNotice('已下架，集市里不再显示。'))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : '下架失败'))
      .finally(() => setPendingEggId(null));
  };

  const toggleFilter = (kind: 'species' | 'eggGroups' | 'natures' | 'bodies' | 'voices', value: string): void => {
    setFilters((current) => {
      const list = current[kind];
      return {
        ...current,
        [kind]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
      };
    });
  };

  const chip = (label: string, active: boolean, onClick: () => void, testId: string) => (
    <button
      key={testId}
      type="button"
      aria-pressed={active}
      data-testid={testId}
      onClick={onClick}
      className={`min-h-[26px] rounded-md border px-2 text-[10.5px] ${
        active
          ? 'border-emerald-500 bg-emerald-50 font-medium text-emerald-700'
          : 'border-slate-200 bg-white text-slate-500'
      }`}
    >
      {label}
    </button>
  );

  const rowOfGroup = (egg: WorkflowEgg, rows: Map<string, MarketRow>): MarketRow => {
    const row = rows.get(egg.id);
    if (row) return row;
    const priced = priceOf(data, egg.id);
    return {
      egg,
      price: priced?.price,
      listedAt: priced?.at,
      ordered: false,
      own: egg.accountId === me,
      sellerName: egg.accountId === me ? '我' : egg.accountName || egg.gameAccountKey,
    };
  };

  /**
   * 卡面蛋：蛋仓行 + 卡面额外数据（分贝）。缺蛋高 / 蛋重 / 亲本都由卡面自己写「—」，
   * 这里不补默认值。
   */
  const eggCard = (row: MarketRow) => {
    const poor = available == null || available < row.price!;
    const buyTitle = row.ordered
      ? '已被下单'
      : row.own
        ? '自己的上架'
        : available == null
          ? '登录后购买'
          : poor
            ? '积分不足'
            : undefined;
    return (
      <MarketEggCard
        key={row.egg.id}
        egg={marketEggOf(row.egg, eggDetails?.[row.egg.id])}
        name={nameOf(row.egg.eggGameId)}
        sellerName={row.sellerName}
        price={row.price!}
        ordered={row.ordered}
        own={row.own}
        buyTitle={buyTitle}
        busy={actionBusy}
        onAddToCart={() => {
          setError('');
          setNotice('购物车暂未开放');
        }}
        onBuy={() => {
          if (row.own || row.ordered) return;
          if (available == null) {
            setNotice('');
            setError('登录后才能购买');
            return;
          }
          if (poor) {
            setNotice('');
            setError('积分不足');
            return;
          }
          setSheet({
            kind: 'buy',
            egg: row.egg,
            price: row.price!,
            name: nameOf(row.egg.eggGameId),
            sellerName: row.sellerName,
          });
          setError('');
          setNotice('');
        }}
      />
    );
  };

  /** 悬浮窗里的蛋卡：同物种的命中项按当前排序铺成两列（网格由父组件负责）。 */
  const browseCards = (entry: ReturnType<typeof browseGroups>[number]) =>
    sortRows(
      entry.group.items.map((item) => rowOfGroup(item.egg, entry.rowById)),
      sort,
      order,
    ).map((row) => eggCard(row));

  const openEntry =
    openGroup == null ? undefined : groups.find((entry) => entry.group.key === openGroup);

  const browsePanel =
    groups.length === 0 ? (
      <div data-testid="market-empty-browse" className="py-8 text-center">
        <strong className="block text-sm text-slate-700">集市还没有上架的蛋</strong>
        <p className="mt-1 text-xs text-slate-500">到蛋仓把蛋挂出，再回货架填价上架。</p>
      </div>
    ) : (
      <>
        <div className="grid grid-cols-4 gap-1.5" data-testid="market-grid" data-tour="market-grid">
          {groups.map((entry) => {
            const { group } = entry;
            const isOpen = openGroup === group.key;
            return (
              <EggGroupCard
                key={group.key}
                group={group}
                total={entry.total}
                name={nameOf}
                expanded={isOpen}
                onToggle={() => setOpenGroup(isOpen ? null : group.key)}
                footerText={`${group.items.length} 颗在售`}
              />
            );
          })}
        </div>
        {openEntry ? (
          <ModalSurface
            open
            title={`集市 · ${nameOf(openEntry.group.eggGameId)}`}
            placement="dialog"
            size="lg"
            testId="market-group-dialog"
            onClose={() => setOpenGroup(null)}
          >
            <div className="grid grid-cols-2 gap-2 p-2" data-testid="market-egg-grid">
              {browseCards(openEntry)}
            </div>
          </ModalSurface>
        ) : null}
      </>
    );

  const myListingRow = (row: MarketRow) => {
    const onShelf = isEggOnShelf(row.egg, row.price) || row.ordered;
    const status = listingStatusText(data, row.egg);
    const sold = status === '已成交';
    const locked = row.ordered || actionBusy || sold;
    return (
      <div
        key={row.egg.id}
        data-testid="market-my-listing"
        data-egg-id={row.egg.id}
        data-ordered={row.ordered ? 'true' : 'false'}
        data-price={row.price ?? ''}
        className="flex w-full items-center gap-1.5 border-t border-dashed border-slate-200 px-1 py-1.5 first:border-t-0"
      >
        <EggArt
          eggGameId={row.egg.eggGameId}
          name={nameOf(row.egg.eggGameId)}
          size={28}
          kind={row.egg.kind}
          itemConfId={row.egg.itemConfId}
        />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[11px] leading-4">{nameOf(row.egg.eggGameId)}</strong>
          <span className="block truncate text-[9.5px] leading-4 text-slate-500">
            {`${row.egg.body} · ${row.egg.voice} · ${status}`}
          </span>
        </span>
        {row.price != null ? (
          <span className="shrink-0 text-[11.5px] font-bold tabular-nums text-emerald-700">{row.price}</span>
        ) : (
          <span className="shrink-0 rounded bg-amber-50 px-1 text-[10px] leading-4 text-amber-700">未上架</span>
        )}
        {!onShelf ? (
          <Button
            size="sm"
            data-testid="market-list"
            data-egg-id={row.egg.id}
            disabled={locked || pendingEggId === row.egg.id}
            onClick={() => openPriceSheet(row.egg, row.price)}
          >
            上架
          </Button>
        ) : sold ? null : (
          <>
            <Button
              size="sm"
              variant="secondary"
              data-testid="market-reprice"
              disabled={locked}
              title={row.ordered ? '已有订单，需先撤单' : undefined}
              onClick={() => openPriceSheet(row.egg, row.price)}
            >
              改价
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-testid="market-unlist"
              disabled={locked || pendingEggId === row.egg.id}
              title={row.ordered ? '已有订单，需先撤单' : undefined}
              onClick={() => toggleListed(row.egg)}
            >
              下架
            </Button>
          </>
        )}
      </div>
    );
  };

  const minePanel =
    myListings.length === 0 ? (
      <div data-testid="market-empty-mine" className="py-8 text-center">
        <strong className="block text-sm text-slate-700">你的货架还空着</strong>
        <p className="mt-1 text-xs text-slate-500">到蛋仓点「挂出」，再回货架填价上架。</p>
      </div>
    ) : (
      <>
        <div className="rounded-xl border border-slate-200 p-2">{myListings.map(myListingRow)}</div>
        {myListings.some((row) => row.ordered) ? (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
            已有人下单：改价与下架暂不可用，等买家撤单或单子结束。
          </p>
        ) : null}
      </>
    );

  const ordersPanel =
    myOrders.length === 0 ? (
      <div data-testid="market-empty-orders" className="py-8 text-center">
        <strong className="block text-sm text-slate-700">还没有订单</strong>
        <p className="mt-1 text-xs text-slate-500">下单后会出现在这里，交付前可以撤单。</p>
      </div>
    ) : (
      <>
        <div className="rounded-xl border border-slate-200 p-2">
          {myOrders.map(({ order, egg, sellerName }) => {
            const side = order.buyerAccountId === me ? 'buy' : 'sell';
            const statusText = side === 'sell' && order.status === 'placed'
              ? '已下单，等你交付'
              : orderStatusText(order);
            const canCancel = !!actions && (side === 'buy'
              ? order.status === 'placed'
              : order.status === 'placed' || order.status === 'delivered');
            const canShip = !!actions && side === 'sell' && order.status === 'placed';
            const canConfirm = !!actions && side === 'buy' &&
              (order.status === 'placed' || order.status === 'delivered');
            const cancel = () => {
              if (!actions) {
                setError('登录后才能撤单');
                return;
              }
              perform(() => actions.cancel(order.id), `已撤单：${order.price} 分退回，已重新上架。`);
            };
            return (
              <div
                key={order.id}
                data-testid="market-my-order"
                data-order-id={order.id}
                data-status={order.status}
                data-side={side}
                className="flex w-full items-center gap-1.5 border-t border-dashed border-slate-200 px-1 py-1.5 first:border-t-0"
              >
                {egg ? (
                  <EggArt
                    eggGameId={egg.eggGameId}
                    name={nameOf(egg.eggGameId)}
                    size={28}
                    kind={egg.kind}
                    itemConfId={egg.itemConfId}
                  />
                ) : null}
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-[11px] leading-4">
                    {egg ? nameOf(egg.eggGameId) : '蛋'}
                  </strong>
                  <span className="block truncate text-[9.5px] leading-4 text-slate-500">
                    {`${side === 'sell' ? '买家' : sellerName} · ${statusText}`}
                  </span>
                </span>
                <span className="shrink-0 text-[11.5px] font-bold tabular-nums text-emerald-700">{order.price}</span>
                {canShip ? (
                  <Button
                    size="sm"
                    data-testid="market-ship-order"
                    disabled={actionBusy}
                    onClick={() => perform(() => actions!.ship(order.id), '已交付，等买家确认收货。')}
                  >
                    已交付
                  </Button>
                ) : null}
                {canConfirm ? (
                  <Button
                    size="sm"
                    data-testid="market-confirm-order"
                    disabled={actionBusy}
                    onClick={() => perform(() => actions!.confirm(order.id), '已确认收货，积分已结算给卖家。')}
                  >
                    确认收货
                  </Button>
                ) : null}
                {canCancel ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid="market-cancel-order"
                    disabled={actionBusy}
                    onClick={cancel}
                  >
                    撤单
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          买家结算中可撤单 / 直接确认收货；卖家结算中或已交付后可取消。撤单积分全额退回。
        </p>
      </>
    );

  const toggleTag = (kind: 'species' | 'eggGroups' | 'natures' | 'bodies' | 'voices', tagId: string): void => {
    toggleFilter(kind, tagId.split(':').slice(1).join(':'));
  };
  const clearTag = (kind: 'species' | 'eggGroups' | 'natures' | 'bodies' | 'voices'): void => {
    setFilters((current) => ({ ...current, [kind]: [] }));
  };
  const filterDimensions = [
    {
      id: 'nature',
      label: '性格',
      options: [],
      selected: filters.natures,
      onToggle: () => undefined,
      onClear: () => clearTag('natures'),
      hideClear: true,
      content: (
        <FilterOptionRow
          kind="nature"
          tags={natureTags}
          selected={selectedTagIds}
          counts={facetCounts}
          onToggle={(tagId) => toggleTag('natures', tagId)}
          onClear={() => clearTag('natures')}
          testIdPrefix="market-nature"
          showCount
        />
      ),
    },
    {
      id: 'species',
      label: '物种',
      options: [],
      selected: filters.species,
      onToggle: () => undefined,
      onClear: () => clearTag('species'),
      hideClear: true,
      content: (
        <FilterOptionRow
          kind="species"
          tags={speciesTags}
          selected={selectedTagIds}
          counts={facetCounts}
          onToggle={(tagId) => toggleTag('species', tagId)}
          onClear={() => clearTag('species')}
          testIdPrefix="market-species"
          showCount
        />
      ),
    },
    {
      id: 'eggGroup',
      label: '蛋组',
      options: [],
      selected: filters.eggGroups,
      onToggle: () => undefined,
      onClear: () => clearTag('eggGroups'),
      hideClear: true,
      content: (
        <FilterOptionRow
          kind="eggGroup"
          tags={eggGroupTags}
          selected={selectedTagIds}
          counts={facetCounts}
          onToggle={(tagId) => toggleTag('eggGroups', tagId)}
          onClear={() => clearTag('eggGroups')}
          testIdPrefix="market-eggGroup"
          showCount
        />
      ),
    },
  ];

  const filterBody = (
    <>
      <FilterAccordion inline dimensions={filterDimensions} />
      <div className="mt-1 space-y-0.5">
        <FilterOptionRow
          kind="body"
          label="体型:"
          tags={bodyTags}
          selected={selectedTagIds}
          counts={facetCounts}
          onToggle={(tagId) => toggleTag('bodies', tagId)}
          onClear={() => clearTag('bodies')}
          testIdPrefix="market-body"
          showIconCount
        />
        <FilterOptionRow
          kind="voice"
          label="声音:"
          tags={voiceTags}
          selected={selectedTagIds}
          counts={facetCounts}
          onToggle={(tagId) => toggleTag('voices', tagId)}
          onClear={() => clearTag('voices')}
          testIdPrefix="market-voice"
          showIconCount
        />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1" data-testid="market-filter-price">
        <span className="w-7 shrink-0 text-[9px] text-slate-400">价格</span>
        <input
          type="number"
          min={PRICE_MIN}
          max={PRICE_MAX}
          inputMode="numeric"
          aria-label="最低价格"
          data-testid="market-price-min"
          value={filters.minPrice}
          onChange={(event) => setFilters((current) => ({ ...current, minPrice: event.target.value }))}
          className="min-h-[26px] w-14 rounded border border-slate-200 px-1 text-[10.5px] tabular-nums"
        />
        <span className="text-[10px] text-slate-400">–</span>
        <input
          type="number"
          min={PRICE_MIN}
          max={PRICE_MAX}
          inputMode="numeric"
          aria-label="最高价格"
          data-testid="market-price-max"
          value={filters.maxPrice}
          onChange={(event) => setFilters((current) => ({ ...current, maxPrice: event.target.value }))}
          className="min-h-[26px] w-14 rounded border border-slate-200 px-1 text-[10.5px] tabular-nums"
        />
        <span className="text-[10px] text-slate-400">积分</span>
      </div>
    </>
  );

  const sheetTitle =
    sheet?.kind === 'buy'
      ? '确认购买'
      : sheet?.kind === 'price'
        ? !sheet.egg.listed || sheet.current == null
          ? '上架到集市'
          : '修改价格'
        : '';
  const sheetOkText =
    sheet?.kind === 'buy'
      ? '确认购买'
      : sheet?.kind === 'price'
        ? !sheet.egg.listed || sheet.current == null
          ? '上架'
          : '保存'
        : '';

  return (
    <section
      className={embedded ? 'flex min-w-0 flex-col' : CARD}
      data-testid="market-page"
      data-embedded={embedded ? 'true' : undefined}
    >
      {embedded ? null : (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold leading-6 text-slate-900">集市</h2>
            <p className="text-[11px] leading-4 text-slate-500">全服 · 不分组 · 只做上架与购买</p>
          </div>
        </div>
      )}
      {tab === 'browse' ? (
        <div className={embedded ? 'flex items-center justify-between gap-2' : 'mt-1 flex items-center justify-between gap-2'}>
        <span
          data-testid="market-balance"
          data-tour="market-balance"
          className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] tabular-nums text-emerald-700"
        >
          {`可用 ${available ?? '—'} · 结算中 ${settling ?? '—'}`}
        </span>
        <Button
          size="sm"
          variant={signed ? 'secondary' : 'primary'}
          data-testid="market-signin"
          disabled={!loggedIn || signed || actionBusy}
          title={!loggedIn ? '登录后签到' : undefined}
          onClick={() => {
            if (!actions) {
              setError('登录后才能签到');
              return;
            }
            perform(() => actions.signIn(), `已签到：+${SIGN_IN_POINTS} 分`);
          }}
        >
          {!loggedIn ? '签到' : signed ? '今日已签' : actionBusy ? '签到中' : `签到 +${SIGN_IN_POINTS}`}
        </Button>
        </div>
      ) : null}

      {server?.unauthorized ? (
        <p data-testid="market-login-hint" className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
          登录后才能同步集市与积分；下面是本机演示数据。
        </p>
      ) : null}
      {server?.loading ? (
        <p data-testid="market-loading" className="mt-2 text-[11px] text-slate-500">正在读取集市…</p>
      ) : null}
      {server?.error ? (
        <div role="alert" data-testid="market-server-error" className="mt-2 flex items-center justify-between rounded-lg bg-rose-50 px-2 py-1 text-[11px] text-rose-700">
          <span>集市读取失败：{server.error}</span>
          {server.onRetry ? (
            <Button size="sm" variant="text" onClick={server.onRetry}>重试</Button>
          ) : null}
        </div>
      ) : null}

      {embedded ? null : (
        <div className="mt-2 flex gap-1.5" role="tablist" aria-label="集市分区">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              data-testid={item.testId}
              onClick={() => {
                setTab(item.id);
                setError('');
                setNotice('');
              }}
              className={`min-h-[30px] flex-1 rounded-lg border px-1 text-[12px] ${
                tab === item.id
                  ? 'border-emerald-200 bg-emerald-50 font-semibold text-emerald-700'
                  : 'border-transparent bg-slate-100 text-slate-500'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {tab === 'browse' ? (
        <div className="relative mt-2 space-y-1.5" data-testid="market-browse-filters">
          {/* 2026-12-08 用户要求：搜索 / 筛选 / 重置同一行；筛选面板改浮层，不挤压下方 */}
          <div className="flex items-center gap-1.5" data-testid="market-search-row">
            <div className="min-w-0 flex-1">
              <SearchField
                label="搜索蛋名"
                value={filters.query}
                onValueChange={(query) => setFilters((current) => ({ ...current, query }))}
                placeholder="搜索蛋名"
                testId="market-search"
                className="[&_input]:text-left"
              />
            </div>
            <button
              type="button"
              aria-expanded={filtersOpen}
              data-testid="market-filters-toggle"
              onClick={() => setFiltersOpen((open) => !open)}
              className="min-h-[30px] shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[10.5px] text-slate-600"
            >
              筛选{selectedFilterCount > 0 ? `（${selectedFilterCount}）` : ''} {filtersOpen ? '▲' : '▼'}
            </button>
            <button
              type="button"
              data-testid="market-filters-reset"
              onClick={() => setFilters(emptyFilters())}
              className="min-h-[30px] shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[10.5px] text-slate-500"
            >
              重置{selectedFilterCount > 0 ? `（${selectedFilterCount}）` : ''}
            </button>
          </div>
          <div className="flex items-center gap-1" data-testid="market-sort">
            <span className="shrink-0 text-[9px] text-slate-400">排序</span>
            {SORTS.map((item) => chip(item.label, sort === item.id, () => setSort(item.id), item.testId))}
            <div
              className="ml-auto flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5"
              data-testid="market-sort-order"
              role="group"
              aria-label="排序方向"
            >
              {([['asc', '正序', 'market-sort-asc'], ['desc', '倒序', 'market-sort-desc']] as const).map(
                ([value, label, testId]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={order === value}
                    data-testid={testId}
                    onClick={() => setOrder(value)}
                    className={`flex min-h-6 min-w-0 items-center justify-center rounded-md px-1.5 text-[10.5px] ${order === value ? 'bg-white font-semibold text-emerald-700 shadow-sm' : 'text-slate-500'}`}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
          </div>
          {filtersOpen ? (
            <div
              className="absolute left-0 right-0 top-full z-30 mt-1 max-h-[60vh] space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
              data-testid="market-filters"
            >
              {filterBody}
              {selectedFilterLabels.length > 0 ? (
                <p className="text-xs text-slate-500" data-testid="market-filters-selected">
                  已选：{selectedFilterLabels.join('、')}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {error && !sheet ? (
        <p role="alert" className="mt-2 text-xs text-rose-600">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-2 text-xs text-emerald-700">
          {notice}
        </p>
      ) : null}
      <div className="mt-2">{tab === 'browse' ? browsePanel : tab === 'mine' ? minePanel : ordersPanel}</div>

      {sheet ? (
        <ModalSurface
          open
          title={sheetTitle}
          placement="sheet"
          onClose={() => setSheet(null)}
          footer={
            <div className="flex w-full gap-2">
              <Button size="sm" variant="secondary" className="flex-1" onClick={() => setSheet(null)}>
                取消
              </Button>
              <Button size="sm" className="flex-1" data-testid="market-sheet-ok" disabled={actionBusy} onClick={confirmSheet}>
                {sheetOkText}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-2 p-3">
            {sheet.kind === 'buy' ? (
              <p className="text-[11px] text-slate-500">{`${sheet.name} · ${sheet.sellerName}`}</p>
            ) : (
              <p className="text-[11px] text-slate-500">{`${nameOf(sheet.egg.eggGameId)} · ${sheet.egg.body} · ${sheet.egg.voice}`}</p>
            )}
            {sheet.kind === 'price' && sheet.egg.listed && sheet.current != null ? (
              <p className="text-[11px] text-slate-500">改了立刻生效；已有人下单后不能改。</p>
            ) : null}
            <label className="flex items-center gap-2">
              <span className="shrink-0 text-[11px] text-slate-600">价格</span>
              <input
                type="number"
                min={PRICE_MIN}
                max={PRICE_MAX}
                inputMode="numeric"
                aria-label="价格"
                data-testid="market-price-input"
                value={sheet.kind === 'buy' ? String(sheet.price) : price}
                readOnly={sheet.kind === 'buy'}
                onChange={(event) => setPriceText(event.target.value)}
                className="min-h-[34px] flex-1 rounded-lg border border-slate-200 px-2 text-sm tabular-nums text-slate-700 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              />
              <span className="shrink-0 text-[10px] text-slate-400">积分</span>
            </label>
            {sheet.kind === 'price' && (!sheet.egg.listed || sheet.current == null) ? (
              <p className="text-[10px] text-slate-500">必须填 1~999；没填价格不会上架。</p>
            ) : null}
            {sheet.kind === 'buy' ? (
              <p className="text-[10px] text-slate-500">{`下单后结算中 ${sheet.price} 分；卖家 48 小时内未交付会自动退回。`}</p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-rose-600">
                {error}
              </p>
            ) : null}
          </div>
        </ModalSurface>
      ) : null}
    </section>
  );
}
