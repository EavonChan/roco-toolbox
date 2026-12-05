import { Fragment, useMemo, useState } from 'react';
import {
  availableBalance,
  frozenBalance,
  hasSignedInToday,
  PRICE_MAX,
  PRICE_MIN,
  SIGN_IN_POINTS,
} from '../../domain/market';
import { species } from '../../data/catalog';
import { Button } from '../primitives/Button';
import { ModalSurface } from '../primitives/ModalSurface';
import { CARD } from '../primitives/styles';
import { EggArt } from '../plan/EggStockPanel';
import { EggGroupCard } from '../plan/EggGroupCard';
import { buy, cancelMine, listEgg, reprice, signInToday, unlistMine } from './marketActions';
import {
  activeOrderOf,
  browseGroups,
  listingStatusText,
  myListingRows,
  myOrderRows,
  orderStatusText,
  type MarketData,
  type MarketEgg,
  type MarketRow,
} from './marketModel';

/**
 * 集市页（2026-12-06，第 2 段）。
 *
 * 版式照 `docs/preview/集市-2026-12-05.html`：蛋卡片 ×N 聚合（复用蛋仓的 EggGroupCard）、
 * 集市 / 我的挂单 / 我的订单 三 tab、上架 / 改价 / 下架 / 买 / 撤单。
 * 状态由调用方传入（`MarketScreen` 接本地 store，测试直接传 S0/S1 夹具）。
 */
type MarketTab = 'browse' | 'mine' | 'orders';

type SheetState =
  | { kind: 'list'; egg: MarketEgg }
  | { kind: 'edit'; listingId: string }
  | { kind: 'buy'; listingId: string; price: number; name: string; sellerName: string };

export interface MarketPageProps {
  data: MarketData;
  me: string;
  now: number;
  onChange: (next: MarketData) => void;
}

const TABS: Array<{ id: MarketTab; label: string; testId: string }> = [
  { id: 'browse', label: '集市', testId: 'market-tab-browse' },
  { id: 'mine', label: '我的挂单', testId: 'market-tab-mine' },
  { id: 'orders', label: '我的订单', testId: 'market-tab-orders' },
];

const nameOf = (eggGameId: number): string =>
  species.find((entry) => entry.gameId === eggGameId)?.name ?? '未收录精灵';

export function MarketPage({ data, me, now, onChange }: MarketPageProps) {
  const [tab, setTab] = useState<MarketTab>('browse');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const available = availableBalance(data, me);
  const frozen = frozenBalance(data, me);
  const signed = hasSignedInToday(data, me, now);
  const groups = useMemo(() => browseGroups(data, me), [data, me]);
  const myListings = useMemo(() => myListingRows(data, me), [data, me]);
  const myOrders = useMemo(() => myOrderRows(data, me), [data, me]);

  const run = (produce: () => MarketData, done: string): void => {
    setError('');
    setNotice('');
    try {
      onChange(produce());
      setNotice(done);
      setSheet(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    }
  };

  const openSheet = (next: SheetState, initialPrice?: number): void => {
    setSheet(next);
    setPrice(initialPrice == null ? '' : String(initialPrice));
    setError('');
    setNotice('');
  };

  const confirmSheet = (): void => {
    if (!sheet) return;
    if (sheet.kind === 'buy') {
      run(() => buy(data, sheet.listingId, me, now), `已下单：冻结 ${sheet.price} 分，等卖家交付后确认。`);
      return;
    }
    const value = Number(price);
    if (!Number.isInteger(value) || value < PRICE_MIN || value > PRICE_MAX) {
      setError(`价格必须是 ${PRICE_MIN}~${PRICE_MAX} 的整数`);
      return;
    }
    if (sheet.kind === 'list') {
      run(() => listEgg(data, { egg: sheet.egg, price: value }, me, now), '已上架，等买家下单。');
    } else {
      run(() => reprice(data, sheet.listingId, value, now), `已改价：${value} 分。`);
    }
  };

  const signInNow = (): void => {
    run(() => signInToday(data, me, now), `已签到：+${SIGN_IN_POINTS} 分`);
  };

  /** 展开行里的一条挂单：价格 + 卖家 + 买（已被下单的禁用；余额不足点了给提示）。 */
  const browseRow = (row: MarketRow | undefined) => {
    if (!row) return null;
    const { listing, egg } = row;
    const ordered = Boolean(activeOrderOf(data, listing.id));
    const poor = available < listing.price;
    const title = ordered ? '已被下单' : poor ? '积分不足' : undefined;
    return (
      <div
        key={listing.id}
        data-testid="market-row"
        data-listing-id={listing.id}
        className="flex w-full items-center gap-1.5 rounded px-1 py-1 text-left hover:bg-slate-50"
      >
        <EggArt eggGameId={egg.eggGameId} name={nameOf(egg.eggGameId)} size={26} kind={egg.special ? 'special' : 'ordinary'} />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[11px] leading-4">{nameOf(egg.eggGameId)}</strong>
          <span className="block truncate text-[9.5px] leading-4 text-slate-500">
            {`${egg.body} · ${egg.voice} · ${row.sellerName}`}
          </span>
        </span>
        <span className="shrink-0 text-[11.5px] font-bold tabular-nums text-emerald-700">{listing.price}</span>
        <Button
          size="sm"
          data-testid="market-buy"
          data-listing-id={listing.id}
          disabled={ordered}
          title={title}
          onClick={() => {
            if (poor) {
              setNotice('');
              setError('积分不足');
              return;
            }
            openSheet({ kind: 'buy', listingId: listing.id, price: listing.price, name: nameOf(egg.eggGameId), sellerName: row.sellerName });
          }}
        >
          买
        </Button>
      </div>
    );
  };

  const browsePanel = groups.length === 0 ? (
    <div data-testid="market-empty-browse" className="py-8 text-center">
      <strong className="block text-sm text-slate-700">集市还没有挂单</strong>
      <p className="mt-1 text-xs text-slate-500">有蛋上架后，这里会按物种排开。</p>
    </div>
  ) : (
    <div className="grid grid-cols-4 gap-1.5" data-testid="market-grid" data-tour="market-grid">
      {groups.map(({ group, rowById }) => {
        const isOpen = expanded === group.key;
        return (
          <Fragment key={group.key}>
            <EggGroupCard
              group={group}
              total={group.count}
              name={nameOf}
              expanded={isOpen}
              onToggle={() => setExpanded(isOpen ? null : group.key)}
              footerText={`${group.count} 颗在售`}
            />
            {isOpen ? (
              <div data-testid="market-group-expanded" className="col-span-4 rounded-lg border border-slate-200 bg-white p-1.5">
                {group.natureSections.map((section) => (
                  <div key={section.text || '未标注'}>
                    <p className="px-1 text-[10.5px] font-semibold text-slate-500">
                      {`${section.text || '性格未标注'} · ${section.items.length}`}
                    </p>
                    {[...section.items]
                      .sort(
                        (a, b) =>
                          (rowById.get(a.egg.id)?.listing.price ?? 0) -
                          (rowById.get(b.egg.id)?.listing.price ?? 0),
                      )
                      .map((item) => browseRow(rowById.get(item.egg.id)))}
                  </div>
                ))}
              </div>
            ) : null}
          </Fragment>
        );
      })}
    </div>
  );

  const myListingRow = (listingId: string) => {
    const row = myListings.find((item) => item.listing.id === listingId);
    if (!row) return null;
    const { listing, egg } = row;
    const ordered = Boolean(activeOrderOf(data, listing.id));
    const status = listingStatusText(data, listing);
    return (
      <div
        key={listing.id}
        data-testid="market-my-listing"
        data-listing-id={listing.id}
        data-ordered={ordered ? 'true' : 'false'}
        className="flex w-full items-center gap-1.5 border-t border-dashed border-slate-200 px-1 py-1.5 first:border-t-0"
      >
        <EggArt eggGameId={egg.eggGameId} name={nameOf(egg.eggGameId)} size={28} kind={egg.special ? 'special' : 'ordinary'} />
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[11px] leading-4">{nameOf(egg.eggGameId)}</strong>
          <span className="block truncate text-[9.5px] leading-4 text-slate-500">
            {`${egg.body} · ${egg.voice} · ${status}`}
          </span>
        </span>
        <span className="shrink-0 text-[11.5px] font-bold tabular-nums text-emerald-700">{listing.price}</span>
        {listing.status === 'active' ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              data-testid="market-reprice"
              disabled={ordered}
              title={ordered ? '已有订单，需先撤单' : undefined}
              onClick={() => openSheet({ kind: 'edit', listingId: listing.id }, listing.price)}
            >
              改价
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-testid="market-unlist"
              disabled={ordered}
              title={ordered ? '已有订单，需先撤单' : undefined}
              onClick={() => run(() => unlistMine(data, listing.id, now), '已下架，蛋回到上架池。')}
            >
              下架
            </Button>
          </>
        ) : null}
      </div>
    );
  };

  const shelfRow = (egg: MarketEgg) => (
    <div
      key={egg.eggId}
      data-testid="market-shelf-egg"
      data-egg-id={egg.eggId}
      className="flex w-full items-center gap-1.5 border-t border-dashed border-slate-200 px-1 py-1.5 first:border-t-0"
    >
      <EggArt eggGameId={egg.eggGameId} name={nameOf(egg.eggGameId)} size={28} kind={egg.special ? 'special' : 'ordinary'} />
      <span className="min-w-0 flex-1">
        <strong className="block truncate text-[11px] leading-4">{nameOf(egg.eggGameId)}</strong>
        <span className="block truncate text-[9.5px] leading-4 text-slate-500">
          {`${egg.body} · ${egg.voice} · 未上架`}
        </span>
      </span>
      <span className="shrink-0 text-[11.5px] font-bold tabular-nums text-slate-400">—</span>
      <Button size="sm" data-testid="market-list" onClick={() => openSheet({ kind: 'list', egg }, 30)}>
        上架
      </Button>
    </div>
  );

  const minePanel =
    myListings.length === 0 && data.shelf.length === 0 ? (
      <div data-testid="market-empty-mine" className="py-8 text-center">
        <strong className="block text-sm text-slate-700">你还没有挂单</strong>
        <p className="mt-1 text-xs text-slate-500">上架一颗蛋后会出现在这里。</p>
      </div>
    ) : (
      <>
        <div className="rounded-xl border border-slate-200 p-2">
          {myListings.map((row) => myListingRow(row.listing.id))}
          {data.shelf.map(shelfRow)}
        </div>
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
          已有人下单：改价与下架暂不可用，等买家撤单或单子结束。
        </p>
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
          {myOrders.map(({ order, egg, sellerName }) => (
            <div
              key={order.id}
              data-testid="market-my-order"
              data-order-id={order.id}
              data-status={order.status}
              className="flex w-full items-center gap-1.5 border-t border-dashed border-slate-200 px-1 py-1.5 first:border-t-0"
            >
              {egg ? (
                <EggArt eggGameId={egg.eggGameId} name={nameOf(egg.eggGameId)} size={28} kind={egg.special ? 'special' : 'ordinary'} />
              ) : null}
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-[11px] leading-4">
                  {egg ? nameOf(egg.eggGameId) : '蛋'}
                </strong>
                <span className="block truncate text-[9.5px] leading-4 text-slate-500">
                  {`${sellerName} · ${orderStatusText(order)}`}
                </span>
              </span>
              <span className="shrink-0 text-[11.5px] font-bold tabular-nums text-emerald-700">{order.price}</span>
              {order.status === 'placed' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="market-cancel-order"
                  onClick={() =>
                    run(
                      () => cancelMine(data, order.id, now),
                      `已撤单：${order.price} 分退回，挂单恢复可售。`,
                    )
                  }
                >
                  撤单
                </Button>
              ) : null}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">卖家「已交付」之前都能撤单，冻结的积分全额退回。</p>
      </>
    );

  const sheetTitle =
    sheet?.kind === 'list' ? '上架到集市' : sheet?.kind === 'edit' ? '修改价格' : '确认购买';
  const sheetOkText = sheet?.kind === 'list' ? '上架' : sheet?.kind === 'edit' ? '保存' : '确认购买';

  return (
    <section className={CARD} data-testid="market-page">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold leading-6 text-slate-900">集市</h2>
          <p className="text-[11px] leading-4 text-slate-500">全服 · 不分组 · 只做上架与购买</p>
        </div>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span
          data-testid="market-balance"
          data-tour="market-balance"
          className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] tabular-nums text-emerald-700"
        >
          {`可用 ${available} · 冻结 ${frozen}`}
        </span>
        <Button
          size="sm"
          variant={signed ? 'secondary' : 'primary'}
          data-testid="market-signin"
          disabled={signed}
          onClick={signInNow}
        >
          {signed ? '今日已签' : `签到 +${SIGN_IN_POINTS}`}
        </Button>
      </div>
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
      <div className="mt-2">
        {tab === 'browse' ? browsePanel : tab === 'mine' ? minePanel : ordersPanel}
      </div>

      {sheet ? (
        <ModalSurface open title={sheetTitle} placement="sheet" onClose={() => setSheet(null)} footer={
          <div className="flex w-full gap-2">
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => setSheet(null)}>
              取消
            </Button>
            <Button size="sm" className="flex-1" data-testid="market-sheet-ok" onClick={confirmSheet}>
              {sheetOkText}
            </Button>
          </div>
        }>
          <div className="flex flex-col gap-2 p-3">
            {sheet.kind === 'list' ? (
              <p className="text-[11px] text-slate-500">{`${nameOf(sheet.egg.eggGameId)} · ${sheet.egg.body} · ${sheet.egg.voice}`}</p>
            ) : null}
            {sheet.kind === 'edit' ? (
              <p className="text-[11px] text-slate-500">改了立刻生效；已有人下单后不能改。</p>
            ) : null}
            {sheet.kind === 'buy' ? (
              <p className="text-[11px] text-slate-500">{`${sheet.name} · ${sheet.sellerName}`}</p>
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
                onChange={(event) => setPrice(event.target.value)}
                className="min-h-[34px] flex-1 rounded-lg border border-slate-200 px-2 text-sm tabular-nums text-slate-700 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              />
              <span className="shrink-0 text-[10px] text-slate-400">积分</span>
            </label>
            {sheet.kind === 'list' ? (
              <p className="text-[10px] text-slate-500">1~999；上架后可改价或下架。</p>
            ) : null}
            {sheet.kind === 'buy' ? (
              <p className="text-[10px] text-slate-500">{`下单后冻结 ${sheet.price} 分；卖家 48 小时内未交付会自动退回。`}</p>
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
