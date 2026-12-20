export const HOME_VIEW_KEY = 'roco.homeView';
/** 兼容旧调用（含新手引导 step.homeView 的类型）：'demands' 仍可传入，但不再可达。 */
export type HomeView = 'nests' | 'demands' | 'stock';
/** 家园页实际可停留的分页（2026-12-20「第7条先隐藏入口」：接单上窝入口已隐藏）。 */
export type ActiveHomeView = Exclude<HomeView, 'demands'>;

/** 接单上窝不可达：任何 demands 旧值/外部切页都归为家园现状（nests），nests / stock 照旧。 */
export function normalizeHomeView(view: HomeView): ActiveHomeView {
  return view === 'stock' ? 'stock' : 'nests';
}

export function readHomeView(): ActiveHomeView {
  if (typeof window === 'undefined') return 'nests';
  try {
    const saved = window.localStorage.getItem(HOME_VIEW_KEY);
    return saved === 'stock' ? 'stock' : 'nests';
  } catch {
    return 'nests';
  }
}

/** 已挂载的家园页：外部改了分页要立刻跟着切，不能等重新挂载（新手引导用）。 */
const homeViewListeners = new Set<(view: ActiveHomeView) => void>();

/** 新手引导要直接把家园切到某一页（导航合同不管页内分页）。 */
export function saveHomeView(view: HomeView): void {
  const target = normalizeHomeView(view);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HOME_VIEW_KEY, target);
  } catch {
    // 隐私模式 / 配额满：本次切换照样生效，只是下次打开不记住（同 lastTab.ts）
  }
  for (const listener of homeViewListeners) listener(target);
}

/** 供已挂载的 HomeLand 订阅外部分页变更（如新手引导）。 */
export function subscribeHomeView(listener: (view: ActiveHomeView) => void): () => void {
  homeViewListeners.add(listener);
  return () => {
    homeViewListeners.delete(listener);
  };
}
