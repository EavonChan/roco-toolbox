package com.localdatatool.toolbox.capture;

import java.io.IOException;

/**
 * 一次抓包读取的 {@code [from, total)} 与代次收口（2026-12-02）。
 *
 * <p>与 {@link CaptureController#intercept} 同口径：实时快照（live）的长度 / 代次都按
 * <b>响应这一刻</b>算 —— grant 发出后文件可能刚被裁剪过，套用旧长度会把新一代文件从旧位置
 * 截断（2026-11-28 H01）；静态导入快照按 grant 的长度读，代次固定 0。</p>
 *
 * <p>纯逻辑，不碰文件 / 网络，单测覆盖「负偏移、越界、裁剪后收口、代次透传」。</p>
 */
final class CaptureReadRange {

    /** 起始偏移（已校验 0 ≤ from ≤ total）。 */
    final long from;
    /** 本次可读到的末尾（≤ grant 长度，且 ≤ 当前文件长度）。 */
    final long total;
    /** 裁剪代次；静态导入快照固定 0，实时快照透传 CaptureState.generation。 */
    final long generation;

    private CaptureReadRange(long from, long total, long generation) {
        this.from = from;
        this.total = total;
        this.generation = generation;
    }

    /**
     * @param from       网页要的起始偏移（{@code ?from=N}，解析失败时为 0）
     * @param limit      grant 颁发时的长度
     * @param live       true = 实时快照（每次响应重算长度 / 代次）
     * @param savedBytes CaptureState.savedBytes（实时快照已落盘的字节数）
     * @param fileLength 当前文件真实长度（裁剪可能让它变小）
     * @param generation CaptureState.generation
     */
    static CaptureReadRange resolve(
        long from, long limit, boolean live, long savedBytes, long fileLength, long generation
    ) throws IOException {
        long total = limit;
        long actualGeneration = 0;
        if (live) {
            total = Math.min(limit, Math.min(savedBytes, fileLength));
            actualGeneration = generation;
        }
        if (from < 0 || from > total) throw new IOException("invalid capture range");
        return new CaptureReadRange(from, total, actualGeneration);
    }
}
