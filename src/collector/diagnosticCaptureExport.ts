import { collectorAction, readCollectorState } from './nativeCollector';

/**
 * 诊断用：把最近一次采集的原包交给系统分享（2026-11-29，R9）。
 *
 * 背景：安卓壳把原包写在 App 私有目录，网页侧只有 `shareCapture` 这一条桥；
 * Phase 1.5 把「原包列表」收进采集卡后，普通页面没有入口能触发它。
 * 这里只给测试站（hostname 含 `test.`）暴露一个临时出口，正式站不渲染，
 * 用来让用户把「性格缺失」那份包发出来定位；定位完随宿主页面一起删。
 */
export function isDiagnosticExportHost(hostname: string): boolean {
  return hostname.includes('test.');
}

export interface DiagnosticExportResult {
  ok: boolean;
  /** 直接展示给用户的一句事实；不写「请重试」之类的教学话。 */
  message: string;
}

/** 导出最近一次采集原包：files[0] 是壳返回的最新一份（与采集面板同序）。 */
export async function shareLatestCapture(): Promise<DiagnosticExportResult> {
  let state;
  try {
    state = await readCollectorState();
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : '无法读取本机采集状态' };
  }
  if (!state) return { ok: false, message: '当前版本没有采集桥' };
  const file = state.files[0];
  if (!file) return { ok: false, message: '还没有本机采集文件' };
  try {
    await collectorAction('shareCapture', file.id);
    return { ok: true, message: `已发起分享：${file.name}` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : '导出失败' };
  }
}
