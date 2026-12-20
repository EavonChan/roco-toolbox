/* 可复跑：node docs/preview/shelf-2026-12-20-v2/verify-v2.cjs
 * 依赖测试工作树已安装的 @playwright/test；只读原型文件，不改任何状态/文件。 */
const { chromium } = require('D:/roco-build/wt-int1218/node_modules/@playwright/test');
const fs = require('fs');
const path = require('path');
const protoFile = [
  path.resolve(__dirname, '../../prototypes/shelf-warehouse-2026-12-20-v2.html'),
  path.resolve('docs/prototypes/shelf-warehouse-2026-12-20-v2.html'),
].find((p) => fs.existsSync(p));
if (!protoFile) throw new Error('找不到 shelf-warehouse-2026-12-20-v2.html');
const url = 'file:///' + protoFile.replace(/\\/g, '/');
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
let browser = null;
let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('PASS ' + name + (detail !== undefined ? ' :: ' + detail : '')); }
  else { fail++; failures.push(name + (detail !== undefined ? ' :: ' + detail : '')); console.log('FAIL ' + name + (detail !== undefined ? ' :: ' + detail : '')); }
}
async function txt(page, sel) { return norm(await page.locator(sel).first().innerText()); }
async function count(page, sel) { return await page.locator(sel).count(); }

async function geometry(page) {
  return await page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const pr = document.querySelector('.page').getBoundingClientRect();
    const rect = (el) => { const r = el.getBoundingClientRect(); return { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= pr.top - 0.5 && r.bottom <= Math.min(vh, pr.bottom) + 0.5 && r.left >= -0.5 && r.right <= vw + 0.5; };
    const names = [...document.querySelectorAll('[data-ann]')].map(e => e.getAttribute('data-ann'));
    const dup = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    const cards = [...document.querySelectorAll('[data-ann^="onsale-card-"]')];
    const rows = [...document.querySelectorAll('[data-ann^="warehouse-row-"]')];
    const btnRects = (sel) => [...document.querySelectorAll(sel)].map(el => rect(el));
    const bar = document.querySelector('.batch-bar');
    return {
      vw, vh, ann: names.length, dup, badImgs: [...document.images].filter(i => !i.complete || !i.naturalWidth).length,
      imgCount: document.images.length,
      docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth,
      pageClientW: document.querySelector('.page').clientWidth, pageScrollW: document.querySelector('.page').scrollWidth,
      pageScrollH: document.querySelector('.page').scrollHeight, pageClientH: document.querySelector('.page').clientHeight,
      pageTop: +pr.top.toFixed(1), pageBottom: +pr.bottom.toFixed(1), pageRect: rect(document.querySelector('.page')),
      cards: cards.length, cardsVisible: cards.filter(vis).length,
      cardRects: cards.map(el => ({ id: el.getAttribute('data-egg-id'), ...rect(el) })),
      rows: rows.length, rowsVisible: rows.filter(vis).length,
      rowRects: rows.map(el => ({ id: el.getAttribute('data-ann').replace('warehouse-row-', ''), ...rect(el) })),
      bar: bar ? rect(bar) : null,
      btnRects: btnRects('.lc-actions .btn, .stock-side .list-btn, .check-btn, .chip-btn, .search-box input'),
      headingClips: [...document.querySelectorAll('.lc-title h3,.traits,.measure,.lc-badges,.stock-title,.stock-traits,.stock-measure,.last-price')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent.trim().slice(0, 16)),
    };
  });
}

async function waitImg(page) {
  await page.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
}

async function run(width, height) {
  const label = width + 'x' + height;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror:' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console:' + m.text()); });
  const reqs = [];
  page.on('request', r => reqs.push(r.url()));

  // ---------- 在售初始 ----------
  await page.goto(url + '?state=shelf', { waitUntil: 'load' });
  await waitImg(page);
  let g = await geometry(page);
  console.log(`METRIC ${label} state=shelf docW=${g.docW} innerW=${g.vw} pageScrollW=${g.pageScrollW} pageClientW=${g.pageClientW} ann=${g.ann} dup=${JSON.stringify(g.dup)} badImgs=${g.badImgs} cards=${g.cards} visibleCards=${g.cardsVisible} cardH=${[...new Set(g.cardRects.map(c => c.h))].join('/')} cardTop=${g.cardRects[0].top} lastCardBottom=${g.cardRects[g.cardRects.length - 1].bottom} viewportH=${g.vh} headingClips=${JSON.stringify(g.headingClips)}`);
  ok(g.cards === 8 && g.cardsVisible === 8, `${label} 在售初始首屏完整可见 8/8`, `visible=${g.cardsVisible}/${g.cards}`);
  ok(g.docW === width && g.pageScrollW === g.pageClientW, `${label} 在售无横向溢出`, `docW=${g.docW} scrollW=${g.pageScrollW} clientW=${g.pageClientW}`);
  ok(g.dup.length === 0 && g.badImgs === 0, `${label} 在售无重复锚点/坏图`, `ann=${g.ann} badImgs=${g.badImgs} imgs=${g.imgCount}`);
  ok(g.headingClips.length === 0, `${label} 在售关键文字无裁切`, JSON.stringify(g.headingClips));
  const cardIds = await page.locator('[data-ann^="onsale-card-"]').evaluateAll(els => els.map(e => e.getAttribute('data-egg-id')));
  ok(JSON.stringify(cardIds) === JSON.stringify(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']), `${label} 在售只列 active 且无 ordered`, cardIds.join(','));
  const appTabs = (await page.locator('[data-ann="app-nav"] button').allInnerTexts()).map(norm);
  ok(JSON.stringify(appTabs) === JSON.stringify(['看板', '家园', '收集', '换蛋', '我的']), `${label} 全局主导航 5 项`, appTabs.join('/'));
  ok(await page.locator('[data-ann="app-tab-groups"]').getAttribute('aria-current') === 'page', `${label} 主导航选中换蛋`);
  const hubTabs = (await page.locator('[data-ann="hub-nav"] button').allInnerTexts()).map(norm);
  ok(hubTabs.length === 5 && hubTabs[0] === '计划收集' && hubTabs[1] === '集市' && hubTabs[2] === '蛋仓 17' && hubTabs[3] === '货架 8' && hubTabs[4] === '订单 3', `${label} 换蛋五项主导航与计数`, hubTabs.join(' | '));
  ok(norm(await txt(page, '[data-ann="shelf-tab-onsale"]')) === '在售货架 8' && norm(await txt(page, '[data-ann="shelf-tab-warehouse"]')) === '备货仓库 8', `${label} 子页签合入数量`, `${await txt(page, '[data-ann="shelf-tab-onsale"]')} / ${await txt(page, '[data-ann="shelf-tab-warehouse"]')}`);
  ok(await page.locator('[data-ann="shelf-tab-onsale"]').getAttribute('aria-selected') === 'true', `${label} 默认选中在售货架`);
  ok((await txt(page, '[data-ann="shelf-ordered-notice"]')).includes('1 颗已被下单') && (await txt(page, '[data-ann="shelf-ordered-go"]')) === '去订单 →', `${label} 已下单提示单行可见`);
  // 单卡信息与触区
  ok((await txt(page, '[data-ann="onsale-name-s1"]')) === '布是石' && (await txt(page, '[data-ann="onsale-price-s1"]')) === '45 分' && (await txt(page, '[data-ann="onsale-status-s1"]')) === '在售', `${label} 卡 s1 蛋名/价/在售`, `${await txt(page, '[data-ann="onsale-name-s1"]')} / ${await txt(page, '[data-ann="onsale-price-s1"]')}`);
  ok((await txt(page, '[data-ann="onsale-traits-s1"]')).includes('固执') && (await txt(page, '[data-ann="onsale-traits-s1"]')).includes('大块头') && (await txt(page, '[data-ann="onsale-traits-s1"]')).includes('婉转声'), `${label} 卡 s1 性格/体型/声音`, await txt(page, '[data-ann="onsale-traits-s1"]'));
  ok((await txt(page, '[data-ann="onsale-badges-s1"]')).replace(/\s+/g, '') === '绿窝自产', `${label} 卡 s1 绿窝/自产`, await txt(page, '[data-ann="onsale-badges-s1"]'));
  ok((await txt(page, '[data-ann="onsale-measure-s1"]')) === '高 0.430m · 重 18.800kg', `${label} 卡 s1 高/重弱化行`, await txt(page, '[data-ann="onsale-measure-s1"]'));
  const editBtns = await page.locator('[data-ann^="onsale-edit-"]').count();
  const delistBtns = await page.locator('[data-ann^="onsale-delist-"]').count();
  const cardBtnH = await page.locator('.lc-actions .btn').evaluateAll(els => els.map(e => +e.getBoundingClientRect().height.toFixed(1)));
  const editW = await page.locator('[data-ann="onsale-edit-s1"]').evaluate(e => +e.getBoundingClientRect().width.toFixed(1));
  ok(editBtns === 8 && delistBtns === 8 && Math.min(...cardBtnH) >= 36, `${label} 每卡都有改价/下架且按钮≥36px`, `edit=${editBtns} delist=${delistBtns} heights=${[...new Set(cardBtnH)].join('/')} editW=${editW}`);
  // 点击卡面正文不跳详情/不弹层
  await page.locator('[data-egg-id="s2"] .measure').click();
  await page.locator('[data-egg-id="s2"] .egg-wrap').click();
  ok((await count(page, '[data-ann="price-sheet"]')) === 0 && (await count(page, '[data-ann="onsale-list"]')) === 1 && errs.length === 0, `${label} 点卡面正文/蛋图不进详情不弹层`);

  // ---------- 改价浮层 ----------
  await page.locator('[data-ann="onsale-edit-s1"]').click();
  await page.waitForTimeout(40);
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '改价 · 布是石' && (await txt(page, '[data-ann="price-sheet-sub"]')) === '正在售卖 45 分', `${label} 改价浮层标题/当前价`, `${await txt(page, '[data-ann="price-sheet-title"]')} | ${await txt(page, '[data-ann="price-sheet-sub"]')}`);
  ok(await page.locator('#price-input').inputValue() === '45' && await page.evaluate(() => document.activeElement && document.activeElement.id === 'price-input'), `${label} 改价输入预填 45 并聚焦`);
  const viewDetailH = await page.locator('[data-ann="price-view-detail"]').evaluate(e => +e.getBoundingClientRect().height.toFixed(1));
  ok((await txt(page, '[data-ann="price-sheet-summary"]')).includes('固执 · 大块头 · 婉转声') && viewDetailH >= 36, `${label} 改价浮层摘要与查看详情非主操作`, `detailH=${viewDetailH}`);
  await page.locator('[data-ann="price-view-detail"]').click();
  ok((await txt(page, '#toast')).includes('查看详情') && (await count(page, '[data-ann="price-sheet"]')) === 1, `${label} 查看详情占位提示且不关改价浮层`, await txt(page, '#toast'));
  const badValues = ['0', '-3', '3.5', ''];
  for (const bad of badValues) {
    await page.locator('#price-input').fill(bad);
    await page.locator('[data-ann="price-confirm"]').click();
    const hasErr = await count(page, '[data-ann="price-error"]') === 1;
    const errText = hasErr ? await txt(page, '[data-ann="price-error"]') : '';
    ok(hasErr && errText === '请输入大于 0 的整数售价' && (await count(page, '[data-ann="price-sheet"]')) === 1, `${label} 改价非法值「${bad || '空'}」原位报错且不关`, errText);
    if (!hasErr) break;
  }
  await page.locator('#price-input').fill('50');
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await count(page, '[data-ann="price-sheet"]')) === 0 && norm(await txt(page, '[data-ann="onsale-price-s1"]')) === '50 分' && (await txt(page, '#toast')) === '已改价为 50 分', `${label} 保存改价 50 分即时更新+toast`, `${await txt(page, '[data-ann="onsale-price-s1"]')} | ${await txt(page, '#toast')}`);
  // 快捷价
  await page.locator('[data-ann="onsale-edit-s4"]').click();
  await page.locator('[data-ann="price-quick-60"]').click();
  ok(await page.locator('#price-input').inputValue() === '60', `${label} 快捷价 60 写入输入框`);
  await page.locator('[data-ann="price-confirm"]').click();
  ok(norm(await txt(page, '[data-ann="onsale-price-s4"]')) === '60 分' && (await txt(page, '#toast')) === '已改价为 60 分', `${label} 快捷价保存生效`, await txt(page, '[data-ann="onsale-price-s4"]'));
  // 取消 / Esc
  await page.locator('[data-ann="onsale-edit-s3"]').click();
  await page.locator('#price-input').fill('99');
  await page.locator('[data-ann="price-cancel"]').click();
  ok((await count(page, '[data-ann="price-sheet"]')) === 0 && norm(await txt(page, '[data-ann="onsale-price-s3"]')) === '30 分', `${label} 取消改价不落库`, await txt(page, '[data-ann="onsale-price-s3"]'));
  await page.locator('[data-ann="onsale-edit-s3"]').click();
  await page.keyboard.press('Escape');
  ok((await count(page, '[data-ann="price-sheet"]')) === 0, `${label} Esc 关闭改价浮层`);

  // ---------- 下架 → 备货预填 → 重新上架 ----------
  await page.locator('[data-ann="onsale-delist-s2"]').click();
  ok((await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '7' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '9' && (await txt(page, '#toast')) === '已下架，可在备货仓库重新上架', `${label} 下架后自动切备货且计数 7/9`, `toast=${await txt(page, '#toast')}`);
  ok((await count(page, '[data-ann="warehouse-row-s2"]')) === 1 && norm(await txt(page, '[data-ann="warehouse-lastprice-s2"]')) === '上次定价 60 分' && (await count(page, '[data-ann="onsale-card-s2"]')) === 0, `${label} 下架蛋进备货并保留上次定价 60 分`);
  ok((await txt(page, '[data-ann="warehouse-row-s2"]')).includes('火豆丁') && (await txt(page, '[data-ann="hub-nav"] [data-hub="货架"]')).replace(/\s+/g, '') === '货架7', `${label} 备货行含下架蛋且换蛋货架计数 7`);
  await page.locator('[data-ann="warehouse-list-s2"]').click();
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '上架到货架' && await page.locator('#price-input').inputValue() === '60' && (await txt(page, '[data-ann="price-last-hint"]')) === '上次定价 60 分，已预填', `${label} 重新上架预填上次价 60 分`, await txt(page, '[data-ann="price-last-hint"]'));
  await page.locator('#price-input').fill('42');
  await page.locator('[data-ann="price-confirm"]').click();
  ok(norm(await txt(page, '[data-ann="onsale-price-s2"]')) === '42 分' && (await txt(page, '#toast')) === '已上架：1 颗，售价 42 分' && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '8', `${label} 单颗重新上架 42 分回在售且计数 8/8`, `toast=${await txt(page, '#toast')}`);

  // ---------- 备货初始 ----------
  await page.goto(url + '?state=warehouse', { waitUntil: 'load' });
  await waitImg(page);
  g = await geometry(page);
  console.log(`METRIC ${label} state=warehouse docW=${g.docW} innerW=${g.vw} pageScrollW=${g.pageScrollW} pageClientW=${g.pageClientW} ann=${g.ann} dup=${JSON.stringify(g.dup)} badImgs=${g.badImgs} rows=${g.rows} visibleRows=${g.rowsVisible} rowH=${[...new Set(g.rowRects.map(r => r.h))].join('/')} rowTop=${g.rowRects[0].top} lastRowBottom=${g.rowRects[g.rowRects.length - 1].bottom} viewportH=${g.vh} headingClips=${JSON.stringify(g.headingClips)}`);
  ok(g.rows === 8 && g.rowsVisible === 8, `${label} 备货初始首屏完整可见 8/8`, `visible=${g.rowsVisible}/${g.rows}`);
  ok(g.docW === width && g.pageScrollW === g.pageClientW, `${label} 备货无横向溢出`, `docW=${g.docW} scrollW=${g.pageScrollW} clientW=${g.pageClientW}`);
  ok(g.dup.length === 0 && g.badImgs === 0 && g.headingClips.length === 0, `${label} 备货无重复锚点/坏图/裁切`, `ann=${g.ann} badImgs=${g.badImgs} clips=${JSON.stringify(g.headingClips)}`);
  const rowIds = await page.locator('[data-ann^="warehouse-row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-ann').replace('warehouse-row-', '')));
  ok(JSON.stringify(rowIds) === JSON.stringify(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8']), `${label} 备货只列可卖未上架 w1..w8（无 o1）`, rowIds.join(','));
  ok((await txt(page, '[data-ann="shelf-tab-warehouse"]')) === '备货仓库 8' && (await page.locator('[data-ann="shelf-tab-warehouse"]').getAttribute('aria-selected')) === 'true', `${label} 备货子页签选中且计数 8`);
  const checks = await page.locator('[data-ann^="warehouse-check-"]').evaluateAll(els => els.map(e => ({ role: e.getAttribute('role'), checked: e.getAttribute('aria-checked'), w: +e.getBoundingClientRect().width.toFixed(1), h: +e.getBoundingClientRect().height.toFixed(1) })));
  ok(checks.length === 8 && checks.every(c => c.role === 'checkbox' && c.checked === 'false' && c.h >= 38), `${label} 8 行独立 checkbox（role/aria-checked/38px 触区）`, `n=${checks.length} size=${checks[0].w}x${checks[0].h}`);
  const listBtnRects = await page.locator('.stock-side .list-btn').evaluateAll(els => els.map(e => ({ h: +e.getBoundingClientRect().height.toFixed(1), w: +e.getBoundingClientRect().width.toFixed(1), text: e.textContent.trim() })));
  ok(listBtnRects.length === 8 && listBtnRects.every(b => b.text === '上架' && b.h >= 36 && b.w >= 48), `${label} 8 行上架入口（≥48×36）`, `size=${listBtnRects[0].w}x${listBtnRects[0].h}`);
  const lp = await page.locator('[data-ann^="warehouse-lastprice-"]').evaluateAll(els => els.map(e => e.textContent.trim()));
  ok(JSON.stringify(lp) === JSON.stringify(['上次定价 55 分', '上次定价 42 分', '上次定价 38 分', '上次定价 60 分']), `${label} 上次定价 4 处小字提示保留`, lp.join(' | '));
  ok((await txt(page, '[data-ann="warehouse-unsellable-note"]')).includes('待标注、父母不全或缺奖牌的蛋不在这里，统一在蛋仓处理。') && (await txt(page, '[data-ann="warehouse-go-stock"]')) === '去蛋仓 →', `${label} 不可卖去向一句+去蛋仓入口`, await txt(page, '[data-ann="warehouse-go-stock"]'));
  const toolH = await page.locator('.search-box input').evaluate(e => +e.getBoundingClientRect().height.toFixed(1));
  const chipH = await page.locator('.chip-btn').evaluateAll(els => els.map(e => +e.getBoundingClientRect().height.toFixed(1)));
  ok(toolH === 36 && chipH.length === 3 && chipH.every(h => h >= 36), `${label} 搜索/筛选触区`, `searchH=${toolH} chipH=${chipH.join('/')}`);

  // ---------- 多选 + 批量栏（流内底部，不覆盖） ----------
  await page.locator('[data-ann="warehouse-check-w1"]').click();
  let gb = await geometry(page);
  ok((await page.locator('[data-ann="warehouse-check-w1"]').getAttribute('aria-checked')) === 'true' && (await txt(page, '[data-ann="warehouse-batch-count"]')) === '已选 1 颗' && (await txt(page, '[data-ann="warehouse-batch-button"]')) === '批量上架', `${label} 勾选 w1 出现已选 1 颗+批量上架`);
  const overlaps = gb.bar ? gb.rowRects.filter(r => !(r.bottom <= gb.bar.top + 0.5 || r.top >= gb.bar.bottom - 0.5)).length : -1;
  ok(gb.bar && gb.bar.top >= gb.pageBottom - 0.5 && overlaps === 0, `${label} 批量栏在常规流内不覆盖列表`, `pageBottom=${gb.pageBottom} barTop=${gb.bar.top} barH=${gb.bar.h} overlaps=${overlaps} rowsVisibleWithBar=${gb.rowsVisible}/8`);
  console.log(`METRIC ${label} state=batch selected=1 barTop=${gb.bar.top} pageBottom=${gb.pageBottom} rowsVisibleWithBar=${gb.rowsVisible}/8`);
  await page.locator('[data-ann="warehouse-check-w1"]').click();
  ok((await page.locator('[data-ann="warehouse-check-w1"]').getAttribute('aria-checked')) === 'false' && (await count(page, '[data-ann="warehouse-batch-bar"]')) === 0, `${label} 再点复选框取消选择且批量栏消失`);
  await page.locator('[data-ann="warehouse-row-w2"] .stock-traits').click();
  ok((await txt(page, '[data-ann="warehouse-batch-count"]')) === '已选 1 颗' && (await page.locator('[data-ann="warehouse-check-w2"]').getAttribute('aria-checked')) === 'true', `${label} 点备货行正文也能选中 w2`);
  await page.locator('[data-ann="warehouse-row-w3"] .stock-measure').click();
  ok((await txt(page, '[data-ann="warehouse-batch-count"]')) === '已选 2 颗', `${label} 再选 w3 已选 2 颗`);
  await page.locator('[data-ann="warehouse-batch-button"]').click();
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '批量上架 2 颗' && (await txt(page, '[data-ann="price-sheet-sub"]')) === '填统一售价后上架' && (await txt(page, '[data-ann="price-confirm"]')) === '上架 2 颗', `${label} 批量上架浮层标题/确认文案`);
  ok((await txt(page, '[data-ann="price-sheet-summary"]')).includes('2 颗待上架') && (await txt(page, '[data-ann="price-sheet-summary"]')).includes('火豆丁、圣剑侍从') && await page.locator('#price-input').inputValue() === '', `${label} 批量摘要列名去重且输入为空不伪造建议价`, norm(await txt(page, '[data-ann="price-sheet-summary"]')));
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await count(page, '[data-ann="price-error"]')) === 1 && (await count(page, '[data-ann="price-sheet"]')) === 1, `${label} 批量空价原位报错`);
  await page.locator('#price-input').fill('45');
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await txt(page, '#toast')) === '已上架 2 颗，售价 45 分' && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '10' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '6' && (await count(page, '[data-ann="warehouse-batch-bar"]')) === 0, `${label} 批量上架 2 颗统一 45 分 → 在售 10/备货 6`, `toast=${await txt(page, '#toast')}`);
  ok(norm(await txt(page, '[data-ann="onsale-price-w2"]')) === '45 分' && norm(await txt(page, '[data-ann="onsale-price-w3"]')) === '45 分' && (await count(page, '[data-ann="onsale-list"]')) === 1, `${label} 批量上架后 w2/w3 出现在在售并同价 45 分且选择清空`);
  await page.locator('[data-ann="shelf-tab-warehouse"]').click();
  ok((await page.locator('[data-ann^="warehouse-check-"]').evaluateAll(els => els.filter(e => e.getAttribute('aria-checked') === 'true').length)) === 0 && (await count(page, '[data-ann="warehouse-row-w2"]')) === 0, `${label} 批量后选择状态清空且 w2/w3 移出备货`);

  // ---------- 搜索 / 筛选 ----------
  await page.goto(url + '?state=warehouse', { waitUntil: 'load' });
  await page.locator('#warehouse-search').fill('布是石');
  let hitRows = await page.locator('[data-ann^="warehouse-row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-ann').replace('warehouse-row-', '')));
  ok(JSON.stringify(hitRows) === JSON.stringify(['w1', 'w8']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 2 / 8 颗', `${label} 搜索蛋名即时过滤 2/8`, `${hitRows.join(',')} | ${await txt(page, '[data-ann="warehouse-hit-count"]')}`);
  ok((await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '8', `${label} 搜索时子页签仍显示总数 8`);
  await page.locator('#warehouse-search').fill('zzz');
  ok((await count(page, '[data-ann^="warehouse-row-"]')) === 0 && (await txt(page, '[data-ann="warehouse-no-match"]')).includes('没有符合条件的备货') && (await txt(page, '[data-ann="warehouse-clear-filters"]')) === '清空筛选', `${label} 搜索无命中空态+清空筛选`, norm(await txt(page, '[data-ann="warehouse-no-match"]')));
  await page.locator('[data-ann="warehouse-clear-filters"]').click();
  ok((await count(page, '[data-ann^="warehouse-row-"]')) === 8 && (await page.locator('#warehouse-search').inputValue()) === '', `${label} 清空筛选恢复 8 行与空搜索框`);
  await page.locator('[data-ann="warehouse-filter-green"]').click();
  hitRows = await page.locator('[data-ann^="warehouse-row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-ann').replace('warehouse-row-', '')));
  ok(JSON.stringify(hitRows) === JSON.stringify(['w1', 'w4', 'w6', 'w7']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 4 / 8 颗' && (await page.locator('[data-ann="warehouse-filter-green"]').getAttribute('aria-pressed')) === 'true', `${label} 筛选绿窝命中 4/8`, `${hitRows.join(',')} | ${await txt(page, '[data-ann="warehouse-hit-count"]')}`);
  await page.locator('[data-ann="warehouse-filter-self"]').click();
  hitRows = await page.locator('[data-ann^="warehouse-row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-ann').replace('warehouse-row-', '')));
  ok(JSON.stringify(hitRows) === JSON.stringify(['w1', 'w2', 'w3', 'w5', 'w6', 'w8']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 6 / 8 颗', `${label} 筛选自产命中 6/8`, `${hitRows.join(',')} | ${await txt(page, '[data-ann="warehouse-hit-count"]')}`);
  await page.locator('#warehouse-search').fill('布是石');
  let comboRows = await page.locator('[data-ann^="warehouse-row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-ann').replace('warehouse-row-', '')));
  ok(JSON.stringify(comboRows) === JSON.stringify(['w1', 'w8']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 2 / 8 颗', `${label} 搜索+自产叠加命中 2/8`, `${comboRows.join(',')} | ${await txt(page, '[data-ann="warehouse-hit-count"]')}`);
  await page.locator('[data-ann="warehouse-filter-all"]').click();
  comboRows = await page.locator('[data-ann^="warehouse-row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-ann').replace('warehouse-row-', '')));
  ok(JSON.stringify(comboRows) === JSON.stringify(['w1', 'w8']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 2 / 8 颗', `${label} 全部筛选叠加搜索仍为 2/8`);
  await page.locator('#warehouse-search').fill('');
  ok((await count(page, '[data-ann^="warehouse-row-"]')) === 8 && (await count(page, '[data-ann="warehouse-hit-count"]')) === 0, `${label} 清空关键词恢复 8 行且命中行隐藏`);

  // ---------- 单颗上架（无历史价） ----------
  await page.locator('[data-ann="warehouse-list-w2"]').click();
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '上架到货架' && await page.locator('#price-input').inputValue() === '' && (await count(page, '[data-ann="price-last-hint"]')) === 0, `${label} 无历史价单颗上架输入为空且无预填提示`);
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await count(page, '[data-ann="price-error"]')) === 1 && (await count(page, '[data-ann="price-sheet"]')) === 1, `${label} 单颗上架空价原位报错`);
  await page.locator('#price-input').fill('33');
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await txt(page, '#toast')) === '已上架：1 颗，售价 33 分' && norm(await txt(page, '[data-ann="onsale-price-w2"]')) === '33 分' && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '9' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '7', `${label} 单颗上架 33 分 → 在售 9/备货 7`, `toast=${await txt(page, '#toast')}`);

  // ---------- Esc / 取消 / 去蛋仓 / 占位 ----------
  await page.goto(url + '?state=warehouse', { waitUntil: 'load' });
  await page.locator('[data-ann="warehouse-list-w1"]').click();
  await page.keyboard.press('Escape');
  ok((await count(page, '[data-ann="price-sheet"]')) === 0, `${label} Esc 关闭上架浮层`);
  await page.locator('[data-ann="warehouse-list-w1"]').click();
  await page.locator('[data-ann="price-cancel"]').click();
  ok((await count(page, '[data-ann="price-sheet"]')) === 0, `${label} 取消关闭上架浮层`);
  await page.locator('[data-ann="warehouse-go-stock"]').click();
  ok((await txt(page, '[data-ann="hub-placeholder"]')).includes('蛋仓沿用现有页面') && (await page.locator('[data-hub="蛋仓"]').getAttribute('aria-pressed')) === 'true', `${label} 去蛋仓 → 蛋仓占位（沿用现有页面）`);
  await page.locator('[data-ann="hub-back-shelf"]').click();
  ok((await count(page, '[data-ann="warehouse-list"]')) === 1 && (await page.locator('[data-hub="货架"]').getAttribute('aria-pressed')) === 'true', `${label} 占位回到货架（仍是备货子页）`);
  await page.locator('[data-hub="订单"]').click();
  ok((await txt(page, '[data-ann="hub-placeholder"]')).includes('订单沿用现有页面'), `${label} 订单占位沿用现有页面`);
  await page.locator('[data-ann="hub-back-shelf"]').click();
  await page.goto(url + '?state=shelf', { waitUntil: 'load' });
  await page.locator('[data-ann="shelf-ordered-go"]').click();
  ok((await txt(page, '[data-ann="hub-placeholder"]')).includes('订单沿用现有页面') && (await page.locator('[data-hub="订单"]').getAttribute('aria-pressed')) === 'true', `${label} 已下单提示去订单 → 订单占位`);
  await page.locator('[data-ann="app-tab-dashboard"]').click();
  ok((await txt(page, '#toast')).includes('本原型只演示「换蛋 · 货架」'), `${label} 其它全局入口仅提示不伪造`, await txt(page, '#toast'));
  await page.locator('[data-ann="app-refresh"]').click();
  ok((await txt(page, '#toast')) === '已刷新（原型状态不变）', `${label} 全局刷新提示`);
  await page.locator('[data-ann="app-tutorial"]').click();
  ok((await txt(page, '#toast')) === '教程沿用工具箱现有引导', `${label} 全局教程提示`);
  await page.locator('[data-ann="app-tab-groups"]').click();
  ok((await count(page, '[data-ann="hub-placeholder"]')) === 0 && (await count(page, '[data-ann="onsale-list"]')) === 1 && (await page.locator('[data-hub="货架"]').getAttribute('aria-pressed')) === 'true', `${label} 换蛋全局入口从占位回到货架`);
  await page.locator('[data-hub="蛋仓"]').click();
  ok((await txt(page, '[data-ann="hub-placeholder"]')).includes('蛋仓沿用现有页面'), `${label} 换蛋五项仍为占位非新增页`);
  await page.locator('[data-ann="hub-back-shelf"]').click();

  // ---------- 空态 ----------
  await page.goto(url + '?state=empty-shelf', { waitUntil: 'load' });
  ok((await count(page, '[data-ann^="onsale-card-"]')) === 0 && (await txt(page, '[data-ann="shelf-empty"]')).includes('在售货架是空的') && (await txt(page, '[data-ann="shelf-empty"]')).includes('备货仓库有 16 颗可卖，填好价格即可上架。'), `${label} 在售空态只说事实+数量 16`);
  const goWhH = await page.locator('[data-ann="shelf-empty-go-warehouse"]').evaluate(e => +e.getBoundingClientRect().height.toFixed(1));
  ok(goWhH >= 40 && (await txt(page, '[data-ann="shelf-empty-go-warehouse"]')) === '去备货仓库上架', `${label} 在售空态主按钮高 ${goWhH}px`);
  await page.locator('[data-ann="shelf-empty-go-warehouse"]').click();
  ok((await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '0' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '16' && (await count(page, '[data-ann^="warehouse-row-"]')) === 16 && (await count(page, '[data-ann="warehouse-row-o1"]')) === 0, `${label} 空态一键去备货，16 行可卖且已下单 o1 不进备货`);
  await page.goto(url + '?state=empty-warehouse', { waitUntil: 'load' });
  ok((await count(page, '[data-ann^="warehouse-row-"]')) === 0 && (await txt(page, '[data-ann="warehouse-empty"]')).includes('备货仓库是空的') && (await txt(page, '[data-ann="warehouse-empty"]')).includes('新标注好、可卖的蛋会出现在这里；待标注的蛋先在蛋仓处理。') && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '8' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '0', `${label} 备货空态文案与计数 8/0`);
  ok((await txt(page, '[data-ann="warehouse-empty-go-stock"]')) === '去蛋仓看看' && (await count(page, '[data-ann="warehouse-unsellable-note"]')) === 1, `${label} 备货空态去蛋仓按钮+不可卖说明仍在`);
  await page.locator('[data-ann="warehouse-empty-go-stock"]').click();
  ok((await txt(page, '[data-ann="hub-placeholder"]')).includes('蛋仓沿用现有页面'), `${label} 备货空态去蛋仓看看 → 蛋仓占位`);

  // ---------- 8 个 URL 状态复查 ----------
  for (const state of ['shelf', 'warehouse', 'price', 'list-sheet', 'batch', 'batch-sheet', 'empty-shelf', 'empty-warehouse']) {
    await page.goto(url + '?state=' + state, { waitUntil: 'load' });
    await waitImg(page);
    const s = await geometry(page);
    ok(s.docW === width && s.pageScrollW === s.pageClientW && s.dup.length === 0 && s.badImgs === 0, `${label} state=${state} 无横向溢出/无重复锚点/图片全载`, `ann=${s.ann} docW=${s.docW} pageW=${s.pageScrollW}/${s.pageClientW}`);
  }
  const extReqs = reqs.filter(u => !u.startsWith('file:///') && !u.startsWith('data:'));
  ok(extReqs.length === 0, `${label} 自包含无外部网络请求`, `requests=${reqs.length} external=${extReqs.length}`);
  ok(errs.length === 0, `${label} 无控制台/页面错误`, errs.join(' || ') || 'none');
  await ctx.close();
}

(async () => {
  browser = await chromium.launch();
  try {
    await run(390, 844);
    await run(375, 812);
    console.log(`RESULT total=${pass + fail} pass=${pass} fail=${fail}`);
    if (failures.length) console.log('FAILURES ' + JSON.stringify(failures));
    process.exitCode = fail ? 1 : 0;
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
