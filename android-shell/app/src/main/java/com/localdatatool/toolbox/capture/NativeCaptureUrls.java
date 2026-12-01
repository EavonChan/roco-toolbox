package com.localdatatool.toolbox.capture;

import java.util.UUID;

/**
 * 前台服务自持解码页的抓包地址契约（2026-12-02）。
 *
 * <p>与网页 {@code src/pcap/collectorUrl.ts} 的 {@code ANDROID_CAPTURE_URL} 一一对应：</p>
 * <ul>
 *   <li>域名固定 {@code roco-share.invalid}：永远不真的联网，壳在
 *       {@code shouldInterceptRequest} 里直接返回字节（同 Activity 页面的
 *       {@code /collector/<uuid>}）；</li>
 *   <li>路径用 {@code /native/<uuid>}，与 Activity 页面的 {@code /collector/<uuid>} 分开：
 *       服务里的 WebView 自己持 grant，两边的权限不会互相串；</li>
 *   <li>{@code ?from=N} 与现有拦截器同语义（增量读取），不属于地址本体。</li>
 * </ul>
 */
final class NativeCaptureUrls {

    static final String PREFIX = "https://roco-share.invalid/native/";

    private NativeCaptureUrls() {}

    /** 新的读取授权 token（UUID 小写，与网页正则一致）。 */
    static String token() {
        return UUID.randomUUID().toString();
    }

    static String forToken(String token) {
        return PREFIX + token;
    }

    /**
     * 命中本协议时返回 token，否则返回 null。
     *
     * <p>只认 {@code /native/} 前缀：Activity 页面的 {@code /collector/} 链接不能被这里接走，
     * 否则两份 grant 会互相覆盖。</p>
     */
    static String tokenOf(String url) {
        if (url == null || !url.startsWith(PREFIX)) return null;
        String token = url.substring(PREFIX.length());
        int query = token.indexOf('?');
        if (query >= 0) token = token.substring(0, query);
        int fragment = token.indexOf('#');
        if (fragment >= 0) token = token.substring(0, fragment);
        return isToken(token) ? token : null;
    }

    static boolean isToken(String token) {
        if (token == null) return false;
        return token.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    }

    /**
     * 解析 {@code ?from=N}。与现有拦截器同口径：解析失败按 0；负值原样返回，
     * 由 {@link CaptureReadRange#resolve} 的范围校验拒绝（最终回 404）。
     */
    static long from(String raw) {
        if (raw == null || raw.isEmpty()) return 0;
        try {
            return Long.parseLong(raw);
        } catch (Exception error) {
            return 0;
        }
    }
}
