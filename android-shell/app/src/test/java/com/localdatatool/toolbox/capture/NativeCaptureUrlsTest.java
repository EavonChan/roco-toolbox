package com.localdatatool.toolbox.capture;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/** 前台服务自持解码页的抓包地址契约（2026-12-02）。 */
public class NativeCaptureUrlsTest {

    @Test public void tokenRoundTrip() {
        String token = NativeCaptureUrls.token();
        assertTrue(NativeCaptureUrls.isToken(token));
        assertEquals(token, NativeCaptureUrls.tokenOf(NativeCaptureUrls.forToken(token)));
    }

    @Test public void fromParameterDoesNotBelongToTheAddress() {
        String url = NativeCaptureUrls.forToken("2b5f0c1e-6a1d-4b3e-9a6e-1f2c3d4e5f60") + "?from=1024";
        assertEquals("2b5f0c1e-6a1d-4b3e-9a6e-1f2c3d4e5f60", NativeCaptureUrls.tokenOf(url));
    }

    @Test public void activityCollectorUrlIsNotServedHere() {
        // Activity 页面的 /collector/ 授权不能被服务宿主接走：两边各有自己的 grant
        assertNull(NativeCaptureUrls.tokenOf(
            "https://roco-share.invalid/collector/2b5f0c1e-6a1d-4b3e-9a6e-1f2c3d4e5f60"));
    }

    @Test public void foreignAndMalformedUrlsAreRejected() {
        assertNull(NativeCaptureUrls.tokenOf(null));
        assertNull(NativeCaptureUrls.tokenOf("https://roco-share.invalid/native/not-a-uuid"));
        assertNull(NativeCaptureUrls.tokenOf("https://roco-share.invalid/native/../secret"));
        assertNull(NativeCaptureUrls.tokenOf("https://example.com/native/2b5f0c1e-6a1d-4b3e-9a6e-1f2c3d4e5f60"));
        assertFalse(NativeCaptureUrls.isToken(""));
    }

    @Test public void fromMatchesExistingInterceptorSemantics() {
        assertEquals(0, NativeCaptureUrls.from(null));
        assertEquals(0, NativeCaptureUrls.from(""));
        assertEquals(0, NativeCaptureUrls.from("abc"));
        assertEquals(0, NativeCaptureUrls.from("0"));
        assertEquals(1024, NativeCaptureUrls.from("1024"));
        // 负值原样保留，由 CaptureReadRange 拒绝（与现有拦截器一致）
        assertEquals(-1, NativeCaptureUrls.from("-1"));
    }
}
