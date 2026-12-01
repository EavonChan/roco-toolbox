/**
 * 哪些 URL 表示「本机原包」。
 *
 * - 安卓壳（Activity 页面）：https://roco-share.invalid/collector/<uuid>（WebView 拦截器返回字节）
 * - 安卓壳（前台服务自持解码页，2026-12-02）：https://roco-share.invalid/native/<uuid>
 *   —— 服务里的 1x1 WebView 自己持 grant，路径与 Activity 页面分开，语义相同
 * - 桌面版（Electron）：http://127.0.0.1:<port>/capture/capture-<ts>.pcap（本地服务读文件）
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ANDROID_CAPTURE_URL = new RegExp(`^https://roco-share\\.invalid/(?:collector|native)/${UUID}$`);
const DESKTOP_CAPTURE_URL = /^http:\/\/127\.0\.0\.1:\d{2,5}\/capture\/capture-\d+\.pcap$/;

export const isCollectorCaptureUrl = (url: string): boolean =>
  ANDROID_CAPTURE_URL.test(url) || DESKTOP_CAPTURE_URL.test(url);
export const MAX_CAPTURE_BYTES = 128 * 1024 * 1024;
