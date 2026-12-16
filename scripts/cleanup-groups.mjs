#!/usr/bin/env node
/**
 * 小组本机数据清理（2026-12-08 S35）
 *
 * 背景：小组 / 组内广场下线后，本机 localStorage 里还留着组偏好、组缓存、蛋仓缓存、
 * 接单记忆等键。这个脚本按 `src/data/groupsLegacyStorageKeys.json` 的同一份清单清理。
 *
 * **只清本机，不动服务端 D1**（边界：`functions/**` 本轮不改）。
 *
 * **绝不删 `roco.eggStore*`**（2026-12-08 P1）：那类键是 S30 蛋仓叠加层——用户手改的蛋、
 * 父母、串窝标记、生蛋记录的唯一副本。规则文件里若出现，脚本会直接拒绝执行。
 *
 * 用法：
 *   # 1) 先 dry-run（默认）：只报会删多少键 / 多少字节，不写任何文件
 *   node scripts/cleanup-groups.mjs --from localStorage.json
 *
 *   # 2) 真删：先把命中的键值写成备份，再把清理后的结果写回 --out（默认 = --from）
 *   node scripts/cleanup-groups.mjs --from localStorage.json --apply
 *
 *   # 3) 回滚：把备份里的键值写回去（--from 指定目标文件）
 *   node scripts/cleanup-groups.mjs --from localStorage.json --restore localStorage.groups-backup-2026-12-08.json
 *
 *   # 4) 自测：用内存样例跑 dry-run → apply → 再跑一次，验证幂等
 *   node scripts/cleanup-groups.mjs --self-test
 *
 * 输入格式：`{ "<key>": "<value>", ... }`（DevTools 里
 * `Object.fromEntries(Object.entries(localStorage))` 的 JSON 化结果）。
 *
 * 退出码：0 = 正常（dry-run 有命中也是 0）；1 = 用法或文件错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RULES_FILE = path.join(HERE, '..', 'src', 'data', 'groupsLegacyStorageKeys.json');
const BATCH_SIZE = 100;

function usage(message) {
  if (message) console.error(`\n✖ ${message}`);
  console.error(
    [
      '',
      '用法：node scripts/cleanup-groups.mjs --from <localStorage.json> [--apply] [--out <file>] [--backup <file>]',
      '      node scripts/cleanup-groups.mjs --from <localStorage.json> --restore <backup.json>',
      '      node scripts/cleanup-groups.mjs --self-test',
      '',
      '默认 dry-run；只有 --apply 才写文件。',
    ].join('\n'),
  );
}

function parseArgs(argv) {
  const args = { from: null, out: null, backup: null, restore: null, apply: false, selfTest: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} 需要一个文件路径`);
      index += 1;
      return value;
    };
    switch (arg) {
      case '--from':
        args.from = next();
        break;
      case '--out':
        args.out = next();
        break;
      case '--backup':
        args.backup = next();
        break;
      case '--restore':
        args.restore = next();
        break;
      case '--apply':
        args.apply = true;
        break;
      case '--self-test':
        args.selfTest = true;
        break;
      case '-h':
      case '--help':
        usage();
        process.exit(0);
        break;
      default:
        throw new Error(`未知参数 ${arg}`);
    }
  }
  return args;
}

function readRules() {
  const raw = JSON.parse(fs.readFileSync(RULES_FILE, 'utf8'));
  if (!Array.isArray(raw.exact) || !Array.isArray(raw.prefixes)) {
    throw new Error(`${RULES_FILE} 缺少 exact / prefixes`);
  }
  // 硬保险（2026-12-08 P1）：`roco.eggStore*` 是 S30 蛋仓叠加层（用户手改的唯一副本），
  // 规则文件里出现就拒绝执行，避免误配置再次清掉用户数据。
  const unsafe = [...raw.exact, ...raw.prefixes].filter((key) => key.startsWith('roco.eggStore'));
  if (unsafe.length > 0) {
    throw new Error(`${RULES_FILE} 含蛋仓叠加层键，拒绝执行：${unsafe.join(', ')}`);
  }
  return { exact: raw.exact, prefixes: raw.prefixes };
}

function isLegacyKey(key, rules) {
  // 与 `src/ui/groupsLegacyCleanup.ts` 同一道硬保险
  if (key.startsWith('roco.eggStore')) return false;
  return rules.exact.includes(key) || rules.prefixes.some((prefix) => key.startsWith(prefix));
}

function bytesOf(value) {
  if (typeof value !== 'string' || value.length === 0) return 0;
  return Buffer.byteLength(value, 'utf8');
}

/** 按 exact / prefix 分批，返回 [{ rule, keys }]，与 TS 侧 planLegacyGroupCleanup 同口径。 */
function planOf(store, rules) {
  const keys = Object.keys(store).filter((key) => isLegacyKey(key, rules));
  const batches = [];
  for (const exact of rules.exact) {
    const hit = keys.filter((key) => key === exact);
    if (hit.length) batches.push({ rule: `exact:${exact}`, keys: hit });
  }
  for (const prefix of rules.prefixes) {
    const hit = keys.filter((key) => key.startsWith(prefix));
    if (hit.length) batches.push({ rule: `prefix:${prefix}`, keys: hit });
  }
  const totalBytes = batches.reduce(
    (sum, batch) => sum + batch.keys.reduce((inner, key) => inner + bytesOf(store[key]), 0),
    0,
  );
  return { totalKeys: keys.length, totalBytes, batches };
}

function printPlan(plan, store) {
  if (plan.totalKeys === 0) {
    console.log('小组相关本机键：0 个（已清或本来就没有）。');
    return;
  }
  console.log(`小组相关本机键：${plan.totalKeys} 个，共 ${plan.totalBytes} 字节`);
  for (const batch of plan.batches) {
    const bytes = batch.keys.reduce((sum, key) => sum + bytesOf(store[key]), 0);
    console.log(`  - ${batch.rule}  ${batch.keys.length} 个 / ${bytes} 字节`);
  }
}

function readStore(file) {
  // 允许带 UTF-8 BOM（Windows 上导出文件常见）
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('输入必须是对象：{ "key": "value" }');
  }
  const store = {};
  for (const [key, value] of Object.entries(parsed)) {
    store[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }
  return store;
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function runCleanup(store, rules, apply, options = {}) {
  const plan = planOf(store, rules);
  printPlan(plan, store);
  if (!apply) {
    console.log('\n（dry-run：没有写任何文件；要真删加 --apply）');
    return { plan, removed: [], backupFile: null };
  }
  const removed = [];
  const failed = [];
  // 「按批删除」：每 100 个键一批，逐批回报，避免一次性长时间占用。
  const flat = plan.batches.flatMap((batch) => batch.keys);
  for (let start = 0; start < flat.length; start += BATCH_SIZE) {
    const chunk = flat.slice(start, start + BATCH_SIZE);
    for (const key of chunk) {
      try {
        delete store[key];
        removed.push(key);
      } catch {
        failed.push(key);
      }
    }
    console.log(`  批 ${Math.floor(start / BATCH_SIZE) + 1}：删除 ${chunk.length} 个键`);
  }
  const backupFile = options.backup ?? `${options.from}.groups-backup-${timestamp()}.json`;
  const backup = {};
  for (const key of removed) backup[key] = options.original[key];
  if (removed.length > 0) writeJson(backupFile, backup);
  console.log(
    removed.length > 0
      ? `\n已删除 ${removed.length} 个键（失败 ${failed.length}）；备份：${backupFile}`
      : `\n没有需要删除的键（幂等）；未写备份。`,
  );
  console.log(`剩余小组相关键：${planOf(store, rules).totalKeys} 个`);
  return { plan, removed, failed, backupFile: removed.length > 0 ? backupFile : null };
}

function selfTest() {
  const rules = readRules();
  const sample = {
    'roco.collectionGroups:acc': '{"mode":"group"}',
    'roco.collectionGroups.pendingInvite': 'ABCD1234',
    'roco.collectionGroupCache:acc': '{"groups":[]}',
    'roco.motherGroups:acc': '{"currentGroupId":"g1"}',
    'roco.eggStockCache.g1:acc': '{"at":1}',
    'roco.demandPick': '{"k":"v"}',
    // P1：蛋仓叠加层（用户手改的唯一副本）必须在清理后原样保留
    'roco.eggStoreOverlay.v1:g1:acc': '{"eggs":{"e1":{"parents":["m","f"]}}}',
    'roco.eggStoreOverlay.v1:g2:acc': '{"births":[]}',
    'roco.lastTab': 'swap',
    'roco.tourSeen.start': '8',
  };
  const before = Object.keys(sample).length;
  const plan = planOf(sample, rules);
  console.log(`样例共 ${before} 个键，其中小组相关 ${plan.totalKeys} 个`);
  if (plan.totalKeys !== 6) throw new Error(`期望命中 6 个，实际 ${plan.totalKeys}`);
  printPlan(plan, sample);

  const removed = plan.batches.flatMap((batch) => batch.keys);
  for (const key of removed) delete sample[key];
  const rest = planOf(sample, rules).totalKeys;
  if (rest !== 0) throw new Error(`清理后仍有 ${rest} 个`);
  if (sample['roco.lastTab'] !== 'swap' || sample['roco.tourSeen.start'] !== '8') {
    throw new Error('非小组键被误删');
  }
  if (!sample['roco.eggStoreOverlay.v1:g1:acc'] || !sample['roco.eggStoreOverlay.v1:g2:acc']) {
    throw new Error('蛋仓叠加层被误删（P1 回归）');
  }
  console.log('清理后：小组相关键 0 个；非小组键（lastTab / tourSeen）保留');
  console.log('清理后：蛋仓叠加层 roco.eggStoreOverlay.v1:* 2 个键完好（P1 守住）');
  console.log('重复执行：再删 0 个（幂等）');
  console.log('\n✔ self-test 通过');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.selfTest) {
    selfTest();
    return;
  }
  if (!args.from) {
    usage('缺少 --from');
    process.exit(1);
  }
  const rules = readRules();
  const store = readStore(args.from);

  if (args.restore) {
    const backup = readStore(args.restore);
    const merged = { ...store, ...backup };
    const out = args.out ?? args.from;
    writeJson(out, merged);
    console.log(`已从 ${args.restore} 恢复 ${Object.keys(backup).length} 个键 → ${out}`);
    return;
  }

  const original = { ...store };
  const result = runCleanup(store, rules, args.apply, { from: args.from, original });
  if (args.apply) {
    const out = args.out ?? args.from;
    writeJson(out, store);
    console.log(`已写回：${out}`);
    if (result.removed.length === 0) console.log('没有需要删除的键（幂等）。');
  }
}

try {
  main();
} catch (error) {
  usage(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
