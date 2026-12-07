/**
 * 蛋仓「批量挂出」的服务端接口位（2026-12-07，S30）。
 *
 * 集市服务端（S29 / market-listings 那组）还没上线：蛋仓先在本地 overlay 里记
 * `listed`，再由这里把「这批蛋要挂出」交给接口位。服务端上线后实现 `eggListingsPort`，
 * 页面和 `batchListEggs` 的判定都不用改。
 */
export interface EggListingsRequest {
  eggIds: readonly string[];
  listed: boolean;
}

export interface EggListingsPort {
  sync(request: EggListingsRequest): Promise<void>;
}

/** S29 接上后替换成真实实现；为 null 时本地兜底（不报错、不阻塞页面）。 */
export let eggListingsPort: EggListingsPort | null = null;

/** 仅测试 / 服务端上线时注入。 */
export function setEggListingsPort(port: EggListingsPort | null): void {
  eggListingsPort = port;
}

/** 同步一批挂出状态；返回是否真的调到了服务端。 */
export async function syncEggListings(request: EggListingsRequest): Promise<boolean> {
  if (!eggListingsPort) return false;
  await eggListingsPort.sync(request);
  return true;
}
