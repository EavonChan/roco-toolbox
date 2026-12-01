package com.localdatatool.toolbox.capture;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/**
 * 采集状态 JSON（2026-12-02）。
 *
 * <p>主页面（{@link CaptureController#getState()}）与前台服务自持解码页共用同一份字段，
 * 避免两处口径漂移。字段与网页 {@code src/collector/nativeCollector.ts} 的
 * {@code readCollectorState} 校验项一一对应：version / supported / phase / message /
 * packets / bytes / files / progressVersion / fileId / savedBytes。</p>
 */
final class CaptureStateJson {

    private CaptureStateJson() {}

    /**
     * @param supported 网页据此显示「需要 Android 8+」
     * @param files     采集目录；正在写的那个文件（work in progress）会被跳过
     */
    static String build(boolean supported, CaptureState state, CaptureFiles files) throws Exception {
        JSONArray rows = new JSONArray();
        // 正在写的文件带 .incomplete 标记，属正常状态；忙碌时不要把它当成「残缺文件」返回，
        // 否则刚点开始采集就会出现「未完整保存或没有可用数据」。
        boolean writing = "starting".equals(state.phase) || "capturing".equals(state.phase)
            || "stopping".equals(state.phase);
        for (File file : files.list()) {
            if (writing && file.getName().equals(state.fileId)) continue;
            JSONObject row = new JSONObject().put("id", file.getName()).put("name", file.getName())
                .put("size", file.length())
                .put("createdAt", Long.parseLong(file.getName().substring(8, file.getName().length() - 5)))
                .put("valid", files.valid(file));
            rows.put(row);
        }
        return new JSONObject().put("version", 1).put("supported", supported)
            .put("phase", state.phase).put("message", state.message)
            .put("packets", state.packets).put("bytes", state.bytes).put("files", rows)
            .put("progressVersion", 1).put("fileId", state.fileId).put("savedBytes", state.savedBytes)
            .toString();
    }

    /** 读文件目录失败时的兜底 JSON：phase=failed，网页按 message 显示原因。 */
    static String failure(boolean supported, String message) {
        return "{\"version\":1,\"supported\":" + supported
            + ",\"phase\":\"failed\",\"packets\":0,\"bytes\":0,\"files\":[],\"message\":"
            + JSONObject.quote(message == null ? "" : message) + "}";
    }
}
