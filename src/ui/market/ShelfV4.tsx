import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PRICE_MAX, PRICE_MIN } from '../../domain/market';
import { bodyMedalIconByLabel, voiceMedalIconByLabel, GREEN_NEST_ICON } from '../../domain/petIcons';
import type { WorkflowEgg } from '../../shared/eggWorkflow';
import { EggArt } from '../plan/EggStockPanel';
import { formatEggObtainedAtFull } from '../plan/eggTime';
import { formatHeight, formatWeight } from '../plan/eggStoreView';
import { clearPrice, setPrice } from './marketActions';
import {
  activeOrderForEgg,
  isSold,
  myListingRows,
  nameOf,
  priceOf,
  type MarketData,
  type MarketRow,
} from './marketModel';
import { eggTradability, isEggOnShelf } from './tradable';
import type { MarketActions } from './MarketPage';

export interface ShelfV4Props {
  data: MarketData;
  eggs: readonly WorkflowEgg[];
  me: string;
  now: number;
  busy: boolean;
  actions?: MarketActions;
  onChange: (next: MarketData) => void;
  onToggleListed: (eggId: string, listed: boolean) => Promise<void>;
  onGoOrders?: () => void;
  onGoStock?: () => void;
}

type ShelfView = 'onsale' | 'warehouse';
type WarehouseFilter = 'all' | 'green' | 'self';
type SheetMode = 'edit' | 'list' | 'batch';
interface SheetState {
  mode: SheetMode;
  ids: string[];
  value: string;
}

const LAST_PRICE_KEY = 'roco.shelfV4.lastPrice';

function readLastPrices(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(LAST_PRICE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) out[id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeLastPrices(next: Record<string, number>): void {
  try {
    window.localStorage.setItem(LAST_PRICE_KEY, JSON.stringify(next));
  } catch {
    // 存不下只影响下次打开能不能看到上次定价，不影响本次操作。
  }
}

const compactHeight = (egg: WorkflowEgg): string =>
  typeof egg.heightCm === 'number' && Number.isFinite(egg.heightCm) && egg.heightCm > 0
    ? `${(egg.heightCm / 100).toFixed(3)}m`
    : '—';
const compactWeight = (egg: WorkflowEgg): string =>
  typeof egg.weightGrams === 'number' && Number.isFinite(egg.weightGrams) && egg.weightGrams > 0
    ? `${(egg.weightGrams / 1000).toFixed(3)}kg`
    : '—';
const measureText = (egg: WorkflowEgg): string => `高 ${compactHeight(egg)} · 重 ${compactWeight(egg)}`;
const detailHeight = (egg: WorkflowEgg): string => {
  const text = formatHeight(egg.heightCm);
  return text === '未采集' ? '—' : text;
};
const detailWeight = (egg: WorkflowEgg): string => {
  const text = formatWeight(egg.weightGrams);
  return text === '未采集' ? '—' : text;
};
const obtainedText = (egg: WorkflowEgg): string => {
  const fromEgg = egg.obtainedAt ? formatEggObtainedAtFull(egg.obtainedAt) : '';
  if (fromEgg) return fromEgg;
  if (egg.lastConfirmedAt) {
    const fromConfirm = formatEggObtainedAtFull(new Date(egg.lastConfirmedAt).toISOString());
    if (fromConfirm) return fromConfirm;
  }
  return '—';
};
const isSelfBred = (egg: WorkflowEgg): boolean => egg.provenance === 'self-bred';
const isSystemLabel = (egg: WorkflowEgg): boolean => egg.labelSource === 'system';

function EggWrap({
  egg,
  variant = '',
  size = 36,
}: {
  egg: WorkflowEgg;
  variant?: '' | 'w' | 'dt';
  size?: number;
}) {
  return (
    <span className={`sv4-egg-wrap${variant ? ` ${variant}` : ''}`}>
      <EggArt
        eggGameId={egg.eggGameId}
        name={nameOf(egg.eggGameId)}
        size={size}
        kind={egg.kind}
        itemConfId={egg.itemConfId}
      />
      {egg.greenNest === true ? (
        <img className="sv4-nest-mark" src={GREEN_NEST_ICON} alt="" />
      ) : null}
    </span>
  );
}

function Medal({ icon, label }: { icon: string | null; label: string }) {
  return icon ? <img className="sv4-medal-ico" src={icon} alt="" title={label} /> : null;
}

function TrustTag({ egg, testId }: { egg: WorkflowEgg; testId: string }) {
  if (!isSystemLabel(egg)) return null;
  return (
    <span className="sv4-tag trust" data-testid={testId}>
      放心买
    </span>
  );
}

function Badges({ egg, ids }: { egg: WorkflowEgg; ids: { badges: string; trust: string } }) {
  const topTags = egg.greenNest === true || isSelfBred(egg);
  return (
    <>
      {egg.greenNest === true ? <span className="sv4-tag green">绿窝</span> : null}
      {isSelfBred(egg) ? <span className="sv4-tag self">自产</span> : null}
      {!topTags ? <TrustTag egg={egg} testId={ids.trust} /> : null}
    </>
  );
}

function ParentCard({
  role,
  parent,
}: {
  role: '母' | '公';
  parent: { id?: string; name: string; nature?: string; body?: string; voice?: string; heightPercent?: number | null; weightPercent?: number | null };
}) {
  const body = parent.body ?? 'unknown';
  const voice = parent.voice ?? 'unknown';
  return (
    <div className="sv4-dt-parent">
      <div className="sv4-dt-parent-head">
        <span className={`sv4-dt-role ${role === '母' ? 'mu' : 'gong'}`}>{role}</span>
        <strong>{parent.name || '—'}</strong>
        <span className="sv4-dt-nature">{parent.nature || '—'}</span>
      </div>
      <div className="sv4-dt-parent-traits">
        <span>
          <Medal icon={bodyMedalIconByLabel(body)} label={body} />
          {body}
        </span>
        <span>
          <Medal icon={voiceMedalIconByLabel(voice)} label={voice} />
          {voice}
        </span>
      </div>
      <div className="sv4-dt-parent-measure">
        高 {parent.heightPercent != null ? `${parent.heightPercent}%` : '—'} · 重{' '}
        {parent.weightPercent != null ? `${parent.weightPercent}%` : '—'}
      </div>
    </div>
  );
}

/**
 * 换蛋 → 货架 v4（2026-12-20）。
 *
 * 在售货架 / 备货仓库两个子页签 + 高密度卖家卡 / 单列行 + 全选上架（按当前搜索/筛选结果）
 * + 居中蛋详情弹窗（只读，仅改价/下架）。数据来自真实蛋仓与集市既有 actions；本组件不新增后端字段。
 */
export function ShelfV4({
  data,
  eggs,
  me,
  now,
  busy,
  actions,
  onChange,
  onToggleListed,
  onGoOrders,
  onGoStock,
}: ShelfV4Props) {
  const [view, setView] = useState<ShelfView>('onsale');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<WarehouseFilter>('all');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [sheetError, setSheetError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [lastPrices, setLastPrices] = useState<Record<string, number>>(() => readLastPrices());
  const detailRef = useRef<HTMLElement | null>(null);
  const actionBusy = busy || pending;

  const rememberPrices = useCallback((updates: Array<{ id: string; price: number }>) => {
    if (!updates.length) return;
    setLastPrices((prev) => {
      const next = { ...prev };
      for (const item of updates) next[item.id] = item.price;
      writeLastPrices(next);
      return next;
    });
  }, []);

  const activeRows = useMemo<MarketRow[]>(() => {
    const orderOfEgg = new Map(eggs.map((egg, index) => [egg.id, index] as const));
    return myListingRows(data, eggs, me)
      .filter((row) => !row.ordered && isEggOnShelf(row.egg, row.price) && row.price != null)
      .sort((a, b) => (orderOfEgg.get(a.egg.id) ?? 0) - (orderOfEgg.get(b.egg.id) ?? 0));
  }, [data, eggs, me]);
  const orderedCount = useMemo(
    () => myListingRows(data, eggs, me).filter((row) => row.ordered).length,
    [data, eggs, me],
  );
  const warehouseList = useMemo<WorkflowEgg[]>(
    () =>
      eggs.filter(
        (egg) =>
          egg.accountId === me &&
          !activeOrderForEgg(data, egg.id) &&
          !isSold(data, egg.id) &&
          !isEggOnShelf(egg, priceOf(data, egg.id)?.price) &&
          eggTradability(egg) === 'listable',
      ),
    [data, eggs, me],
  );
  const activeById = useMemo(
    () => new Map(activeRows.map((row) => [row.egg.id, row] as const)),
    [activeRows],
  );
  const eggById = useMemo(() => new Map(eggs.map((egg) => [egg.id, egg] as const)), [eggs]);

  const keyword = query.trim().toLowerCase();
  const filteredWarehouse = useMemo(
    () =>
      warehouseList.filter((egg) => {
        if (filter === 'green' && egg.greenNest !== true) return false;
        if (filter === 'self' && !isSelfBred(egg)) return false;
        if (!keyword) return true;
        return [nameOf(egg.eggGameId), egg.nature, egg.body, egg.voice].some((text) =>
          String(text).toLowerCase().includes(keyword),
        );
      }),
    [warehouseList, filter, keyword],
  );
  const visibleSet = useMemo(() => new Set(filteredWarehouse.map((egg) => egg.id)), [filteredWarehouse]);

  // 搜索/筛选变化时清掉已被隐藏的选择：不跨筛选误带隐藏项。
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => visibleSet.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [visibleSet]);

  const lastPriceOf = (eggId: string): number | undefined => {
    const stored = data.prices[eggId]?.price;
    if (typeof stored === 'number') return stored;
    return lastPrices[eggId];
  };

  useEffect(() => {
    if (!detailId) return undefined;
    if (!activeById.has(detailId)) {
      setDetailId(null);
      return undefined;
    }
    const frame = requestAnimationFrame(() => detailRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [detailId, activeById]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (sheet) {
        event.preventDefault();
        setSheet(null);
        setSheetError('');
      } else if (detailId) {
        event.preventDefault();
        setDetailId(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [sheet, detailId]);

  const openSheet = (mode: SheetMode, ids: string[], value = ''): void => {
    setSheet({ mode, ids, value });
    setSheetError('');
    setError('');
    setNotice('');
  };
  const closeSheet = (): void => {
    setSheet(null);
    setSheetError('');
  };
  const openDetail = (id: string): void => {
    if (!activeById.has(id)) return;
    setDetailId(id);
    setSheet(null);
    setSheetError('');
    setError('');
    setNotice('');
  };
  const closeDetail = (): void => setDetailId(null);

  const repriceEgg = async (egg: WorkflowEgg, price: number): Promise<void> => {
    if (actions) {
      await actions.reprice(egg, price);
    } else {
      onChange(setPrice(data, egg.id, price, now));
    }
    rememberPrices([{ id: egg.id, price }]);
  };
  const listEggs = async (entries: Array<{ egg: WorkflowEgg; price: number }>): Promise<void> => {
    if (actions) {
      for (const entry of entries) await actions.list(entry.egg, entry.price);
    } else {
      let next = data;
      for (const entry of entries) next = setPrice(next, entry.egg.id, entry.price, now);
      for (const entry of entries) await onToggleListed(entry.egg.id, true);
      onChange(next);
    }
    rememberPrices(entries.map((entry) => ({ id: entry.egg.id, price: entry.price })));
  };
  const unlistEgg = async (egg: WorkflowEgg, price: number | undefined): Promise<void> => {
    if (actions) {
      await actions.unlist(egg);
    } else {
      await onToggleListed(egg.id, false);
      onChange(clearPrice(data, egg.id));
    }
    if (price != null) rememberPrices([{ id: egg.id, price }]);
  };

  const errorText = (failure: unknown): string =>
    failure instanceof Error ? failure.message : '操作失败，请稍后再试';

  const confirmSheet = (): void => {
    if (!sheet || actionBusy) return;
    const value = Number(sheet.value.trim());
    if (sheet.value.trim() === '' || !Number.isInteger(value) || value < PRICE_MIN || value > PRICE_MAX) {
      setSheetError(`价格必须是 ${PRICE_MIN}~${PRICE_MAX} 的整数`);
      return;
    }
    setSheetError('');
    setError('');
    setNotice('');
    const ids = sheet.ids;
    const mode = sheet.mode;
    setPending(true);
    void (async () => {
      try {
        if (mode === 'edit') {
          const egg = eggById.get(ids[0]);
          if (!egg) throw new Error('这颗蛋已不在货架');
          await repriceEgg(egg, value);
          setSheet(null);
          setNotice(`已改价为 ${value} 分`);
          return;
        }
        const entries = ids
          .map((id) => eggById.get(id))
          .filter((egg): egg is WorkflowEgg => Boolean(egg))
          .map((egg) => ({ egg, price: value }));
        if (!entries.length) throw new Error('没有可上架的蛋');
        await listEggs(entries);
        setSheet(null);
        setSelected(new Set());
        setQuery('');
        setFilter('all');
        setView('onsale');
        setNotice(
          entries.length === 1
            ? `已上架：1 颗，售价 ${value} 分`
            : `已上架 ${entries.length} 颗，售价 ${value} 分`,
        );
      } catch (failure) {
        setSheetError(errorText(failure));
      } finally {
        setPending(false);
      }
    })();
  };

  const handleDelist = (egg: WorkflowEgg, price: number | undefined): void => {
    if (actionBusy) return;
    setError('');
    setNotice('');
    setPending(true);
    void (async () => {
      try {
        await unlistEgg(egg, price);
        setDetailId(null);
        setSheet(null);
        setView('warehouse');
        setQuery('');
        setFilter('all');
        setSelected(new Set());
        setNotice('已下架，可在备货仓库重新上架');
      } catch (failure) {
        setError(errorText(failure));
      } finally {
        setPending(false);
      }
    })();
  };

  const handleAllList = (): void => {
    const ids = filteredWarehouse.map((egg) => egg.id);
    if (!ids.length) return;
    setSelected(new Set(ids));
    openSheet('batch', ids, '');
  };

  const openBatchFromSelected = (): void => {
    const ids = filteredWarehouse.filter((egg) => selected.has(egg.id)).map((egg) => egg.id);
    if (!ids.length) return;
    openSheet('batch', ids, '');
  };

  const toggleSelected = (id: string): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const sheetTitle =
    sheet?.mode === 'edit'
      ? `改价 · ${nameOf(eggById.get(sheet.ids[0])?.eggGameId ?? 0)}`
      : sheet?.mode === 'batch'
        ? `批量上架 ${sheet.ids.length} 颗`
        : '上架到货架';
  const sheetSub =
    sheet?.mode === 'edit'
      ? `正在售卖 ${activeById.get(sheet.ids[0])?.price ?? ''} 分`
      : sheet?.mode === 'batch'
        ? '填统一售价后上架'
        : '填好售价后买家可见';
  const sheetConfirmText =
    sheet?.mode === 'edit' ? '保存价格' : sheet?.mode === 'batch' ? `上架 ${sheet.ids.length} 颗` : '确认上架';

  const detailRow = detailId ? activeById.get(detailId) : undefined;
  const detailEgg = detailRow?.egg;
  const detailPrice = detailRow?.price;

  const orderedNotice = orderedCount > 0 ? (
    <div className="sv4-order-notice" data-testid="shelf-ordered-notice">
      <span className="sv4-dot" aria-hidden="true">!</span>
      <span className="sv4-notice-txt">{orderedCount} 颗已被下单，不在在售货架；去订单页处理</span>
      <button type="button" data-testid="shelf-ordered-go" onClick={() => onGoOrders?.()}>
        去订单 →
      </button>
    </div>
  ) : null;

  const listingCard = (row: MarketRow) => {
    const egg = row.egg;
    const hasTopTags = egg.greenNest === true || isSelfBred(egg);
    const ids = { badges: `onsale-badges-${egg.id}`, trust: `onsale-trust-${egg.id}` };
    return (
      <article
        key={egg.id}
        className="sv4-listing-card"
        data-testid={`onsale-card-${egg.id}`}
        data-egg-id={egg.id}
        data-label-source={egg.labelSource ?? 'unknown'}
        data-price={row.price ?? ''}
        role="listitem"
        tabIndex={0}
        aria-label={`查看蛋详情：${nameOf(egg.eggGameId)}`}
        onClick={() => openDetail(egg.id)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openDetail(egg.id);
          }
        }}
      >
        <div className="sv4-lc-top">
          <EggWrap egg={egg} />
          <div className="sv4-lc-main">
            <div className="sv4-lc-title">
              <h3 data-testid={`onsale-name-${egg.id}`}>{nameOf(egg.eggGameId)}</h3>
              <span className="sv4-lc-badges" data-testid={ids.badges}>
                <Badges egg={egg} ids={ids} />
              </span>
            </div>
            <div className="sv4-lc-pricerow">
              <span className="sv4-price" data-testid={`onsale-price-${egg.id}`}>
                <strong>{row.price}</strong>
                {' '}
                <span className="sv4-unit">分</span>
              </span>
              {hasTopTags ? <TrustTag egg={egg} testId={ids.trust} /> : null}
            </div>
          </div>
        </div>
        <div className="sv4-traits" data-testid={`onsale-traits-${egg.id}`}>
          <span className="sv4-chip nature">{egg.nature}</span>
          <span className="sv4-chip medal">
            <Medal icon={bodyMedalIconByLabel(egg.body)} label={egg.body} />
            {egg.body}
          </span>
          <span className="sv4-chip medal">
            <Medal icon={voiceMedalIconByLabel(egg.voice)} label={egg.voice} />
            {egg.voice}
          </span>
        </div>
        <div className="sv4-measure" data-testid={`onsale-measure-${egg.id}`}>
          {measureText(egg)}
        </div>
        <div className="sv4-lc-actions">
          <button
            type="button"
            className="sv4-btn primary-soft"
            data-testid={`onsale-edit-${egg.id}`}
            disabled={actionBusy}
            onClick={(event) => {
              event.stopPropagation();
              openSheet('edit', [egg.id], row.price == null ? '' : String(row.price));
            }}
          >
            改价
          </button>
          <button
            type="button"
            className="sv4-btn subtle"
            data-testid={`onsale-delist-${egg.id}`}
            disabled={actionBusy}
            onClick={(event) => {
              event.stopPropagation();
              handleDelist(egg, row.price);
            }}
          >
            下架
          </button>
        </div>
      </article>
    );
  };

  const onsalePanel = (
    <>
      {orderedNotice}
      {activeRows.length === 0 ? (
        <div className="sv4-empty-card" data-testid="shelf-empty">
          <span className="sv4-empty-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 9h16M6 9l1-5h10l1 5M5 9v10h14V9M9 13h6" /></svg>
          </span>
          <strong>在售货架是空的</strong>
          <p>备货仓库有 {warehouseList.length} 颗可卖，填好价格即可上架。</p>
          <button
            type="button"
            className="sv4-btn primary"
            data-testid="shelf-empty-go-warehouse"
            onClick={() => setView('warehouse')}
          >
            去备货仓库上架
          </button>
        </div>
      ) : (
        <div
          className="sv4-listing-list"
          data-testid="onsale-list"
          role="list"
          aria-label={`在售货架，共 ${activeRows.length} 颗`}
        >
          {activeRows.map(listingCard)}
        </div>
      )}
    </>
  );

  const filtering = keyword !== '' || filter !== 'all';
  const warehouseRow = (egg: WorkflowEgg) => {
    const checked = selected.has(egg.id);
    const lastPrice = lastPriceOf(egg.id);
    return (
      <div
        key={egg.id}
        className={`sv4-stock-row${checked ? ' selected' : ''}`}
        data-testid={`warehouse-row-${egg.id}`}
        data-egg-id={egg.id}
        data-label-source={egg.labelSource ?? 'unknown'}
        role="listitem"
        onClick={() => toggleSelected(egg.id)}
      >
        <button
          type="button"
          className="sv4-check-btn"
          role="checkbox"
          aria-checked={checked}
          aria-label={`选择 ${nameOf(egg.eggGameId)}`}
          data-testid={`warehouse-check-${egg.id}`}
          onClick={(event) => {
            event.stopPropagation();
            toggleSelected(egg.id);
          }}
        >
          <span className="sv4-box" aria-hidden="true">
            <svg viewBox="0 0 16 16"><path d="m3.2 8.2 3 3 6.6-6.8" /></svg>
          </span>
        </button>
        <EggWrap egg={egg} variant="w" size={30} />
        <div className="sv4-stock-info">
          <div className="sv4-stock-title">
            <strong data-testid={`warehouse-name-${egg.id}`}>{nameOf(egg.eggGameId)}</strong>
            {egg.greenNest === true ? <span className="sv4-tag green">绿窝</span> : null}
            {isSelfBred(egg) ? <span className="sv4-tag self">自产</span> : null}
            <TrustTag egg={egg} testId={`warehouse-trust-${egg.id}`} />
          </div>
          <div className="sv4-stock-traits" data-testid={`warehouse-traits-${egg.id}`}>
            {egg.nature}
            <i>·</i>
            {egg.body}
            <i>·</i>
            {egg.voice}
          </div>
          <div className="sv4-stock-measure" data-testid={`warehouse-measure-${egg.id}`}>
            {measureText(egg)}
          </div>
        </div>
        <div className="sv4-stock-side">
          {lastPrice != null ? (
            <span className="sv4-last-price" data-testid={`warehouse-lastprice-${egg.id}`}>
              上次定价 {lastPrice} 分
            </span>
          ) : null}
          <button
            type="button"
            className="sv4-btn primary-soft sv4-list-btn"
            data-testid={`warehouse-list-${egg.id}`}
            disabled={actionBusy}
            onClick={(event) => {
              event.stopPropagation();
              openSheet('list', [egg.id], lastPrice != null ? String(lastPrice) : '');
            }}
          >
            上架
          </button>
        </div>
      </div>
    );
  };

  const warehousePanel = (
    <>
      <div className="sv4-wh-tools" data-testid="warehouse-tools">
        <button
          type="button"
          className="sv4-btn primary sv4-wh-all-btn"
          data-testid="warehouse-all-list"
          disabled={filteredWarehouse.length === 0 || actionBusy}
          onClick={handleAllList}
        >
          全选上架
        </button>
        <div className="sv4-search-box" data-testid="warehouse-search-box">
          <input
            id="shelf-v4-warehouse-search"
            type="search"
            data-testid="warehouse-search"
            aria-label="搜索备货蛋"
            placeholder="搜索蛋名 / 性格 / 体型"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span className="sv4-search-ico" aria-hidden="true">
            <svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
          </span>
        </div>
        <div className="sv4-filter-row" data-testid="warehouse-filters" role="group" aria-label="筛选备货">
          {([['all', '全部'], ['green', '绿窝'], ['self', '自产']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="sv4-chip-btn"
              aria-pressed={filter === value}
              data-testid={`warehouse-filter-${value}`}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {warehouseList.length > 0 && filtering ? (
        <div className="sv4-hit-line" data-testid="warehouse-hit-count" role="status">
          命中 <b>{filteredWarehouse.length}</b> / {warehouseList.length} 颗
        </div>
      ) : null}
      {warehouseList.length === 0 ? (
        <div className="sv4-empty-card" data-testid="warehouse-empty">
          <span className="sv4-empty-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 8.5 12 4l8 4.5V19H4V8.5ZM4 8.5 12 13l8-4.5M12 13v6" /></svg>
          </span>
          <strong>备货仓库是空的</strong>
          <p>新标注好、可卖的蛋会出现在这里；待标注的蛋先在蛋仓处理。</p>
          <button
            type="button"
            className="sv4-btn primary-soft"
            data-testid="warehouse-empty-go-stock"
            onClick={() => onGoStock?.()}
          >
            去蛋仓看看
          </button>
        </div>
      ) : filteredWarehouse.length === 0 ? (
        <div className="sv4-empty-card" data-testid="warehouse-no-match">
          <span className="sv4-empty-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
          </span>
          <strong>没有符合条件的备货</strong>
          <p>换个关键词或清空筛选再试。</p>
          <button
            type="button"
            className="sv4-btn primary-soft"
            data-testid="warehouse-clear-filters"
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
          >
            清空筛选
          </button>
        </div>
      ) : (
        <div
          className="sv4-stock-list"
          data-testid="warehouse-list"
          role="list"
          aria-label={`备货仓库，共 ${filteredWarehouse.length} 颗`}
        >
          {filteredWarehouse.map(warehouseRow)}
        </div>
      )}
      <div className="sv4-stock-footnote" data-testid="warehouse-unsellable-note">
        <span>待标注、父母不全或缺奖牌的蛋不在这里，统一在蛋仓处理。</span>
        <button
          type="button"
          className="sv4-btn link"
          data-testid="warehouse-go-stock"
          onClick={() => onGoStock?.()}
        >
          去蛋仓 →
        </button>
      </div>
    </>
  );

  const batchBar =
    view === 'warehouse' && selected.size > 0 && !sheet && !detailId ? (
      <div className="sv4-batch-bar" data-testid="warehouse-batch-bar">
        <span className="sv4-batch-count" data-testid="warehouse-batch-count">
          已选 <b>{selected.size}</b> 颗
        </span>
        <button
          type="button"
          className="sv4-btn primary"
          data-testid="warehouse-batch-button"
          disabled={actionBusy}
          onClick={openBatchFromSelected}
        >
          批量上架
        </button>
      </div>
    ) : null;

  const sheetBatchNames = sheet?.mode === 'batch'
    ? [...new Set(sheet.ids.map((id) => nameOf(eggById.get(id)?.eggGameId ?? 0)).filter(Boolean))]
    : [];

  return (
    <div className="sv4-root">
      <div className="sv4-sub-tabs" role="tablist" aria-label="货架子页" data-testid="shelf-sub-tabs">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'onsale'}
          data-testid="shelf-tab-onsale"
          onClick={() => {
            setView('onsale');
            setSheet(null);
            setSheetError('');
            setError('');
          }}
        >
          在售货架
          <span className="sv4-cnt" data-testid="shelf-tab-onsale-count">{activeRows.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'warehouse'}
          data-testid="shelf-tab-warehouse"
          onClick={() => {
            setView('warehouse');
            setSheet(null);
            setSheetError('');
            setError('');
          }}
        >
          备货仓库
          <span className="sv4-cnt" data-testid="shelf-tab-warehouse-count">{warehouseList.length}</span>
        </button>
      </div>

      {error && !sheet ? (
        <p role="alert" className="sv4-inline-error">{error}</p>
      ) : null}

      {view === 'onsale' ? onsalePanel : warehousePanel}
      {batchBar}

      {detailEgg && detailPrice != null ? (
        <div className="sv4-detail-mask" data-testid="egg-detail-mask">
          <button
            type="button"
            className="sv4-detail-backdrop"
            data-testid="detail-backdrop"
            aria-label="关闭弹层"
            onClick={closeDetail}
          />
          <section
            className="sv4-detail-dialog"
            id="shelf-v4-detail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shelf-v4-detail-title"
            data-testid="egg-detail"
            data-egg-id={detailEgg.id}
            data-label-source={detailEgg.labelSource ?? 'unknown'}
            tabIndex={-1}
            ref={detailRef}
          >
            <header className="sv4-dt-bar">
              <h2 id="shelf-v4-detail-title" data-testid="detail-title">蛋详情</h2>
              <span className="sv4-dt-ro" data-testid="detail-readonly">已标注，信息只读</span>
              <button
                type="button"
                className="sv4-dt-close"
                data-testid="detail-close"
                aria-label="关闭"
                onClick={closeDetail}
              >
                ×
              </button>
            </header>
            <div className="sv4-dt-scroll" data-testid="detail-scroll">
              <section className="sv4-dt-hero" data-testid="detail-hero">
                <div className="sv4-dt-mini" data-testid="detail-mini-card">
                  <EggWrap egg={detailEgg} variant="dt" size={52} />
                  <strong data-testid="detail-name">{nameOf(detailEgg.eggGameId)}</strong>
                  <span className="sv4-dt-mini-sub">{detailEgg.nature} · {detailEgg.body}</span>
                </div>
                <div className="sv4-dt-facts" data-testid="detail-facts">
                  <div className="sv4-dt-fact-grid">
                    <div className="sv4-dt-fact">
                      <span>身高</span>
                      <b>{detailHeight(detailEgg)}</b>
                    </div>
                    <div className="sv4-dt-fact">
                      <span>体重</span>
                      <b>{detailWeight(detailEgg)}</b>
                    </div>
                    <div className="sv4-dt-fact">
                      <span>声音</span>
                      <b>
                        <Medal icon={voiceMedalIconByLabel(detailEgg.voice)} label={detailEgg.voice} />
                        {detailEgg.voice}
                      </b>
                    </div>
                  </div>
                  <div className="sv4-dt-meta">
                    <div className="sv4-dt-row">
                      <span className="k">获取时间</span>
                      <span className="v" data-testid="detail-obtained">{obtainedText(detailEgg)}</span>
                    </div>
                    <div className="sv4-dt-row">
                      <span className="k">标注来源</span>
                      <span className="v" data-testid="detail-label-source">
                        {isSystemLabel(detailEgg) ? '系统标注' : '手动标注'}
                      </span>
                      <TrustTag egg={detailEgg} testId="detail-trust" />
                    </div>
                    <div className="sv4-dt-row">
                      <span className="k">售价</span>
                      <span className="v" data-testid="detail-price">{detailPrice} 分</span>
                    </div>
                    {isSystemLabel(detailEgg) ? (
                      <p className="sv4-dt-trust-note" data-testid="detail-trust-note">
                        放心买：系统全程追踪记录，性格资质不会出错。
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>
              <section className="sv4-dt-section" data-testid="detail-parents">
                <h3>亲本信息</h3>
                <div className="sv4-dt-parent-grid">
                  {[detailEgg.parents?.mother, ...(detailEgg.parents?.fathers ?? [])]
                    .filter((parent): parent is NonNullable<typeof parent> => Boolean(parent))
                    .slice(0, 2)
                    .map((parent, index) => (
                      <ParentCard key={`${index}-${parent.id || parent.name}`} role={index === 0 ? '母' : '公'} parent={parent} />
                    ))}
                </div>
              </section>
            </div>
            <footer className="sv4-dt-actions" data-testid="detail-actions">
              <button
                type="button"
                className="sv4-btn primary"
                data-testid="detail-edit"
                disabled={actionBusy}
                onClick={() => openSheet('edit', [detailEgg.id], String(detailPrice))}
              >
                改价
              </button>
              <button
                type="button"
                className="sv4-btn subtle"
                data-testid="detail-delist"
                disabled={actionBusy}
                onClick={() => handleDelist(detailEgg, detailPrice)}
              >
                下架
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {sheet ? (
        <div className="sv4-sheet-mask" data-testid="price-sheet-mask" onClick={closeSheet}>
          <section
            className="sv4-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shelf-v4-price-title"
            data-testid="price-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sv4-sheet-grab" aria-hidden="true" />
            <div className="sv4-sheet-head">
              <div>
                <h2 id="shelf-v4-price-title" data-testid="price-sheet-title">{sheetTitle}</h2>
                <div className="sv4-sub" data-testid="price-sheet-sub">{sheetSub}</div>
              </div>
              <button
                type="button"
                className="sv4-sheet-close"
                data-testid="price-sheet-close"
                aria-label="关闭"
                onClick={closeSheet}
              >
                ×
              </button>
            </div>

            {sheet.mode === 'batch' ? (
              <div className="sv4-sheet-item" data-testid="price-sheet-summary">
                <span className="sv4-sheet-mini" aria-hidden="true" />
                <div className="sv4-info">
                  <strong>{sheet.ids.length} 颗待上架</strong>
                  <span>
                    {sheetBatchNames.join('、')}
                    {sheetBatchNames.length < sheet.ids.length ? ' 等' : ''}
                  </span>
                  <em>统一售价，确认后一起进入在售货架</em>
                </div>
              </div>
            ) : sheet.mode === 'list' || sheet.mode === 'edit' ? (
              (() => {
                const egg = eggById.get(sheet.ids[0]);
                if (!egg) return null;
                const last = lastPriceOf(egg.id);
                return (
                  <div className="sv4-sheet-item" data-testid="price-sheet-summary">
                    <EggWrap egg={egg} variant="w" size={30} />
                    <div className="sv4-info">
                      <strong>{nameOf(egg.eggGameId)}</strong>
                      <span>{egg.nature} · {egg.body} · {egg.voice}</span>
                      {sheet.mode === 'list' && last != null ? (
                        <em data-testid="price-last-hint">上次定价 {last} 分，已预填</em>
                      ) : (
                        <em>{measureText(egg)}</em>
                      )}
                    </div>
                  </div>
                );
              })()
            ) : null}

            <label className="sv4-field-label" htmlFor="shelf-v4-price-input">
              <span>{sheet.mode === 'batch' ? '统一售价（分）' : '售价（分）'}</span>
              <small>整数，大于 0</small>
            </label>
            <div className="sv4-price-field">
              <input
                id="shelf-v4-price-input"
                data-testid="price-input"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={sheet.value}
                placeholder="输入售价"
                aria-describedby={sheetError ? 'shelf-v4-price-error' : undefined}
                onChange={(event) => {
                  setSheet({ ...sheet, value: event.target.value });
                  if (sheetError) setSheetError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    confirmSheet();
                  }
                }}
              />
              <span>分</span>
            </div>
            <div className="sv4-price-quick" data-testid="price-quick">
              {['30', '45', '60', '65'].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  data-testid={`price-quick-${quick}`}
                  onClick={() => {
                    setSheet({ ...sheet, value: quick });
                    setSheetError('');
                  }}
                >
                  {quick}
                </button>
              ))}
            </div>
            {sheetError ? (
              <p className="sv4-price-error" id="shelf-v4-price-error" data-testid="price-error" role="alert">
                {sheetError}
              </p>
            ) : null}
            <div className="sv4-sheet-actions">
              <button type="button" className="sv4-btn" data-testid="price-cancel" onClick={closeSheet}>
                取消
              </button>
              <button
                type="button"
                className="sv4-btn primary"
                data-testid="price-confirm"
                disabled={actionBusy}
                onClick={confirmSheet}
              >
                {sheetConfirmText}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {notice ? (
        <div role="status" className="sv4-toast">{notice}</div>
      ) : null}
    </div>
  );
}
