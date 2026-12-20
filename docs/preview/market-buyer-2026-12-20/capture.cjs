/* 可复跑：node docs/preview/market-buyer-2026-12-20/capture.cjs
 * 生成 390×844 / 375×812 各 15 态截图 + 旧→新对照 + 桌面评审面板图。
 * 依赖同 verify.cjs：@playwright/test（D:/roco-build/wt-int1218/node_modules）。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function loadPlaywright() {
  const candidates = ['D:/roco-build/wt-int1218/node_modules/@playwright/test', 'playwright', '@playwright/test'];
  for (const c of candidates) { try { return require(c); } catch (e) { /* next */ } }
  throw new Error('找不到 @playwright/test');
}
const { chromium } = loadPlaywright();
const dir = __dirname;
const root = path.resolve(dir, '../..');
const protoFile = path.resolve(dir, '../../prototypes/market-buyer-2026-12-20.html');
const URL_BASE = 'file:///' + protoFile.replace(/\\/g, '/');
const STATES = [
  ['browse', ''],
  ['collapsed', '?state=collapsed'],
  ['filter-panel', '?state=filter-panel'],
  ['sort-menu', '?state=sort-menu'],
  ['search-fire', '?state=search-fire'],
  ['filter-empty', '?state=filter-empty'],
  ['empty-market', '?state=empty-market'],
  ['detail', '?state=detail'],
  ['confirm', '?state=confirm'],
  ['success', '?state=success'],
  ['insufficient', '?state=insufficient'],
  ['insufficient-after-signin', '?state=after-signin'],
  ['own', '?state=own'],
  ['ordered', '?state=ordered'],
  ['after-buy', '?state=after-buy'],
];
function pngDims(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

(async () => {
  const browser = await chromium.launch({ headless: true });
  const manifest = [];
  async function record(name, buf) {
    const d = pngDims(buf);
    manifest.push({ file: name, width: d.width, height: d.height, bytes: buf.length, sha256: sha(buf) });
  }
  for (const [w, h] of [[390, 844], [375, 812]]) {
    for (const [name, q] of STATES) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      await page.goto(URL_BASE + q);
      await page.evaluate(() => (document.fonts ? document.fonts.ready : null));
      await page.waitForTimeout(140);
      const file = w + '-' + name + '.png';
      const buf = await page.screenshot({ path: path.join(dir, file), type: 'png' });
      await page.close();
      await record(file, buf);
      console.log('shot', file, pngDims(buf).width + 'x' + pngDims(buf).height, buf.length);
    }
  }
  /* 旧 → 新 并排对照（左旧线上实拍 390，右本原型 390） */
  const oldPng = fs.readFileSync(path.resolve(dir, '../s30-market-2026-12-13/390-market-search-value.png'));
  const newPng = fs.readFileSync(path.join(dir, '390-browse.png'));
  const compare = await browser.newPage({ viewport: { width: 860, height: 980 }, deviceScaleFactor: 1 });
  const html = [
    '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>',
    '*{box-sizing:border-box}body{margin:0;padding:20px;background:#e2e8f0;font-family:"Microsoft YaHei","PingFang SC",sans-serif;color:#0f172a}',
    '.row{display:flex;gap:20px;align-items:flex-start}.col{width:390px;flex:0 0 390px}',
    'h1{font-size:17px;margin:0 0 4px}p.sub{margin:0 0 12px;font-size:12px;color:#475569}',
    'h2{font-size:14px;margin:0 0 6px;line-height:1.35}.old h2{color:#b45309}.new h2{color:#047857}',
    'img{display:block;width:390px;height:auto;border-radius:12px;box-shadow:0 8px 24px rgba(15,23,42,.16);border:1px solid #cbd5e1}',
    '.note{font-size:11.5px;color:#64748b;line-height:1.55;margin:8px 0 0}',
    '</style></head><body>',
    '<h1>集市买方体验 · 旧 → 新（390×844，2026-12-20）</h1>',
    '<p class="sub">左：旧版测试站实拍（docs/preview/s30-market-2026-12-13/390-market-search-value.png，原图 DPR2 缩到 390 宽）；右：本次 P1 评审原型默认首屏。</p>',
    '<div class="row">',
    '<div class="col old"><h2>旧 · 只有物种名 + 在售颗数</h2><img src="data:image/png;base64,' + oldPng.toString('base64') + '" alt="旧集市"><p class="note">价格、性格、奖牌、蛋重、放心买/绿窝、卖家数都看不到，只能逐个点开。</p></div>',
    '<div class="col new"><h2>新 · 2 列买蛋比较卡</h2><img src="data:image/png;base64,' + newPng.toString('base64') + '" alt="新集市原型"><p class="note">每张卡直接给：在售颗数、起价与价格区间、主流性格、体型/声音奖牌、蛋重区间、放心买/绿窝/卖家数。</p></div>',
    '</div></body></html>'
  ].join('');
  await compare.setContent(html, { waitUntil: 'load' });
  await compare.waitForTimeout(200);
  const cmpBuf = await compare.screenshot({ path: path.join(dir, 'old-vs-new-390.png'), fullPage: true, type: 'png' });
  await compare.close();
  await record('old-vs-new-390.png', cmpBuf);
  console.log('shot old-vs-new-390.png', pngDims(cmpBuf).width + 'x' + pngDims(cmpBuf).height, cmpBuf.length);

  /* 桌面评审面板（1180×900，宽屏下左侧状态面板 + 390 手机） */
  const desk = await browser.newPage({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 1 });
  await desk.goto(URL_BASE);
  await desk.waitForTimeout(200);
  const deskBuf = await desk.screenshot({ path: path.join(dir, 'desktop-demo-1180.png'), type: 'png' });
  await desk.close();
  await record('desktop-demo-1180.png', deskBuf);
  console.log('shot desktop-demo-1180.png', pngDims(deskBuf).width + 'x' + pngDims(deskBuf).height, deskBuf.length);

  await browser.close();
  fs.writeFileSync(path.join(dir, 'screenshots-manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), count: manifest.length, screenshots: manifest }, null, 2) + '\n', 'utf8');
  console.log('TOTAL', manifest.length, 'PNGs');
})().catch((e) => { console.error(e); process.exit(1); });
