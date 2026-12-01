package com.localdatatool.toolbox.capture;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

/** 前台服务自持解码页的自愈策略（2026-12-02）。 */
public class NativeDecodePolicyTest {

    @Test public void noRebuildDuringLoadGrace() {
        long attached = 1_000;
        // 刚挂上 5 秒、一直没有回执：加载宽限内不判死
        assertFalse(NativeDecodePolicy.shouldRebuild(
            attached + 5_000, attached, attached));
        // 宽限内即使已经超过回执超时也不重建
        assertFalse(NativeDecodePolicy.shouldRebuild(
            attached + NativeDecodePolicy.LOAD_GRACE_MS,
            attached - NativeDecodePolicy.PROBE_TIMEOUT_MS * 10,
            attached));
    }

    @Test public void rebuildsWhenNoAckBeyondTimeout() {
        long attached = 1_000;
        long ack = attached + NativeDecodePolicy.LOAD_GRACE_MS;
        // 宽限已过，回执还停在宽限那一刻：再过一个探测周期没回执就重建
        assertFalse(NativeDecodePolicy.shouldRebuild(
            ack + NativeDecodePolicy.PROBE_TIMEOUT_MS, ack, attached));
        assertTrue(NativeDecodePolicy.shouldRebuild(
            ack + NativeDecodePolicy.PROBE_TIMEOUT_MS + 1, ack, attached));
    }

    @Test public void freshAckPreventsRebuild() {
        long now = 100_000;
        assertFalse(NativeDecodePolicy.shouldRebuild(
            now, now - NativeDecodePolicy.PROBE_MS, now - 60_000));
    }

    @Test public void retryBackoffGrowsAndCapsAtThirtySeconds() {
        assertEquals(3_000, NativeDecodePolicy.retryDelayMs(1));
        assertEquals(6_000, NativeDecodePolicy.retryDelayMs(2));
        assertEquals(12_000, NativeDecodePolicy.retryDelayMs(3));
        assertEquals(24_000, NativeDecodePolicy.retryDelayMs(4));
        assertEquals(NativeDecodePolicy.RETRY_MAX_MS, NativeDecodePolicy.retryDelayMs(5));
        assertEquals(NativeDecodePolicy.RETRY_MAX_MS, NativeDecodePolicy.retryDelayMs(50));
        // 异常入参不放大间隔
        assertEquals(3_000, NativeDecodePolicy.retryDelayMs(0));
    }
}
