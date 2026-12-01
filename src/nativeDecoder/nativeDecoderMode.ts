/**
 * 安卓前台服务自持解码页的最小模式（2026-12-02）。
 *
 * 壳的 `NativeDecodeHost` 在采集进行中、小布助手退到后台时，会在服务里挂一个
 * 1x1 的不可见窗口加载站点 + `?nativeDecoder=1`：这个模式只跑「读采集状态 → 解码
 * 尾窗 → 推悬浮面板」，不渲染路由 / 教程 / 自动导入，保证同一时刻只有一个数据源。
 *
 * 没有该参数时行为完全不变（主页面仍走完整 App）。
 */
export const NATIVE_DECODER_PARAM = 'nativeDecoder';

/** 是否请求最小解码模式；只认 `=1`，其余值（含拼错）一律按普通页面处理。 */
export function isNativeDecoderMode(search: string): boolean {
  try {
    return new URLSearchParams(search).get(NATIVE_DECODER_PARAM) === '1';
  } catch {
    return false;
  }
}
