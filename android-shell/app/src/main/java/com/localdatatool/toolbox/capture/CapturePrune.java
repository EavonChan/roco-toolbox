package com.localdatatool.toolbox.capture;

import java.util.ArrayList;
import java.util.List;

/**
 * 采集原包自动清理策略（2026-12-04，2026-12-22 扩展分层；纯函数，壳侧可单测）。
 *
 * <p>10 个文件是软上限：开始采集时先按本策略清理，再创建新文件，避免用户在满 10 个时被卡住。</p>
 *
 * <p>规则（按层清理，直到数量降到 {@code maxFiles - 1} 即停，一次只腾出创建新包所需的位置）：</p>
 * <ol>
 *   <li>最旧的已导入干净原包（{@code .imported}，且非中断/裁剪）先删，含最新 3 个里已导入的包；</li>
 *   <li>不够再删最旧的普通干净原包，但保留最新 3 个；</li>
 *   <li>仍不够删最旧的 {@code .trimmed}（战斗裁剪，不能完整导入）原包，同样不碰最新 3 个；</li>
 *   <li>仍不够删最旧的 {@code .incomplete}（中断）原包，同样不碰最新 3 个；</li>
 *   <li>未满 {@code maxFiles} 不删任何文件；超过上限（11/12 个）时同样按层清理到 {@code maxFiles - 1}。</li>
 * </ol>
 *
 * <p>同时带 {@code .trimmed} 与 {@code .incomplete} 的原包归入第 3 层（裁剪包）。</p>
 */
public final class CapturePrune {
    /** 原包数量软上限：开始采集时先清理，再创建。 */
    public static final int MAX_FILES = 10;
    /** 自动清理时保留的最新文件数（第 1 层已导入的除外）。 */
    public static final int KEEP_NEWEST = 3;

    private CapturePrune() {}

    /** 一个原包的清理相关状态。 */
    public static final class Entry {
        public final String name;
        public final boolean imported;
        public final boolean incomplete;
        public final boolean trimmed;

        public Entry(String name, boolean imported, boolean incomplete, boolean trimmed) {
            this.name = name;
            this.imported = imported;
            this.incomplete = incomplete;
            this.trimmed = trimmed;
        }
    }

    /**
     * @param entries 按文件名从新到旧排列（与 {@link CaptureFiles#list()} 一致）
     * @param maxFiles 数量软上限
     * @return 应删除的文件名（按删除顺序：同一层内最旧的在前）
     */
    public static List<String> selectForDeletion(List<Entry> entries, int maxFiles) {
        List<String> removed = new ArrayList<>();
        if (entries == null || entries.size() < maxFiles) return removed;
        boolean[] deleted = new boolean[entries.size()];
        int remaining = entries.size();
        // 1) 已导入的干净原包最先删（从头到尾都是「从新到旧」，所以从尾部往前扫）。
        //    已导入说明数据已进工具箱，原包可丢；这里照旧包含最新 3 个里已导入的干净原包。
        for (int index = entries.size() - 1; index >= 0 && remaining >= maxFiles; index--) {
            Entry entry = entries.get(index);
            if (!entry.imported || entry.incomplete || entry.trimmed) continue;
            removed.add(entry.name);
            deleted[index] = true;
            remaining--;
        }
        // 2) 还不够就删最旧的普通干净原包，但保留最新 3 个。
        for (int index = entries.size() - 1; index >= KEEP_NEWEST && remaining >= maxFiles; index--) {
            if (deleted[index]) continue;
            Entry entry = entries.get(index);
            if (entry.incomplete || entry.trimmed) continue;
            removed.add(entry.name);
            deleted[index] = true;
            remaining--;
        }
        // 3) 还不够就删最旧的战斗裁剪包（.trimmed）：不能完整导入，最不重要；不碰最新 3 个。
        for (int index = entries.size() - 1; index >= KEEP_NEWEST && remaining >= maxFiles; index--) {
            if (deleted[index]) continue;
            Entry entry = entries.get(index);
            if (!entry.trimmed) continue;
            removed.add(entry.name);
            deleted[index] = true;
            remaining--;
        }
        // 4) 还不够才删最旧的中断包（.incomplete）；不碰最新 3 个。
        for (int index = entries.size() - 1; index >= KEEP_NEWEST && remaining >= maxFiles; index--) {
            if (deleted[index]) continue;
            Entry entry = entries.get(index);
            if (!entry.incomplete) continue;
            removed.add(entry.name);
            deleted[index] = true;
            remaining--;
        }
        return removed;
    }
}
