package com.localdatatool.toolbox.capture;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

/** 抓包读取范围 / 代次收口（2026-12-02，前台服务自持解码页与 Activity 页面共用）。 */
public class CaptureReadRangeTest {

    @Test public void liveSnapshotClampsToFlushedBytesAndCurrentLength() throws Exception {
        // grant 时长度 1000，但只落盘了 600，且文件刚被裁剪到 500：按 500 收口
        CaptureReadRange range = CaptureReadRange.resolve(100, 1000, true, 600, 500, 7);
        assertEquals(100, range.from);
        assertEquals(500, range.total);
        assertEquals(7, range.generation);
    }

    @Test public void liveSnapshotNeverExceedsGrantLength() throws Exception {
        CaptureReadRange range = CaptureReadRange.resolve(0, 300, true, 900, 800, 3);
        assertEquals(300, range.total);
    }

    @Test public void staticGrantUsesGrantLengthAndZeroGeneration() throws Exception {
        CaptureReadRange range = CaptureReadRange.resolve(50, 500, false, 999, 999, 9);
        assertEquals(50, range.from);
        assertEquals(500, range.total);
        assertEquals(0, range.generation);
    }

    @Test public void negativeOffsetIsRejected() {
        try {
            CaptureReadRange.resolve(-1, 100, true, 100, 100, 0);
            fail("负偏移必须被拒绝");
        } catch (Exception expected) {
            assertTrue(expected.getMessage().contains("invalid capture range"));
        }
    }

    @Test public void offsetPastTotalIsRejected() {
        try {
            // live：落盘只有 100，即便 grant 是 1000，from=200 也越界
            CaptureReadRange.resolve(200, 1000, true, 100, 100, 0);
            fail("越过可读末尾必须被拒绝");
        } catch (Exception expected) {
            assertTrue(expected.getMessage().contains("invalid capture range"));
        }
    }

    @Test public void offsetAtTotalIsAllowedForEmptyTail() throws Exception {
        // 网页轮询到「已经读到末尾」时会带 from=total：返回空段而不是报错
        CaptureReadRange range = CaptureReadRange.resolve(500, 500, true, 500, 500, 1);
        assertEquals(0, range.total - range.from);
    }
}
