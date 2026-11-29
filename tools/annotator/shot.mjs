/**
 * 标注截图：读导出的标注 JSON，逐条打开页面、定位元素、截局部图。
 *
 * 用法：
 *   node tools/annotator/shot.mjs <roco-annotations.json> [--out docs/preview/annotator/shots]
 *
 * 背景：浏览器内拿不到「干净的局部截图」（html2canvas 要额外依赖、跨域图片还会糊），
 * 所以把截图放在 agent 侧用 Playwright 做：只要标注里有 selector / rect / route，就能还原。
 */
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, basename } from 'node:path';

const [jsonPath, ...rest] = process.argv.slice(2);
if (!jsonPath) {
  console.error('用法：node tools/annotator/shot.mjs <roco-annotations.json> [--out 目录]');
  process.exit(1);
}
const outIdx = rest.indexOf('--out');
const outDir = outIdx >= 0 ? rest[outIdx + 1] : 'docs/preview/annotator/shots';
mkdirSync(outDir, { recursive: true });

const payload = JSON.parse(readFileSync(jsonPath, 'utf8'));
const items = Array.isArray(payload.items) ? payload.items : [];
const base = payload.origin || 'http://localhost:5174';
console.log(`标注 ${items.length} 条，来源 ${base}`);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

let ok = 0;
let miss = 0;

for (const item of items) {
  const url = base.replace(/\/$/, '') + (item.route || '/');
  try {
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
    const found = await page.evaluate((sel) => {
      try {
        const el = document.querySelector(sel);
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return { x: Math.max(0, r.x), y: Math.max(0, r.y), w: r.width, h: r.height };
      } catch (e) {
        return null;
      }
    }, item.selector);
    if (!found || found.w < 2 || found.h < 2) {
      miss++;
      console.log(`  ✗ #${item.n} 找不到元素（${item.selector}）`);
      continue;
    }
    const pad = 12;
    const clip = {
      x: Math.max(0, found.x - pad),
      y: Math.max(0, found.y - pad),
      width: Math.min(390, found.w + pad * 2),
      height: Math.min(844, found.h + pad * 2),
    };
    const name = `${String(item.n).padStart(2, '0')}-${basename(url).replace(/[^\w-]/g, '') || 'page'}.png`;
    await page.screenshot({ path: resolve(outDir, name), clip });
    ok++;
    console.log(`  ✓ #${item.n} ${item.note} → ${name}`);
  } catch (e) {
    miss++;
    console.log(`  ✗ #${item.n} 失败：${e.message}`);
  }
}

await browser.close();
console.log(`\n完成：成功 ${ok} / 失败 ${miss}，输出目录 ${outDir}`);
process.exit(miss ? 1 : 0);
