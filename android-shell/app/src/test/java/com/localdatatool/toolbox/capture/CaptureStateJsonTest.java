package com.localdatatool.toolbox.capture;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.io.FileOutputStream;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

/**
 * 采集状态 JSON（2026-12-02）：主页面与前台服务自持解码页必须给网页同一份字段。
 * 字段与 {@code src/collector/nativeCollector.ts} 的 readCollectorState 校验项一致。
 */
public class CaptureStateJsonTest {

    @Rule public TemporaryFolder temp = new TemporaryFolder();
    private File dir;
    private CaptureFiles files;

    @Before public void setUp() throws Exception {
        dir = temp.newFolder("captures");
        files = new CaptureFiles(dir);
    }

    private File write(String name, int bytes) throws Exception {
        File file = new File(dir, name);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(new byte[bytes]);
        }
        return file;
    }

    @Test public void includesProgressFieldsAndSkipsTheFileBeingWritten() throws Exception {
        write("capture-1000.pcap", 100);
        // 正在写的文件带 .incomplete 标记：忙碌时不能当「残缺文件」返回
        File writing = write("capture-2000.pcap", 0);
        try (FileOutputStream marker = new FileOutputStream(writing.getPath() + ".incomplete")) {
            marker.write(1);
        }

        CaptureState state = new CaptureState();
        state.phase = "capturing";
        state.message = "采集中";
        state.packets = 12;
        state.bytes = 3456;
        state.fileId = "capture-2000.pcap";
        state.savedBytes = 128;
        state.generation = 4;

        JSONObject json = new JSONObject(CaptureStateJson.build(true, state, files));
        assertEquals(1, json.getInt("version"));
        assertTrue(json.getBoolean("supported"));
        assertEquals("capturing", json.getString("phase"));
        assertEquals("采集中", json.getString("message"));
        assertEquals(12, json.getLong("packets"));
        assertEquals(3456, json.getLong("bytes"));
        assertEquals(1, json.getInt("progressVersion"));
        assertEquals("capture-2000.pcap", json.getString("fileId"));
        assertEquals(128, json.getLong("savedBytes"));
        assertEquals(1, json.getJSONArray("files").length());
        JSONObject row = json.getJSONArray("files").getJSONObject(0);
        assertEquals("capture-1000.pcap", row.getString("id"));
        assertEquals(100, row.getLong("size"));
        assertEquals(1000, row.getLong("createdAt"));
        assertTrue(row.getBoolean("valid"));
    }

    @Test public void idleStateListsFilesWithValidFlag() throws Exception {
        write("capture-3000.pcap", 64);

        CaptureState state = new CaptureState();
        state.phase = "idle";

        JSONObject json = new JSONObject(CaptureStateJson.build(true, state, files));
        assertEquals(1, json.getJSONArray("files").length());
        JSONObject row = json.getJSONArray("files").getJSONObject(0);
        assertEquals("capture-3000.pcap", row.getString("id"));
        assertTrue(row.getBoolean("valid"));
        assertEquals("", json.getString("fileId"));
    }

    @Test public void failurePayloadKeepsTheSameEnvelope() throws Exception {
        JSONObject json = new JSONObject(CaptureStateJson.failure(false, "无法读取本机采集文件：\"权限\""));
        assertEquals(1, json.getInt("version"));
        assertFalse(json.getBoolean("supported"));
        assertEquals("failed", json.getString("phase"));
        assertEquals(0, json.getJSONArray("files").length());
        assertTrue(json.getString("message").contains("权限"));
    }
}
