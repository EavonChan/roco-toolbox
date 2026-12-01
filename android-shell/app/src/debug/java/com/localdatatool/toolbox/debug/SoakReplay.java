package com.localdatatool.toolbox.debug;

import android.content.Context;
import android.util.Log;

import com.localdatatool.toolbox.capture.CaptureState;
import com.localdatatool.toolbox.capture.CaptureVpnService;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;

/**
 * 浸泡回放的数据面（debug 专用，2026-12-02）。
 *
 * <p>不依赖游戏 / VpnService：把真实 pcap 拷进 captures 目录，让 {@link CaptureState} 进入
 * {@code capturing}，然后每秒往文件尾部追加一段采集字节，模拟「采集在持续增长」。
 * {@code NativeDecodeHost} 从 STATE + 文件读快照，网页按 250ms 一轮解码并推悬浮面板。</p>
 *
 * <p>文件增长用 fixture 的 payload（跳过 24 字节 pcap 全局头）循环追加：每个追加点都落在
 * record 边界上，文件始终是「一份真实抓包 + 重复的包记录」，解码器不会因为半截记录报错。</p>
 */
final class SoakReplay {

    /** 浸泡回放页面的站点：永远不联网，资产由 NativeDecodeHost 从 APK 里返回。 */
    static final String ORIGIN = "https://roco-share.invalid";
    private static final String TAG = "RocoPerf";
    /** 单次回放最多长到 64MiB：够 10 分钟用，也不会把设备写满。 */
    private static final long MAX_BYTES = 64L * 1024 * 1024;

    private final File file;
    private final Thread grower;
    private volatile boolean running = true;

    private SoakReplay(File file, Thread grower) {
        this.file = file;
        this.grower = grower;
    }

    static SoakReplay start(Context context, String fixtureName, int growKb) throws Exception {
        File dir = new File(context.getFilesDir(), "captures");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("无法创建 captures 目录");
        removePreviousReplay(dir);

        String name = "capture-" + System.currentTimeMillis() + ".pcap";
        File file = new File(dir, name);
        byte[] fixture = readAsset(context, "soak-fixtures/" + fixtureName);
        if (fixture.length <= 24) throw new IOException("fixture 太小：" + fixtureName);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(fixture);
            out.getFD().sync();
        }
        // 标记：下次回放开始时只清理自己的文件，不动用户真实采集
        if (!new File(file.getPath() + ".soak").createNewFile()) {
            throw new IOException("无法写回放标记文件");
        }
        byte[] payload = Arrays.copyOfRange(fixture, 24, fixture.length);

        CaptureState state = CaptureVpnService.STATE;
        state.mode = "battle";
        state.phase = "capturing";
        state.message = "浸泡回放中（debug）";
        state.fileId = name;
        state.packets = 0;
        state.bytes = 0;
        state.generation = 0;
        state.savedBytes = file.length();

        Thread grower = new Thread(() -> grow(file, payload, growKb), "roco-soak-grow");
        grower.setDaemon(true);
        grower.start();
        Log.i(TAG, "soak 回放开始：fixture=" + fixtureName + " file=" + name
            + " bytes=" + file.length() + " grow=" + growKb + "KiB/s");
        return new SoakReplay(file, grower);
    }

    String name() {
        return file.getName();
    }

    long bytes() {
        return file.length();
    }

    void stop() {
        running = false;
        grower.interrupt();
        try {
            grower.join(2000);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
        }
        CaptureState state = CaptureVpnService.STATE;
        if ("capturing".equals(state.phase)) state.update("idle", "浸泡回放结束");
        Log.i(TAG, "soak 回放结束：file=" + file.getName() + " bytes=" + file.length());
    }

    private static void grow(File file, byte[] payload, int growKb) {
        long chunk = Math.max(1024L, (long) growKb * 1024L);
        int offset = 0;
        try (FileOutputStream out = new FileOutputStream(file, true)) {
            while (true) {
                Thread.sleep(1000);
                long length = file.length();
                if (length >= MAX_BYTES) continue;
                long remaining = Math.min(chunk, MAX_BYTES - length);
                long written = 0;
                while (written < remaining) {
                    int take = (int) Math.min(payload.length - offset, remaining - written);
                    out.write(payload, offset, take);
                    offset += take;
                    written += take;
                    if (offset >= payload.length) offset = 0;
                }
                out.flush();
                CaptureVpnService.STATE.savedBytes = file.length();
                CaptureVpnService.STATE.packets += 1;
                CaptureVpnService.STATE.bytes += remaining;
            }
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
        } catch (Exception error) {
            Log.w(TAG, "soak 回放写文件失败：" + error);
        }
    }

    private static void removePreviousReplay(File dir) {
        File[] markers = dir.listFiles((d, name) -> name.endsWith(".pcap.soak"));
        if (markers == null) return;
        for (File marker : markers) {
            String capture = marker.getPath().substring(0, marker.getPath().length() - ".soak".length());
            //noinspection ResultOfMethodCallIgnored
            new File(capture).delete();
            //noinspection ResultOfMethodCallIgnored
            marker.delete();
        }
    }

    private static byte[] readAsset(Context context, String path) throws IOException {
        try (InputStream input = context.getAssets().open(path)) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int length;
            while ((length = input.read(buffer)) != -1) output.write(buffer, 0, length);
            return output.toByteArray();
        }
    }
}
