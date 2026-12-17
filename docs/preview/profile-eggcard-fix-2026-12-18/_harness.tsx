import { createRoot } from 'react-dom/client';
import '../../../src/ui/kit/tokens.css';
import '../../../src/ui/theme/themes.css';
import '../../../src/index.css';
import { QuickEntriesSection } from '../../../src/ui/profile/sections/QuickEntriesSection';
import type { ProfilePageContext } from '../../../src/ui/profile/types';
import { seedServerMarketForTest } from '../../../src/ui/market/serverMarketStore';

const NOW = Date.UTC(2026, 11, 18, 1, 40);
seedServerMarketForTest('acc-1', {
  points: { available: 1240, settling: 0 },
  ledger: [{ id: 'init-1', delta: 1240, kind: 'initial', refId: null, createdAt: NOW }],
  orders: [],
});

const noop = () => undefined;
const ctx: ProfilePageContext = {
  loaded: true,
  snapshots: [],
  accountId: 'acc-1',
  accountName: '测试甲',
  avatar: null,
  avatarNotice: null,
  todos: {
    loaded: true,
    known: true,
    claims: 2,
    confirm: 1,
    nearbyTargets: 3,
    eggPending: 122,
    eggTotal: 166,
    eggListed: 50,
    syncedAt: NOW,
  },
  onOpenAvatar: noop,
  collectorRequest: 0,
  onGoEggStock: noop,
  onGoPoints: noop,
  onGoShelf: noop,
  onGoOrders: noop,
  onGoIdentity: noop,
  onGoNearby: noop,
  autoConflict: null,
  onAutoConflictHandled: noop,
};

createRoot(document.getElementById('root')!).render(
  <div className="mx-auto min-h-dvh max-w-md bg-surface px-4 pb-5 pt-3" data-testid="profile-page">
    <QuickEntriesSection ctx={ctx} />
  </div>,
);

