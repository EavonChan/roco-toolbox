import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../kit/tokens.css';
import '../../theme/themes.css';
import '../../../index.css';
import type { MarketOrderView } from '../../../api/market';
import { hasSignedInToday } from '../../../domain/market';
import { mergeServerEggs, serverMarketData } from '../marketServerModel';
import { stateOf } from '../marketModel';
import { MarketBuyerP1, type MarketBuyerInitialState, type MarketSheetMode } from '../MarketBuyerP1';
import { marketP1Fixture, P1_ME, P1_NOW, type MarketP1Fixture } from '../marketP1Fixture';

/**
 * 本地 proto-diff 预览夹具（只给 `node tools/proto-diff.mjs` 的锚点与并排图用）。
 *
 * 不是应用路由：生产构建不引用它。页面渲染真实 `MarketBuyerP1`（真实 App 的
 * 换蛋 → 集市就是它），数据用同口径的内存夹具（经真实 `serverMarketData` /
 * `mergeServerEggs` 投影），外面套轻量外壳。整份 App 接线 / 真实 actions 由
 * `MarketP1.page.test.tsx` 覆盖。
 *
 * 状态走 hash（#browse / #empty-market / #detail …）；实现 URL 不带 `.html?`，
 * proto-diff 才会按 390 手机视口截图。
 */

function buyInFixture(snap: MarketP1Fixture, eggId: string): void {
  const listing = snap.listings.find((item) => item.eggKey === eggId);
  if (!listing) return;
  snap.listings = snap.listings.filter((item) => item.id !== listing.id);
  const order: MarketOrderView = {
    id: `o-${listing.id}`,
    listingId: listing.id,
    buyerAccountId: P1_ME,
    sellerAccountId: listing.accountId,
    price: listing.price,
    status: 'settling',
    createdAt: P1_NOW,
    shippedAt: null,
    remindCount: 0,
    completedAt: null,
    cancelledAt: null,
    eggKey: listing.eggKey,
    eggSnapshot: listing.eggSnapshot,
    listingStatus: 'ordered',
    buyerName: '甲',
    sellerName: listing.sellerName,
    side: 'buy',
  };
  snap.orders.push(order);
  snap.points = {
    available: snap.points.available - listing.price,
    settling: snap.points.settling + listing.price,
  };
}

interface PreviewState {
  snap: MarketP1Fixture;
  initial: MarketBuyerInitialState;
}

function buildPreview(hash: string): PreviewState {
  const state = hash.replace(/^#/, '') || 'browse';
  if (state === 'empty-market') {
    const snap = marketP1Fixture(100);
    snap.listings = [];
    snap.orders = [];
    snap.eggs = [];
    snap.prices = {};
    return { snap, initial: {} };
  }
  if (state === 'success') {
    const snap = marketP1Fixture(100);
    buyInFixture(snap, 'b1');
    return { snap, initial: { sheetEggId: 'b1', sheetMode: 'success' } };
  }
  if (state === 'after-buy') {
    const snap = marketP1Fixture(100);
    buyInFixture(snap, 'b1');
    return { snap, initial: {} };
  }
  if (state === 'after-signin') {
    const snap = marketP1Fixture(150);
    snap.ledger.push({ id: 'led-signin', delta: 50, kind: 'signin', refId: null, createdAt: Date.now() });
    return { snap, initial: { sheetEggId: 'f2', sheetMode: 'detail' } };
  }
  const snap = marketP1Fixture(100);
  const initial: MarketBuyerInitialState = {};
  if (state === 'collapsed') initial.collapsed = true;
  if (state === 'search-fire') initial.query = '火';
  if (state === 'filter-empty') initial.query = 'zzz';
  const sheetById: Record<string, { id: string; mode: MarketSheetMode }> = {
    detail: { id: 'b1', mode: 'detail' },
    confirm: { id: 'b1', mode: 'confirm' },
    insufficient: { id: 'f2', mode: 'detail' },
    own: { id: 'b3', mode: 'detail' },
    ordered: { id: 'b2', mode: 'detail' },
  };
  const sheet = sheetById[state];
  if (sheet) {
    initial.sheetEggId = sheet.id;
    initial.sheetMode = sheet.mode;
  }
  return { snap, initial };
}

function Preview() {
  const [view] = useState(() => buildPreview(window.location.hash));
  const [snap, setSnap] = useState<MarketP1Fixture>(view.snap);
  const data = serverMarketData(snap, P1_ME);
  const eggs = mergeServerEggs([], snap.listings, snap.orders);
  const available = snap.points.available;
  const settling = snap.points.settling;
  const signed = hasSignedInToday(stateOf(data), P1_ME, Date.now());

  const buy = async (egg: { id: string }): Promise<void> => {
    setSnap((prev) => {
      const next: MarketP1Fixture = { ...prev, listings: [...prev.listings], orders: [...prev.orders] };
      buyInFixture(next, egg.id);
      return next;
    });
  };
  const signIn = async (): Promise<void> => {
    setSnap((prev) => ({
      ...prev,
      points: { available: prev.points.available + 50, settling: prev.points.settling },
      ledger: [
        ...prev.ledger,
        { id: `led-signin-${prev.ledger.length}`, delta: 50, kind: 'signin' as const, refId: null, createdAt: Date.now() },
      ],
    }));
  };

  return (
    <div data-testid="market-p1-preview-root" style={{ background: '#f1f5f9', minHeight: '100vh', maxWidth: 390, margin: '0 auto' }}>
      <header
        data-testid="app-topbar"
        style={{ height: 34, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 12px', background: '#fff', borderBottom: '1px solid #e8eef5' }}
      >
        <h1 style={{ margin: 0, fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>小布助手</h1>
        <div style={{ display: 'flex', gap: 5 }}>
          <button type="button" data-testid="app-refresh-btn" style={{ minHeight: 30, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff', padding: '0 9px', fontSize: 11 }}>刷新</button>
          <button type="button" data-testid="guide-open" style={{ minHeight: 30, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff', padding: '0 9px', fontSize: 11 }}>教程</button>
        </div>
      </header>
      <nav data-testid="tab-nav-segments" aria-label="主导航" style={{ height: 38, display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', padding: '0 8px', background: '#fff', borderBottom: '1px solid #e2e8f0' }}>
        {['看板', '家园', '收集', '换蛋', '我的'].map((label) => (
          <button key={label} type="button" aria-current={label === '换蛋' ? 'page' : undefined} style={{ minHeight: 38, border: 0, background: label === '换蛋' ? '#ecfdf5' : '#fff', color: label === '换蛋' ? '#047857' : '#64748b', fontSize: 12.5, fontWeight: label === '换蛋' ? 700 : 500 }}>{label}</button>
        ))}
      </nav>
      <main style={{ padding: '6px 0 8px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <nav data-testid="egg-hub-nav" aria-label="换蛋主导航" style={{ display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 2, padding: 2, margin: '0 10px', border: '1px solid #e2e8f0', borderRadius: 11, background: '#fff' }}>
          {([
            ['计划收集', 'egg-hub-tab-mine'],
            ['集市', 'egg-hub-tab-market'],
            ['蛋仓', 'egg-hub-entry-stock'],
            ['货架', 'egg-hub-entry-shelf'],
            ['订单', 'egg-hub-entry-orders'],
          ] as const).map(([label, testId]) => (
            <button key={testId} type="button" data-testid={testId} aria-pressed={testId === 'egg-hub-tab-market'} style={{ position: 'relative', minWidth: 0, minHeight: 34, border: 0, borderRadius: 8, background: testId === 'egg-hub-tab-market' ? '#ecfdf5' : 'transparent', color: testId === 'egg-hub-tab-market' ? '#047857' : '#475569', fontSize: 11, lineHeight: 1.1, padding: '0 2px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
              {label}
            </button>
          ))}
        </nav>
        <MarketBuyerP1
          data={data}
          eggs={eggs}
          me={P1_ME}
          now={P1_NOW}
          available={available}
          settling={settling}
          signed={signed}
          loggedIn
          busy={false}
          actions={{ buy, signIn }}
          initialState={view.initial}
        />
      </main>
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(<Preview />);
