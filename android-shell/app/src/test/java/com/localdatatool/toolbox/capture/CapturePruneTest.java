package com.localdatatool.toolbox.capture;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.*;

/**
 * 采集原包自动清理策略（2026-12-22 修订）：10 个是软上限，开始采集前先清旧文件，降到 9 个再创建。
 * 分层顺序：① 最旧的已导入干净原包（含最新 3 个里已导入的）→ ② 最旧的普通干净原包（保留最新 3 个）
 * → ③ 最旧的 .trimmed 战斗裁剪包（保留最新 3 个）→ ④ 最旧的 .incomplete 中断包（保留最新 3 个）。
 * 直到数量降到 maxFiles - 1 即停；未满 maxFiles 不删任何文件。
 */
public class CapturePruneTest {
    /** 生成 count 个干净原包，索引 0 最新、索引 count-1 最旧（与 CaptureFiles.list() 顺序一致）。 */
    private static List<CapturePrune.Entry> clean(int count) {
        List<CapturePrune.Entry> entries = new ArrayList<>();
        for (int index = 0; index < count; index++) {
            entries.add(new CapturePrune.Entry("capture-" + (count - index) + ".pcap", false, false, false));
        }
        return entries;
    }

    private static List<String> names(List<CapturePrune.Entry> entries, int... indexes) {
        List<String> result = new ArrayList<>();
        for (int index : indexes) result.add(entries.get(index).name);
        return result;
    }

    private static void set(List<CapturePrune.Entry> entries, int index, boolean imported, boolean incomplete, boolean trimmed) {
        entries.set(index, new CapturePrune.Entry(entries.get(index).name, imported, incomplete, trimmed));
    }

    @Test public void underSoftLimitKeepsEverything() {
        assertTrue(CapturePrune.selectForDeletion(clean(9), CapturePrune.MAX_FILES).isEmpty());
    }

    @Test public void atTenDeletesOldestCleanFile() {
        List<CapturePrune.Entry> entries = clean(10);
        // 只删到 9 个，创建新文件后回到 10
        assertEquals(names(entries, 9), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void oldestImportedFileGoesFirst() {
        List<CapturePrune.Entry> entries = clean(10);
        entries.set(9, new CapturePrune.Entry(entries.get(9).name, true, false, false));
        assertEquals(names(entries, 9), CapturePrune.selectForDeletion(entries, 10));

        // 只缺一个：删掉最旧的已导入文件就够，不动更旧的干净文件
        List<CapturePrune.Entry> oneImported = clean(10);
        oneImported.set(8, new CapturePrune.Entry(oneImported.get(8).name, true, false, false));
        assertEquals(names(oneImported, 8), CapturePrune.selectForDeletion(oneImported, 10));
    }

    @Test public void importedFileIsDeletedEvenIfItIsTheNewest() {
        List<CapturePrune.Entry> entries = clean(10);
        entries.set(0, new CapturePrune.Entry(entries.get(0).name, true, false, false));
        assertEquals(names(entries, 0), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void importedOldestFirstThenCleanFiles() {
        List<CapturePrune.Entry> entries = clean(12);
        entries.set(9, new CapturePrune.Entry(entries.get(9).name, true, false, false));
        entries.set(11, new CapturePrune.Entry(entries.get(11).name, true, false, false));
        // 12 个 → 删到 9 个：先两个已导入（最旧 11、再 9），最后删最旧干净文件 10
        assertEquals(names(entries, 11, 9, 10), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void keepsNewestThreeCleanFiles() {
        List<CapturePrune.Entry> entries = clean(12);
        List<String> removed = CapturePrune.selectForDeletion(entries, 10);
        assertEquals(3, removed.size());
        assertFalse(removed.contains(entries.get(0).name));
        assertFalse(removed.contains(entries.get(1).name));
        assertFalse(removed.contains(entries.get(2).name));
    }

    @Test public void deletesOldCleanFileBeforeProtectedOlderFiles() {
        List<CapturePrune.Entry> entries = clean(10);
        set(entries, 9, true, true, false);   // 已导入但中断：不算「已导入干净」，第一层跳过
        set(entries, 8, true, false, true);   // 已导入但裁剪：第一层跳过
        set(entries, 7, false, true, false);  // 中断
        set(entries, 6, false, false, true);  // 裁剪
        // 只有索引 5（最旧的干净文件，且不在最新 3 个里）可删
        assertEquals(names(entries, 5), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void tenTrimmedCapturesStillFreeOneSlot() {
        // AC-CAP-01 ①：最新 3 个普通 + 其余 7 个全 .trimmed
        List<CapturePrune.Entry> entries = clean(10);
        for (int index = 3; index < 10; index++) set(entries, index, false, false, true);
        assertEquals("只删最旧的裁剪包，降到 9 即停", names(entries, 9), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void tenIncompleteCapturesStillFreeOneSlot() {
        // AC-CAP-01 ②：最新 3 个普通 + 其余 7 个全 .incomplete
        List<CapturePrune.Entry> entries = clean(10);
        for (int index = 3; index < 10; index++) set(entries, index, false, true, false);
        assertEquals("只删最旧的中断包，降到 9 即停", names(entries, 9), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void tenAllProtectedCapturesStillFreeOneSlot() {
        // AC-CAP-01 ④：10 个全受保护（最新 3 个也带标记）
        List<CapturePrune.Entry> entries = new ArrayList<>();
        for (int index = 0; index < 10; index++) {
            entries.add(new CapturePrune.Entry("capture-" + (10 - index) + ".pcap", false, true, false));
        }
        assertEquals(names(entries, 9), CapturePrune.selectForDeletion(entries, 10));

        List<CapturePrune.Entry> trimmed = new ArrayList<>();
        for (int index = 0; index < 10; index++) {
            trimmed.add(new CapturePrune.Entry("capture-" + (10 - index) + ".pcap", false, false, true));
        }
        assertEquals(names(trimmed, 9), CapturePrune.selectForDeletion(trimmed, 10));
    }

    @Test public void trimmedGoesBeforeOlderIncomplete() {
        // AC-CAP-01 ③：混合受保护包按层清理 —— 即使最旧的是 .incomplete，也先删最旧的 .trimmed
        List<CapturePrune.Entry> entries = clean(10);
        for (int index = 3; index < 10; index++) set(entries, index, false, true, false); // 旧 7 个全是中断包
        set(entries, 8, false, false, true);
        set(entries, 6, false, false, true);
        // 索引 9、7、5、4、3 是 .incomplete；最旧的 .trimmed 是索引 8（没有更旧的干净包可删）
        assertEquals(names(entries, 8), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void allProtectedMixedDeletesOldestTrimmedOutsideNewestThree() {
        // AC-CAP-02 ③④：全部受保护时先删最旧 .trimmed，最新 3 个不碰
        List<CapturePrune.Entry> entries = new ArrayList<>();
        boolean[] trimmed = {false, true, false, true, false, false, true, true, false, false}; // index 0..9
        for (int index = 0; index < 10; index++) {
            entries.add(new CapturePrune.Entry("capture-" + (10 - index) + ".pcap", false, true, trimmed[index]));
        }
        // 索引 >=3 的 .trimmed 有 3、6、7；最旧的是 7（索引 9、8 是 .incomplete）
        assertEquals(names(entries, 7), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void bothIncompleteAndTrimmedCountsAsTrimmed() {
        // 同时带 .trimmed 与 .incomplete：按最不重要的裁剪包层（③）处理
        List<CapturePrune.Entry> entries = clean(10);
        for (int index = 3; index < 10; index++) set(entries, index, false, true, false);
        set(entries, 8, false, true, true);
        assertEquals(names(entries, 8), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void importedCleanInNewestThreeIsDeletedBeforeOlderProtectedOnes() {
        // 第一层照旧：最新 3 个里已导入的干净原包也可最先删
        List<CapturePrune.Entry> entries = clean(10);
        set(entries, 0, true, false, false);
        set(entries, 1, true, false, false);
        set(entries, 2, true, false, false);
        for (int index = 3; index < 10; index++) set(entries, index, false, true, false);
        assertEquals("最旧的已导入干净包（索引 2）先删，其余 7 个受保护包一个不动", names(entries, 2),
            CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void importedButTrimmedDoesNotJumpTheQueue() {
        // .imported 与 .trimmed/.incomplete 同时存在时不算「已导入干净」，不能借第一层越过更旧的干净包
        List<CapturePrune.Entry> entries = clean(10);
        set(entries, 9, true, false, true);
        assertEquals(names(entries, 8), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void elevenAllIncompleteDeletesTwoToNine() {
        // AC-CAP-01 ⑤：超出上限（11 个）→ 删到 9 个，最新 3 个保留
        List<CapturePrune.Entry> entries = new ArrayList<>();
        for (int index = 0; index < 11; index++) {
            entries.add(new CapturePrune.Entry("capture-" + (11 - index) + ".pcap", false, true, false));
        }
        assertEquals(names(entries, 10, 9), CapturePrune.selectForDeletion(entries, 10));
    }

    @Test public void twelveTrimmedDeletesOldestFirstToNine() {
        List<CapturePrune.Entry> entries = new ArrayList<>();
        for (int index = 0; index < 12; index++) {
            entries.add(new CapturePrune.Entry("capture-" + (12 - index) + ".pcap", false, false, true));
        }
        List<String> removed = CapturePrune.selectForDeletion(entries, 10);
        assertEquals(names(entries, 11, 10, 9), removed);
        for (int index = 0; index < 3; index++) assertFalse(removed.contains(entries.get(index).name));
    }

    @Test public void twelveMixedProtectedDeletesThreeToNine() {
        // AC-CAP-01 ③⑤：12 个混合 → 删到 9；裁剪包层先，且按最旧→较新
        List<CapturePrune.Entry> entries = clean(12);
        set(entries, 11, false, true, false);
        set(entries, 10, false, false, true);
        set(entries, 9, false, false, true);
        set(entries, 8, false, true, false);
        set(entries, 7, false, false, true);
        set(entries, 6, false, true, false);
        for (int index = 3; index <= 5; index++) set(entries, index, false, true, false);
        List<String> removed = CapturePrune.selectForDeletion(entries, 10);
        assertEquals(names(entries, 10, 9, 7), removed);
        assertEquals(3, removed.size());
    }

    @Test public void underTenProtectedOrImportedKeepsEverything() {
        // 未满 10 个一个都不删，即使全部已导入且带中断 / 裁剪标记
        List<CapturePrune.Entry> entries = new ArrayList<>();
        for (int index = 0; index < 9; index++) {
            entries.add(new CapturePrune.Entry("capture-" + (9 - index) + ".pcap", true, true, true));
        }
        assertTrue(CapturePrune.selectForDeletion(entries, 10).isEmpty());
    }

    @Test public void fewerThanNewestThreeNeverDeletedEvenWhenImported() {
        // 极端：只有 2 个文件、都标记已导入也不该触发删除（未到上限）
        List<CapturePrune.Entry> entries = Arrays.asList(
            new CapturePrune.Entry("capture-2.pcap", true, false, false),
            new CapturePrune.Entry("capture-1.pcap", true, false, false));
        assertTrue(CapturePrune.selectForDeletion(entries, 10).isEmpty());
    }
}
