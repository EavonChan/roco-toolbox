/**
 * 原型 vs 实现 对比工具（2026-11-29）
 *
 * 为什么要有：Phase 1 验收时只看了实现截图和文字结构，没拿确认过的原型当基准，
 * 结果「本机采集/私有同步」没删、身份卡少了角色与按钮、采集卡少了历史行——
 * 这些都是肉眼一比就能看出来的。以后 UI 验收必须过这个工具。
 *
 * 用法：
 *   node tools/proto-diff.mjs <原型.html> <实现 URL> [--out docs/preview/diff]
 *
 * 产出（三件）：
 *   1. proto-390.png / impl-390.png        两边同宽全页截图
 *   2. side-by-side.html                   并排打开，肉眼一比
 *   3. report.md                           原型里的 data-ann 锚点在实现里找不找得到
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const [protoPath, implUrl, ...rest] = process.argv.slice(2);
if (!protoPath || !implUrl) {
  console.error('用法：node tools/proto-diff.mjs <原型.html> <实现 URL> [--out 目录]');
  process.exit(1);
}
const outIdx = rest.indexOf('--out');
const outDir = outIdx >= 0 ? rest[outIdx + 1] : 'docs/preview/diff';
mkdirSync(outDir, { recursive: true });

const VIEWPORT = { width: 390, height: 900 };
const CLICK = (rest.find((a) => a.startsWith('--click=')) || '').replace('--click=', '');
const browser = await chromium.launch();

async function shoot(url, file) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1800);
  if (CLICK) {
    try {
      await page.getByText(CLICK, { exact: false }).first().click({ timeout: 3000 });
      await page.waitForTimeout(1200);
    } catch (e) { console.log('  (click failed, screenshot current page)'); }
  }
  // 把可滚动容器展开，拍全页（原型是内部滚动，不是 body 滚动）
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 8) {
        el.style.height = 'auto';
        el.style.maxHeight = 'none';
        el.style.overflow = 'visible';
      }
    }
    if (document.body) document.body.style.overflow = 'visible';
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(outDir, file), fullPage: true });
  const collected = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('[data-ann]')) {
      out.push({ ann: el.getAttribute('data-ann'), text: (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40) });
    }
    const testids = new Set();
    for (const el of document.querySelectorAll('[data-testid]')) testids.add(el.getAttribute('data-testid'));
    return { anchors: out, testids: [...testids], text: (document.body.innerText || '').replace(/\s+/g, ' ') };
  });
  await ctx.close();
  return collected;
}

const proto = await shoot(pathToFileURL(resolve(protoPath)).href, 'proto-390.png');
const impl = await shoot(implUrl, 'impl-390.png');

// 原型锚点 → 在实现的「可见文本」里找不找得到
const implText = impl.text || '';
const rows = proto.anchors.map((a) => {
  const key = a.text.slice(0, 12);
  const hit = key.length > 1 && implText.includes(key);
  return { ann: a.ann, text: a.text, hit };
});
const missing = rows.filter((r) => !r.hit);

const report = [
  `# 原型 vs 实现 对比（${new Date().toLocaleString('zh-CN')}）`,
  '',
  `- 原型：\`${protoPath}\``,
  `- 实现：${implUrl}`,
  `- 宽度：390（deviceScaleFactor 2）`,
  '',
  `## 汇总`,
  '',
  `- 原型锚点 ${rows.length} 个，实现里**找不到对应文本** ${missing.length} 个`,
  '',
  missing.length ? '## 缺失/不一致（原型有、实现里没看到同样文字）\n\n| data-ann | 原型文字 |\n| --- | --- |\n' +
    missing.map((r) => `| \`${r.ann}\` | ${r.text || '(空)'} |`).join('\n') : '## 缺失：无（文本级）',
  '',
  '> 注意：文本命中只说明「有这几个字」，位置/卡片/背景仍需看并排图：`side-by-side.html`',
  '',
].join('\n');
writeFileSync(resolve(outDir, 'report.md'), report, 'utf8');

writeFileSync(
  resolve(outDir, 'side-by-side.html'),
  `<!doctype html><meta charset="utf-8"><title>原型 vs 实现</title>
<style>body{margin:0;font:13px -apple-system,"PingFang SC",sans-serif;background:#0f172a;color:#e2e8f0}
.wrap{display:flex;gap:12px;padding:12px}.col{flex:1;min-width:0}
h2{font-size:13px;margin:0 0 6px;color:#94a3b8}img{width:100%;display:block;border-radius:8px;background:#fff}</style>
<div class="wrap">
  <div class="col"><h2>原型（${basename(protoPath)}）</h2><img src="proto-390.png"></div>
  <div class="col"><h2>实现（${implUrl}）</h2><img src="impl-390.png"></div>
</div>`,
  'utf8'
);

await browser.close();
console.log(`原型锚点 ${rows.length} 个，缺失 ${missing.length} 个`);
if (missing.length) for (const m of missing) console.log(`  ✗ ${m.ann}：${m.text}`);
console.log(`产出：${outDir}/proto-390.png、impl-390.png、side-by-side.html、report.md`);
