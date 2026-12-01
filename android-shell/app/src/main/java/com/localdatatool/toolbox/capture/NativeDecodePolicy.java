package com.localdatatool.toolbox.capture;

/**
 * 前台服务自持解码页的自愈策略（2026-12-02）。
 *
 * <p>纯逻辑，方便单测：host 每 {@link #PROBE_MS} 探测一次页面；
 * 连续 {@link #PROBE_TIMEOUT_MS} 没有回执就重建 WebView（不是 reload 死对象）。
 * 页面刚加载完的 {@link #LOAD_GRACE_MS} 内不判死，避免冷启动 / 网慢时反复重建。</p>
 */
final class NativeDecodePolicy {

    /** 存活探测间隔。 */
    static final long PROBE_MS = 5_000L;
    /** 连续多久没有回执视为页面已死（= 两个探测周期）。 */
    static final long PROBE_TIMEOUT_MS = 10_000L;
    /** 挂上 WebView 后的加载宽限：这段时间内不判死。 */
    static final long LOAD_GRACE_MS = 20_000L;
    /** 页面加载失败的最小重试间隔。 */
    static final long RETRY_MIN_MS = 3_000L;
    /** 重试间隔上限：断网时保持 30s 一次，恢复后自动重试（AC-6）。 */
    static final long RETRY_MAX_MS = 30_000L;

    private NativeDecodePolicy() {}

    /**
     * 是否需要重建 WebView。
     *
     * @param now         当前 elapsedRealtime
     * @param lastAckAt   最近一次 evaluateJavascript 回执（或页面加载完成）的时间
     * @param attachedAt  当前这个 WebView 挂上的时间
     */
    static boolean shouldRebuild(long now, long lastAckAt, long attachedAt) {
        return now - attachedAt > LOAD_GRACE_MS && now - lastAckAt > PROBE_TIMEOUT_MS;
    }

    /**
     * 第 {@code attempt} 次（从 1 开始）加载失败后的重试间隔：3s、6s、12s、24s、30s 封顶。
     */
    static long retryDelayMs(int attempt) {
        int shift = Math.max(0, Math.min(4, attempt - 1));
        return Math.min(RETRY_MAX_MS, RETRY_MIN_MS << shift);
    }
}
