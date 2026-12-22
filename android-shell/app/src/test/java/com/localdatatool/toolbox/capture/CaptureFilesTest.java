package com.localdatatool.toolbox.capture;

import org.junit.Test;
import org.junit.Rule;
import org.junit.rules.TemporaryFolder;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.attribute.PosixFilePermission;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import static org.junit.Assert.*;

public class CaptureFilesTest {
    @Rule public TemporaryFolder temp = new TemporaryFolder();
    @Test public void rejectPathsAndUnknownFiles() throws Exception {
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        for (String id : new String[]{"../x", "capture-1.pcap/../x", "x.pcap", "capture-1.pcap"}) {
            try { files.require(id); fail(id); } catch (IOException expected) { }
        }
    }
    @Test public void interruptedCaptureRemainsVisibleButNotImportable() throws Exception {
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        File file = files.create();
        try (PcapWriter writer = new PcapWriter(file, 1024)) { writer.append(ipv4(), 1000); }
        CaptureFiles recovered = new CaptureFiles(directory);
        assertEquals(1, recovered.list().size());
        assertFalse(recovered.valid(file));
        recovered.complete(file);
        assertTrue(recovered.valid(file));
    }
    @Test public void softLimitPrunesOldestImportedCaptureBeforeCreating() throws Exception {
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        List<File> created = new ArrayList<>();
        for (int i = 0; i < CaptureFiles.MAX_FILES; i++) {
            File file = files.create();
            files.complete(file);
            created.add(file);
        }
        File oldest = created.get(0);
        files.markImported(oldest.getName());
        assertTrue(files.imported(oldest));

        File fresh = files.create();

        assertEquals("清理 + 新建后仍保持 10 个", CaptureFiles.MAX_FILES, files.list().size());
        assertFalse("最旧的已导入原包应被自动删掉", oldest.exists());
        assertFalse("已导入标记应一并清掉", new File(oldest.getPath() + ".imported").exists());
        assertTrue("新文件要正常创建", fresh.exists());
    }

    @Test public void softLimitPrunesOldestIncompleteWhenAllTenAreInterrupted() throws Exception {
        // AC-CAP-01 ②④：10 个全是中断包也要删最旧一个腾位，不再抛「自动清理后仍满」
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        for (int i = 0; i < CaptureFiles.MAX_FILES; i++) files.create(); // 全部带 .incomplete
        List<File> before = files.list(); // 新 → 旧

        File fresh = files.create();

        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertTrue("新文件要正常创建", fresh.exists());
        File oldest = before.get(before.size() - 1);
        assertFalse("最旧的中断包被自动清理", oldest.exists());
        assertFalse("中断标记应一并清掉", new File(oldest.getPath() + ".incomplete").exists());
        for (int i = 0; i < CapturePrune.KEEP_NEWEST; i++) assertTrue("最新 3 个保留", before.get(i).exists());
        for (int i = CapturePrune.KEEP_NEWEST; i < before.size() - 1; i++) assertTrue("只腾出 1 个位置，其余旧包保留", before.get(i).exists());
    }

    @Test public void softLimitPrunesOldestTrimmedWhenNewestAreClean() throws Exception {
        // AC-CAP-01 ①：最新 3 个普通 + 其余 7 个全 .trimmed
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        for (int i = 0; i < CaptureFiles.MAX_FILES; i++) {
            File file = files.create();
            files.complete(file);
        }
        List<File> before = files.list(); // 新 → 旧；旧 7 个标记为裁剪包
        for (int i = CapturePrune.KEEP_NEWEST; i < before.size(); i++) CaptureFiles.markTrimmed(before.get(i));

        File fresh = files.create();

        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertTrue("新文件要正常创建", fresh.exists());
        File oldest = before.get(before.size() - 1);
        assertFalse("最旧的裁剪包被自动清理", oldest.exists());
        assertFalse("裁剪标记应一并清掉", new File(oldest.getPath() + ".trimmed").exists());
        for (int i = 0; i < CapturePrune.KEEP_NEWEST; i++) assertTrue("最新 3 个保留", before.get(i).exists());
        for (int i = CapturePrune.KEEP_NEWEST; i < before.size() - 1; i++) assertTrue("其余旧裁剪包保留", before.get(i).exists());
    }

    @Test public void softLimitPrunesOldestImportedBeforeOlderProtectedCaptures() throws Exception {
        // AC-CAP-01 ③ + AC-CAP-02 ①：已导入的干净原包仍最先删，即使它比几个受保护旧包新
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        List<File> created = new ArrayList<>();
        for (int i = 0; i < CaptureFiles.MAX_FILES; i++) {
            File file = files.create();
            files.complete(file);
            created.add(file);
        }
        // created[0..6] 是旧 7 个，created[7..9] 是最新 3 个
        for (int i = 0; i < 6; i++) writeMarker(created.get(i).getPath() + ".incomplete");
        files.markImported(created.get(6).getName()); // 旧 7 个里最新的是「已导入干净」

        File fresh = files.create();

        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertTrue(fresh.exists());
        assertFalse("第一层：已导入干净原包最先删", created.get(6).exists());
        assertFalse("已导入标记一并清掉", new File(created.get(6).getPath() + ".imported").exists());
        for (int i = 0; i < 6; i++) assertTrue("更旧的中断包第一层不动", created.get(i).exists());
        for (int i = 7; i < 10; i++) assertTrue("最新 3 个不动", created.get(i).exists());
    }

    @Test public void softLimitPrunesTrimmedBeforeOlderIncomplete() throws Exception {
        // AC-CAP-01 ③：混合受保护包按层清理 —— 最旧的裁剪包先于更旧的中断包
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        // ordinal 1 最旧 … 10 最新；最新 3 个（8..10）干净，其余混合
        for (int ordinal = 1; ordinal <= 7; ordinal++) {
            boolean trimmed = ordinal == 3 || ordinal == 5;
            fixture(files, directory, ordinal, false, !trimmed, trimmed);
        }
        for (int ordinal = 8; ordinal <= 10; ordinal++) fixture(files, directory, ordinal, false, false, false);
        File oldestTrimmed = new File(directory, fixtureName(3));

        File fresh = files.create();

        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertTrue(fresh.exists());
        assertFalse("最旧的裁剪包（ordinal 3）先于更旧的中断包（ordinal 1、2）被删", oldestTrimmed.exists());
        assertFalse(new File(oldestTrimmed.getPath() + ".trimmed").exists());
        assertTrue("更旧的中断包保留", new File(directory, fixtureName(1)).exists());
        assertTrue("更旧的中断包保留", new File(directory, fixtureName(2)).exists());
        assertTrue("另一个裁剪包（ordinal 5）保留", new File(directory, fixtureName(5)).exists());
        for (int ordinal = 8; ordinal <= 10; ordinal++) assertTrue("最新 3 个保留", new File(directory, fixtureName(ordinal)).exists());
    }

    @Test public void softLimitPrunesMixedAllProtectedDirectory() throws Exception {
        // AC-CAP-01 ④：10 个全部受保护（最新 3 个也带标记），先删最旧的 `.trimmed`；同时带两标记按裁剪层算
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        int[] kind = {0, 2, 1, 0, 2, 0, 1, 2, 0, 1}; // ordinal 1..10: 0=incomplete, 1=trimmed, 2=both
        for (int ordinal = 1; ordinal <= 10; ordinal++) {
            int k = kind[ordinal - 1];
            fixture(files, directory, ordinal, false, k != 1, k != 0);
        }

        File fresh = files.create();

        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertTrue(fresh.exists());
        assertFalse("同时带 trimmed+incomplete 的 ordinal 2 按裁剪层先删", new File(directory, fixtureName(2)).exists());
        assertFalse(new File(directory, fixtureName(2) + ".trimmed").exists());
        assertFalse(new File(directory, fixtureName(2) + ".incomplete").exists());
        assertTrue("更旧但只是中断的 ordinal 1 保留", new File(directory, fixtureName(1)).exists());
        for (int ordinal = 8; ordinal <= 10; ordinal++) assertTrue("最新 3 个保留", new File(directory, fixtureName(ordinal)).exists());
    }

    @Test public void overSoftLimitPrunesTwelveToNineThenCreatesBackToTen() throws Exception {
        // AC-CAP-01 ⑤：12 个全中断 → 删到 9 再新建回 10，最新 3 个保留
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        for (int ordinal = 1; ordinal <= 12; ordinal++) fixture(files, directory, ordinal, false, true, false);
        assertEquals(12, files.list().size());

        File fresh = files.create();

        assertEquals("12 → 删到 9 → 新建回到 10", CaptureFiles.MAX_FILES, files.list().size());
        assertTrue(fresh.exists());
        for (int ordinal = 1; ordinal <= 3; ordinal++) {
            assertFalse("最旧的 3 个中断包被清理", new File(directory, fixtureName(ordinal)).exists());
            assertFalse("对应中断标记一并清掉", new File(directory, fixtureName(ordinal) + ".incomplete").exists());
        }
        for (int ordinal = 4; ordinal <= 12; ordinal++) assertTrue("只清 3 个，其余保留", new File(directory, fixtureName(ordinal)).exists());
    }

    @Test public void overSoftLimitPrunesElevenToNineThenCreatesBackToTen() throws Exception {
        // AC-CAP-01 ⑤：11 个全裁剪 → 删到 9 再新建回 10
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        for (int ordinal = 1; ordinal <= 11; ordinal++) fixture(files, directory, ordinal, false, false, true);

        File fresh = files.create();

        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertTrue(fresh.exists());
        assertFalse(new File(directory, fixtureName(1)).exists());
        assertFalse(new File(directory, fixtureName(2)).exists());
        assertFalse(new File(directory, fixtureName(1) + ".trimmed").exists());
        assertFalse(new File(directory, fixtureName(2) + ".trimmed").exists());
        assertTrue(new File(directory, fixtureName(3)).exists());
        for (int ordinal = 9; ordinal <= 11; ordinal++) assertTrue("最新 3 个保留", new File(directory, fixtureName(ordinal)).exists());
    }

    @Test public void pruneRemovesEveryMarkerOfDeletedCapture() throws Exception {
        // AC-CAP-02 / R2：删除时 .incomplete / .trimmed / .imported 三个标记一并清掉
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        for (int ordinal = 1; ordinal <= 10; ordinal++) {
            boolean oldest = ordinal == 1;
            fixture(files, directory, ordinal, oldest, true, oldest); // 全部中断；最旧的还带 trimmed + imported
        }

        List<String> removed = files.prune();

        assertEquals(List.of(fixtureName(1)), removed);
        assertEquals(9, files.list().size());
        File gone = new File(directory, fixtureName(1));
        assertFalse(gone.exists());
        assertFalse(new File(gone.getPath() + ".incomplete").exists());
        assertFalse(new File(gone.getPath() + ".trimmed").exists());
        assertFalse(new File(gone.getPath() + ".imported").exists());
        assertTrue("其余带标记的旧包不受影响", new File(directory, fixtureName(2) + ".incomplete").exists());
    }

    @Test public void underSoftLimitNeverPrunesProtectedOrImportedCaptures() throws Exception {
        // AC-CAP-02：未满 10 个一个都不删（即使全部已导入且带中断 / 裁剪标记）
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        for (int ordinal = 1; ordinal <= 9; ordinal++) fixture(files, directory, ordinal, true, true, true);

        assertTrue(files.prune().isEmpty());
        assertEquals(9, files.list().size());
        for (int ordinal = 1; ordinal <= 9; ordinal++) {
            assertTrue(new File(directory, fixtureName(ordinal)).exists());
            assertTrue(new File(directory, fixtureName(ordinal) + ".imported").exists());
        }

        File fresh = files.create(); // 未满 10：不清理，直接新建到 10
        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertTrue(fresh.exists());
    }

    @Test public void listKeepsNewestToOldestOrder() throws Exception {
        // AC-CAP-03：list() 仍按文件名新 → 旧
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        for (int ordinal : new int[]{4, 1, 10, 7}) fixture(files, directory, ordinal, false, false, false);
        assertEquals(List.of(fixtureName(10), fixtureName(7), fixtureName(4), fixtureName(1)), namesOf(files.list()));
    }

    @Test public void failedDeletionStillThrowsAndDoesNotCreateNewCapture() throws Exception {
        // AC-CAP-03：真实删除失败仍抛错、不清空、不假成功、不新建文件
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        for (int ordinal = 1; ordinal <= 10; ordinal++) {
            boolean oldest = ordinal == 1;
            fixture(files, directory, ordinal, false, !oldest, oldest); // 最旧的是 trimmed，其余是 incomplete
        }
        File oldest = new File(directory, fixtureName(1));
        List<String> before = namesOf(files.list());
        boolean windows = File.separatorChar == '\\';
        java.nio.file.Path directoryPath = directory.toPath();
        FileInputStream openHandle = null;
        Set<PosixFilePermission> directoryPermissions = null;
        if (windows) {
            // Windows 下打开的 FileInputStream 默认不允许删除同名文件
            openHandle = new FileInputStream(oldest);
        } else {
            directoryPermissions = new HashSet<>(java.nio.file.Files.getPosixFilePermissions(directoryPath));
            Set<PosixFilePermission> readOnly = new HashSet<>(directoryPermissions);
            readOnly.remove(PosixFilePermission.OWNER_WRITE);
            readOnly.remove(PosixFilePermission.GROUP_WRITE);
            readOnly.remove(PosixFilePermission.OTHERS_WRITE);
            java.nio.file.Files.setPosixFilePermissions(directoryPath, readOnly);
        }
        try {
            files.create();
            fail("删除失败时必须抛错，不能假成功");
        } catch (IOException expected) {
            assertTrue("应是真实删除异常：" + expected.getMessage(), expected.getMessage().contains("删除文件失败"));
        } finally {
            if (openHandle != null) openHandle.close();
            if (!windows) java.nio.file.Files.setPosixFilePermissions(directoryPath, directoryPermissions);
        }
        assertEquals("删除失败时目录保持原样、不新建文件", before, namesOf(files.list()));
    }

    @Test public void markerCleanupFailureIsReportedInsteadOfClaimingPruned() throws Exception {
        // AC-CAP-02 / R2：原包删了但标记清不掉时仍要报错（不能返回「已清理」留下残标记）
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        for (int ordinal = 1; ordinal <= 10; ordinal++) {
            fixture(files, directory, ordinal, false, true, false); // 全部中断
        }
        // 用一个非空目录当最旧包的 .trimmed 标记：exists()=true（按裁剪包清理）但 delete() 必失败
        File trappedMarker = new File(directory, fixtureName(1) + ".trimmed");
        assertTrue(trappedMarker.mkdir());
        File inside = new File(trappedMarker, "keep");
        assertTrue(inside.createNewFile());
        try {
            files.prune();
            fail("标记清理失败时必须报错，不能返回成功");
        } catch (IOException expected) {
            assertTrue(expected.getMessage(), expected.getMessage().contains("裁剪标记未能清理"));
        }
        assertFalse("原包文件本身已删除", new File(directory, fixtureName(1)).exists());
        assertEquals("只删了 1 个，剩余 9 个", 9, files.list().size());
        // 清理测试用的目录占位，便于 TemporaryFolder 回收
        assertTrue(inside.delete());
        assertTrue(trappedMarker.delete());
    }

    @Test public void softLimitDeletesOldCleanCaptureButKeepsNewestThree() throws Exception {
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        List<File> created = new ArrayList<>();
        for (int i = 0; i < CaptureFiles.MAX_FILES; i++) {
            File file = files.create();
            files.complete(file);
            created.add(file);
        }
        List<File> before = files.list(); // 新 → 旧
        files.create();
        assertEquals(CaptureFiles.MAX_FILES, files.list().size());
        assertFalse("最旧的干净原包被清理", before.get(9).exists());
        for (int i = 0; i < CapturePrune.KEEP_NEWEST; i++) {
            assertTrue("最新 3 个永远保留", before.get(i).exists());
        }
    }

    @Test public void importedMarkerSurvivesReloadAndDeleteRemovesIt() throws Exception {
        File directory = temp.newFolder();
        CaptureFiles files = new CaptureFiles(directory);
        File file = files.create();
        files.complete(file);
        files.markImported(file.getName());
        assertTrue(new CaptureFiles(directory).imported(file));
        files.delete(file.getName());
        assertFalse(new File(file.getPath() + ".imported").exists());
    }

    @Test public void pruneReturnsDeletedNamesAndStopsAtSoftLimit() throws Exception {
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        for (int i = 0; i < CaptureFiles.MAX_FILES; i++) {
            File file = files.create();
            files.complete(file);
            if (i < 2) files.markImported(file.getName());
        }
        List<String> removed = files.prune();
        assertEquals(CaptureFiles.MAX_FILES - 1, files.list().size());
        assertEquals(1, removed.size());
        assertTrue(files.list().stream().noneMatch((file) -> file.getName().equals(removed.get(0))));
    }
    @Test public void pcapLimitNeverWritesHalfARecord() throws Exception {
        File file = temp.newFile();
        try (PcapWriter writer = new PcapWriter(file, 70)) {
            assertTrue(writer.append(ipv4(), 1000));
            assertFalse(writer.append(ipv4(), 1001));
        }
        assertEquals(68, file.length()); // 24 + 16 + Ethernet14 + IP14
    }
    @Test public void battleModeTrimsToRecentRecordsOnLimit() throws Exception {
        File file = temp.newFile();
        byte[] ip = new byte[1000];
        ip[0] = 0x45;
        long time = 1000;
        try (PcapWriter writer = new PcapWriter(file, CaptureFiles.MAX_BYTES, true)) {
            assertEquals("新文件代次从 0 开始", 0, writer.generation());
            // 每条记录 16 + 1000 + 14 = 1030 字节，8300 条约 8.5MiB
            for (int index = 0; index < 8300; index++) assertTrue(writer.append(ip, time++));
            long before = writer.flushSnapshot();
            long after = writer.trimIfNeeded();
            assertEquals(file.length(), after);
            assertTrue("trim 后应明显变小", after < before);
            assertTrue("只保留最近一段", after <= PcapWriter.TRIM_KEEP_BYTES + 1030 + 24);
            assertTrue(after > 24);
            assertEquals("裁剪成功要换一代，网页据此整份重读", 1, writer.generation());
            assertPcapRecords(file);
            assertTrue(new File(file.getPath() + ".trimmed").isFile());
            // 裁剪后仍能继续追加，且还是合法 pcap
            assertTrue(writer.append(ip, time));
            // 没到阈值再调一次不能凭空换代
            writer.trimIfNeeded();
            assertEquals(1, writer.generation());
        }
        assertPcapRecords(file);
    }
    @Test public void trimmedMarkerBlocksImportAndIsDeletedWithFile() throws Exception {
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        File file = files.create();
        try (PcapWriter writer = new PcapWriter(file, 1024)) { writer.append(ipv4(), 1000); }
        files.complete(file);
        assertFalse(files.trimmed(file));
        CaptureFiles.markTrimmed(file);
        assertTrue(files.trimmed(file));
        files.delete(file.getName());
        assertFalse(new File(file.getPath() + ".trimmed").exists());
    }
    /** 从文件头按记录头逐条验证长度，最后一条必须正好结束在文件末尾。 */
    private static void assertPcapRecords(File file) throws Exception {
        try (java.io.RandomAccessFile source = new java.io.RandomAccessFile(file, "r")) {
            long length = source.length();
            byte[] header = new byte[16];
            long offset = 24;
            int records = 0;
            while (offset + 16 <= length) {
                source.seek(offset);
                source.readFully(header);
                long captured = (header[8] & 0xffL) | ((header[9] & 0xffL) << 8)
                    | ((header[10] & 0xffL) << 16) | ((header[11] & 0xffL) << 24);
                long next = offset + 16 + captured;
                assertTrue("记录不能越界", next <= length);
                offset = next;
                records++;
            }
            assertEquals("文件必须结束在记录边界", length, offset);
            assertTrue(records > 0);
        }
    }
    @Test public void deletingFileAlsoRemovesInterruptionMarker() throws Exception {
        CaptureFiles files = new CaptureFiles(temp.newFolder());
        File file = files.create();
        files.delete(file.getName());
        assertEquals(0, files.list().size());
        assertFalse(new File(file + ".incomplete").exists());
    }
    @Test public void symbolicLinksCannotEscapeCaptureDirectory() throws Exception {
        File root = temp.newFolder();
        File external = temp.newFile();
        try {
            java.nio.file.Files.createSymbolicLink(new File(root, "capture-1.pcap").toPath(), external.toPath());
        } catch (UnsupportedOperationException | IOException denied) { return; }
        try { new CaptureFiles(root).require("capture-1.pcap"); fail("escaped"); }
        catch (IOException expected) { }
    }
    /** 等长 13 位数字文件名：字典序与数值序一致，且比 create() 的 currentTimeMillis 小（新文件仍排最新）。 */
    private static String fixtureName(int ordinal) {
        return String.format("capture-%013d.pcap", 1000000000000L + ordinal);
    }
    private static File fixture(CaptureFiles files, File directory, int ordinal, boolean imported, boolean incomplete, boolean trimmed) throws Exception {
        File file = new File(directory, fixtureName(ordinal));
        assertTrue("fixture create " + file, file.createNewFile());
        try (FileOutputStream out = new FileOutputStream(file)) { out.write(new byte[32]); }
        if (incomplete) writeMarker(file.getPath() + ".incomplete");
        if (trimmed) writeMarker(file.getPath() + ".trimmed");
        if (imported) files.markImported(file.getName());
        return file;
    }
    private static void writeMarker(String path) throws IOException {
        try (FileOutputStream out = new FileOutputStream(path)) { out.write(1); }
    }
    private static List<String> namesOf(List<File> files) {
        List<String> names = new ArrayList<>();
        for (File file : files) names.add(file.getName());
        return names;
    }
    private static byte[] ipv4() { byte[] ip = new byte[14]; ip[0] = 0x45; return ip; }
}
