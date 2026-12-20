import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../index.css';
import type { MarketOrder } from '../../../domain/market';
import type { WorkflowEgg } from '../../../shared/eggWorkflow';
import { emptyMarketData, type MarketData } from '../marketModel';
import { ShelfV4 } from '../ShelfV4';

/**
 * 本地 proto-diff 预览夹具（只给 `node tools/proto-diff.mjs` 的 S0/S1 锚点与并排图用）。
 *
 * 不是应用路由：生产构建不会引用它。页面只渲染真实 `ShelfV4`（真实 App 的换蛋 → 货架就是它），
 * 外面套上与 App 相同 testid 的轻量外壳（顶栏 / 主导航 / 换蛋五项导航），数据是同款 17 颗夹具。
 * 页面级行为（整份 `<App />`、useCollectionGroups/useEggMatching 数据层）由
 * `ShelfV4.page.test.tsx` 覆盖。
 */

const T = Date.parse('2026-12-20T12:00:00+08:00');
const ME = 'A';
const mother = { id: 'mother-1', gameId: 3103, name: '布是石', nature: '固执', body: '大块头', voice: '婉转声' };
const father = { id: 'father-1', gameId: 3754, name: '火豆丁', nature: '胆小', body: '小不点', voice: '粗嗓门' };

type Spec = {
  gameId: number; nature: string; body: string; voice: string; heightCm: number; weightGrams: number;
  greenNest: boolean; selfBred: boolean; labelSource: 'system' | 'manual'; listed: boolean;
};
const S: Record<string, Spec> = {
  s1: { gameId: 3103, nature: '固执', body: '大块头', voice: '婉转声', heightCm: 43, weightGrams: 18800, greenNest: true, selfBred: true, labelSource: 'system', listed: true },
  s2: { gameId: 3754, nature: '急躁', body: '大块头', voice: '+100', heightCm: 39, weightGrams: 17200, greenNest: true, selfBred: true, labelSource: 'manual', listed: true },
  s3: { gameId: 3083, nature: '平和', body: '小不点', voice: '粗嗓门', heightCm: 28, weightGrams: 14900, greenNest: false, selfBred: true, labelSource: 'manual', listed: true },
  s4: { gameId: 3545, nature: '固执', body: '大块头', voice: '婉转声', heightCm: 45, weightGrams: 19100, greenNest: true, selfBred: true, labelSource: 'system', listed: true },
  s5: { gameId: 3049, nature: '平和', body: '大块头', voice: '粗嗓门', heightCm: 41, weightGrams: 17900, greenNest: true, selfBred: false, labelSource: 'manual', listed: true },
  s6: { gameId: 3086, nature: '开朗', body: '小不点', voice: '+100', heightCm: 30, weightGrams: 15200, greenNest: false, selfBred: true, labelSource: 'system', listed: true },
  s7: { gameId: 3436, nature: '开朗', body: '小不点', voice: '粗嗓门', heightCm: 31, weightGrams: 14200, greenNest: false, selfBred: false, labelSource: 'system', listed: true },
  s8: { gameId: 3754, nature: '急躁', body: '大块头', voice: '婉转声', heightCm: 39.5, weightGrams: 17500, greenNest: true, selfBred: true, labelSource: 'manual', listed: true },
  o1: { gameId: 3436, nature: '冷静', body: '大块头', voice: '婉转声', heightCm: 37, weightGrams: 16500, greenNest: true, selfBred: false, labelSource: 'manual', listed: true },
  w1: { gameId: 3103, nature: '冷静', body: '大块头', voice: '婉转声', heightCm: 41, weightGrams: 18300, greenNest: true, selfBred: true, labelSource: 'system', listed: false },
  w2: { gameId: 3754, nature: '胆小', body: '小不点', voice: '婉转声', heightCm: 35, weightGrams: 13800, greenNest: false, selfBred: true, labelSource: 'manual', listed: false },
  w3: { gameId: 3545, nature: '固执', body: '大块头', voice: '粗嗓门', heightCm: 44, weightGrams: 18900, greenNest: false, selfBred: true, labelSource: 'system', listed: false },
  w4: { gameId: 3049, nature: '平和', body: '大块头', voice: '婉转声', heightCm: 40, weightGrams: 17600, greenNest: true, selfBred: false, labelSource: 'manual', listed: false },
  w5: { gameId: 3086, nature: '开朗', body: '小不点', voice: '+100', heightCm: 29, weightGrams: 15400, greenNest: false, selfBred: true, labelSource: 'system', listed: false },
  w6: { gameId: 3083, nature: '胆小', body: '小不点', voice: '粗嗓门', heightCm: 28.5, weightGrams: 14600, greenNest: true, selfBred: true, labelSource: 'system', listed: false },
  w7: { gameId: 3436, nature: '平和', body: '大块头', voice: '婉转声', heightCm: 36, weightGrams: 16200, greenNest: true, selfBred: false, labelSource: 'manual', listed: false },
  w8: { gameId: 3103, nature: '固执', body: '大块头', voice: '粗嗓门', heightCm: 42, weightGrams: 18500, greenNest: false, selfBred: true, labelSource: 'manual', listed: false },
};

const egg = (id: string, spec: Spec): WorkflowEgg => ({
  id,
  accountId: ME,
  gameAccountKey: 'uid:1001',
  accountName: '甲',
  eggGameId: spec.gameId,
  nature: spec.nature,
  body: spec.body as WorkflowEgg['body'],
  voice: spec.voice as WorkflowEgg['voice'],
  provenance: spec.selfBred ? 'self-bred' : 'external',
  confidence: 'system',
  labelSource: spec.labelSource,
  kind: 'ordinary',
  status: 'available',
  listed: spec.listed,
  location: 'bag',
  greenNest: spec.greenNest,
  heightCm: spec.heightCm,
  weightGrams: spec.weightGrams,
  obtainedAt: '2026-12-19T21:08:00+08:00',
  lastConfirmedAt: T,
  parents: { mother, fathers: [father] },
});

function fixture(): { eggs: WorkflowEgg[]; data: MarketData } {
  const active = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
  const warehouse = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8'];
  const prices: MarketData['prices'] = {};
  const priceOf: Record<string, number> = { s1: 45, s2: 60, s3: 30, s4: 88, s5: 52, s6: 28, s7: 20, s8: 120 };
  active.forEach((id, i) => { prices[id] = { price: priceOf[id], at: T + (8 - i) * 10 }; });
  prices.o1 = { price: 65, at: T + 100 };
  const last: Record<string, number> = { w1: 55, w3: 42, w5: 38, w8: 60 };
  Object.entries(last).forEach(([id, price], i) => { prices[id] = { price, at: T + i }; });
  const orders: MarketOrder[] = [{
    id: 'o-1', listingId: 'l-o1', eggId: 'o1', sellerAccountId: ME, buyerAccountId: 'B',
    price: 65, status: 'placed', createdAt: T + 101,
  }];
  return {
    eggs: [...active, 'o1', ...warehouse].map((id) => egg(id, S[id])),
    data: { ...emptyMarketData(), prices, orders },
  };
}

function Preview() {
  // 状态走 hash（#s0 / #s1），这样实现 URL 不带 `.html?`，proto-diff 才会按 390 手机视口截图。
  const state = window.location.hash.replace(/^#/, '') || new URLSearchParams(window.location.search).get('state') || 's1';
  const [initial] = useState(() => {
    const built = fixture();
    if (state === 's0') {
      // 与原型 empty-shelf 相同：在售清空（下架进备货），已下单 1 颗与备货 8 颗仍在。
      for (const id of ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']) {
        const target = built.eggs.find((item) => item.id === id);
        if (target) target.listed = false;
        delete built.data.prices[id];
      }
    }
    if (state === 's11') {
      // 11 卡滚动保持实测（AC-V4-09）：多补 3 颗在售，页面可滚后滚到 80px 再开关弹窗。
      const baseIds = ['s1', 's2', 's3'];
      baseIds.forEach((baseId, index) => {
        const base = built.eggs.find((item) => item.id === baseId);
        if (!base) return;
        const id = `s${9 + index}`;
        built.eggs.push({ ...base, id, nature: '安静' });
        built.data = {
          ...built.data,
          prices: { ...built.data.prices, [id]: { price: 33 + index, at: T - index } },
        };
      });
    }
    return built;
  });
  const [eggs] = useState(initial.eggs);
  const [data, setData] = useState<MarketData>(initial.data);
  const toggled = async (eggId: string, listed: boolean): Promise<void> => {
    const target = eggs.find((item) => item.id === eggId);
    if (target) target.listed = listed;
  };
  const empty = state === 's0';
  return (
    <div data-testid="sv4-preview-root" style={{ background: '#f8fafc', minHeight: '100vh' }}>
      <header
        data-testid="app-topbar"
        style={{ height: 34, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 12px', background: '#fff' }}
      >
        <h1 style={{ margin: 0, fontSize: 15, lineHeight: '20px', fontWeight: 700 }}>小布助手</h1>
        <div style={{ display: 'flex', gap: 5 }}>
          <button type="button" data-testid="app-refresh-btn" style={{ minHeight: 30, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff', padding: '0 9px', fontSize: 11 }}>刷新</button>
          <button type="button" data-testid="guide-open" style={{ minHeight: 30, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff', padding: '0 9px', fontSize: 11 }}>教程</button>
        </div>
      </header>
      <nav data-testid="tab-nav-segments" aria-label="主导航" style={{ height: 38, display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', padding: '0 8px', background: '#fff', borderBottom: '1px solid #e2e8f0' }}>
        {['看板', '家园', '收集', '换蛋', '我的'].map((label) => (
          <button key={label} type="button" aria-current={label === '换蛋' ? 'page' : undefined} style={{ minHeight: 38, border: 0, background: '#fff', color: label === '换蛋' ? '#047857' : '#64748b', fontSize: 12.5, fontWeight: label === '换蛋' ? 700 : 500 }}>{label}</button>
        ))}
      </nav>
      <main style={{ padding: '6px 10px 8px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <nav data-testid="egg-hub-nav" aria-label="换蛋主导航" style={{ display: 'grid', gridTemplateColumns: 'repeat(5,minmax(0,1fr))', gap: 2, padding: 2, border: '1px solid #e2e8f0', borderRadius: 11, background: '#fff' }}>
          {([
            ['计划收集', 'egg-hub-tab-mine', ''],
            ['集市', 'egg-hub-tab-market', ''],
            ['蛋仓', 'egg-hub-entry-stock', String(eggs.length)],
            ['货架', 'egg-hub-entry-shelf', empty ? '0' : '8'],
            ['订单', 'egg-hub-entry-orders', empty ? '0' : '1'],
          ] as const).map(([label, testId, count]) => (
            <button key={testId} type="button" data-testid={testId} aria-pressed={testId === 'egg-hub-entry-shelf'} style={{ position: 'relative', minWidth: 0, minHeight: 36, border: 0, borderRadius: 8, background: testId === 'egg-hub-entry-shelf' ? '#ecfdf5' : 'transparent', color: testId === 'egg-hub-entry-shelf' ? '#047857' : '#475569', fontSize: 11, lineHeight: 1.1, padding: '0 2px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
              {label}{count ? <small style={{ fontSize: 8.5, fontWeight: 600, lineHeight: 1 }}>{count}</small> : null}
            </button>
          ))}
        </nav>
        <ShelfV4
          data={data}
          eggs={eggs}
          me={ME}
          now={T}
          busy={false}
          onChange={setData}
          onToggleListed={toggled}
          onGoOrders={() => undefined}
          onGoStock={() => undefined}
        />
      </main>
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(<Preview />);
