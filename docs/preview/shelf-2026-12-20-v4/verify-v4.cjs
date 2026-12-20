/* 可复跑：node docs/preview/shelf-2026-12-20-v4/verify-v4.cjs
 * 依赖测试工作树已安装的 @playwright/test；只读原型文件，不改任何状态/文件。 */
const { chromium } = require('D:/roco-build/wt-int1218/node_modules/@playwright/test');
const fs = require('fs');
const path = require('path');
const protoFile = [
  path.resolve(__dirname, '../../prototypes/shelf-warehouse-2026-12-20-v4.html'),
  path.resolve('docs/prototypes/shelf-warehouse-2026-12-20-v4.html'),
].find((p) => fs.existsSync(p));
if (!protoFile) throw new Error('找不到 shelf-warehouse-2026-12-20-v4.html');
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
      btnRects: btnRects('.lc-actions .btn, .stock-side .list-btn, .check-btn, .chip-btn, .search-box input, .wh-all-btn'),
      headingClips: [...document.querySelectorAll('.lc-title h3,.traits,.measure,.lc-badges,.tag,.price,.stock-title,.stock-traits,.stock-measure,.last-price,.wh-all-btn,.chip-btn,.hit-line')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent.trim().slice(0, 16)),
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
  ok((await txt(page, '[data-ann="onsale-name-s1"]')) === '布是石' && (await txt(page, '[data-ann="onsale-price-s1"]')) === '45 分', `${label} 卡 s1 蛋名/价`, `${await txt(page, '[data-ann="onsale-name-s1"]')} / ${await txt(page, '[data-ann="onsale-price-s1"]')}`);
  ok((await txt(page, '[data-ann="onsale-traits-s1"]')).includes('固执') && (await txt(page, '[data-ann="onsale-traits-s1"]')).includes('大块头') && (await txt(page, '[data-ann="onsale-traits-s1"]')).includes('婉转声'), `${label} 卡 s1 性格/体型/声音`, await txt(page, '[data-ann="onsale-traits-s1"]'));
  ok((await txt(page, '[data-ann="onsale-badges-s1"]')).replace(/\s+/g, '') === '绿窝自产', `${label} 卡 s1 绿窝/自产`, await txt(page, '[data-ann="onsale-badges-s1"]'));
  ok((await txt(page, '[data-ann="onsale-measure-s1"]')) === '高 0.430m · 重 18.800kg', `${label} 卡 s1 高/重弱化行`, await txt(page, '[data-ann="onsale-measure-s1"]'));
  // ---------- v3：去掉「在售」pill；绿窝/自产移到标题行右端；系统标注蛋下一行右端加「放心买」 ----------
  ok((await count(page, '.pill-on')) === 0 && (await count(page, '[data-ann^="onsale-status-"]')) === 0, `${label} 在售卡已去掉「在售」pill 与 onsale-status-* 锚点`, 'pill-on=0 statusAnns=0');
  const cardTexts = await page.locator('[data-ann^="onsale-card-"]').allInnerTexts();
  ok(cardTexts.length === 8 && cardTexts.every((t) => !t.includes('在售')), `${label} 8 张在售卡内均无「在售」字样`, `cards=${cardTexts.length}`);
  const bl = await page.evaluate(() => {
    const r = (el) => { const x = el.getBoundingClientRect(); return { left: +x.left.toFixed(1), right: +x.right.toFixed(1), top: +x.top.toFixed(1), bottom: +x.bottom.toFixed(1), width: +x.width.toFixed(1), height: +x.height.toFixed(1) }; };
    return [...document.querySelectorAll('[data-ann^="onsale-card-"]')].map((card) => {
      const id = card.getAttribute('data-egg-id');
      const title = card.querySelector('.lc-title');
      const name = title.querySelector('h3');
      const badges = title.querySelector('.lc-badges');
      const pr = card.querySelector('.lc-pricerow');
      const price = pr.querySelector('.price');
      const tagInfo = (t) => ({ text: t.textContent.trim(), cls: t.className, rect: r(t), clip: t.scrollWidth > t.clientWidth + 1, ws: getComputedStyle(t).whiteSpace });
      const topTags = [...badges.querySelectorAll('.tag')].map(tagInfo);
      const priceTags = [...pr.querySelectorAll('.tag')].map(tagInfo);
      const greenSelf = [...badges.querySelectorAll('.tag.green,.tag.self')].map(tagInfo);
      return { id, source: card.dataset.labelSource, card: r(card), title: r(title), name: r(name), badges: r(badges), priceRow: r(pr), price: r(price), topTags, priceTags, greenSelf, priceRowOldSlots: pr.querySelectorAll('.tag.green,.tag.self,.lc-badges').length, priceChildren: pr.children.length, nameFont: parseFloat(getComputedStyle(name).fontSize), priceFont: parseFloat(getComputedStyle(price.querySelector('strong')).fontSize) };
    });
  });
  const byId = Object.fromEntries(bl.map((c) => [c.id, c]));
  const b1 = byId.s1, b4 = byId.s4, b6 = byId.s6, b7 = byId.s7, b2 = byId.s2;
  const trustTags = (c) => [...c.topTags, ...c.priceTags].filter((t) => t.text === '放心买');
  const t1 = trustTags(b1)[0], t4 = trustTags(b4)[0], t6 = trustTags(b6)[0], t7 = trustTags(b7)[0];
  const fmt = (t) => t ? `x[${t.rect.left}..${t.rect.right}] y[${t.rect.top}..${t.rect.bottom}]` : 'none';
  console.log(`BADGE ${label} s1=绿窝自产 x[${b1.badges.left}..${b1.badges.right}] y[${b1.badges.top}..${b1.badges.bottom}] cardX[${b1.card.left}..${b1.card.right}] midX=${(b1.card.left + b1.card.width / 2).toFixed(1)} priceRowTop=${b1.priceRow.top} priceRight=${b1.price.right} | s4 nameRight=${b4.name.right} badgesLeft=${b4.badges.left} gap=${(b4.badges.left - b4.name.right).toFixed(1)} | s7 top='${b7.topTags.map((t) => t.text).join('/')}' | font name=${b1.nameFont} price=${b1.priceFont}`);
  console.log(`TRUST ${label} s1 绿窝自产 y[${b1.badges.top}..${b1.badges.bottom}] -> 放心买 ${fmt(t1)} | s4 放心买 ${fmt(t4)} | s6 放心买 ${fmt(t6)} | s7 无绿窝/自产 放心买在首行 ${fmt(t7)} | manual s2 trust=${trustTags(b2).length}`);
  const expectedBadges = { s1: ['绿窝', '自产'], s2: ['绿窝', '自产'], s3: ['自产'], s4: ['绿窝', '自产'], s5: ['绿窝'], s6: ['自产'], s7: [], s8: ['绿窝', '自产'] };
  ok(bl.every((c) => JSON.stringify(c.greenSelf.map((t) => t.text)) === JSON.stringify(expectedBadges[c.id])), `${label} 8 卡右上第一行绿窝/自产集合正确`, bl.map((c) => `${c.id}:${c.greenSelf.map((t) => t.text).join('+') || '∅'}`).join(' | '));
  ok(bl.filter((c) => c.source === 'system').length === 4 && bl.filter((c) => c.source === 'manual').length === 4 && ['s1', 's4', 's6', 's7'].every((id) => byId[id].source === 'system') && ['s2', 's3', 's5', 's8'].every((id) => byId[id].source === 'manual'), `${label} 在售 system=s1/s4/s6/s7，manual=s2/s3/s5/s8`);
  ok(bl.every((c) => c.source === 'system' ? trustTags(c).length === 1 : trustTags(c).length === 0), `${label} 放心买：仅 system 蛋显示且每卡至多 1 个`, bl.map((c) => `${c.id}:${trustTags(c).length}`).join(' '));
  const stacked = [b1, b4, b6];
  ok(stacked.every((c) => { const tt = c.priceTags.find((t) => t.text === '放心买'); const topBottom = c.badges.bottom; return c.topTags.every((t) => t.text !== '放心买') && !!tt && tt.rect.top >= topBottom + 1 && Math.abs(tt.rect.right - c.title.right) <= 0.6 && tt.rect.top >= c.priceRow.top - 0.2 && tt.rect.bottom <= c.priceRow.bottom + 0.2 && c.price.right <= tt.rect.left - 4; }), `${label} 有绿窝/自产的 system 蛋：放心买严格在下一行、靠右、不挤占价格/名称`, `s1 绿窝自产 bottom=${b1.badges.bottom} < 放心买 top=${t1.rect.top}; 放心买 right=${t1.rect.right}=titleRight=${b1.title.right}; priceRight=${b1.price.right} < trustLeft=${t1.rect.left}`);
  ok(b7.source === 'system' && b7.greenSelf.length === 0 && b7.topTags.length === 1 && t7 && t7.text === '放心买' && b7.priceTags.length === 0 && Math.abs(t7.rect.right - b7.title.right) <= 0.6 && t7.rect.top >= b7.title.top && t7.rect.bottom <= b7.title.bottom + 0.5 && b7.priceRowOldSlots === 0 && b7.priceChildren === 1, `${label} 无绿窝/自产的 system 蛋（s7）：放心买在右上第一行，价格行只留售价`, `s7 ${fmt(t7)}; titleRight=${b7.title.right}; priceRow y[${b7.priceRow.top}..${b7.priceRow.bottom}]`);
  ok(bl.every((c) => [...c.topTags, ...c.priceTags].every((t) => !t.clip && t.ws === 'nowrap')) && bl.every((c) => c.greenSelf.every((t) => Math.abs(t.rect.top - c.greenSelf[0].rect.top) <= 0.2)) && bl.every((c) => c.priceRowOldSlots === 0 && c.priceChildren === 1 + c.priceTags.filter((t) => t.text === '放心买').length), `${label} 标签不换行不裁切；价格行无旧绿窝/自产槽位，只保留售价(+ system 第二行放心买)`, `tags=${bl.reduce((n, c) => n + c.topTags.length + c.priceTags.length, 0)}`);
  ok(bl.every((c) => c.badges.left > c.card.left + c.card.width / 2 && c.name.right <= c.badges.left - 0.5) && bl.every((c) => c.badges.top >= c.card.top + 4 && c.badges.bottom <= c.priceRow.top + 0.5 && Math.abs(c.badges.right - c.title.right) <= 0.6), `${label} 右上角标签位于卡右半、与蛋名不重叠、整体在价格行之上且右对齐`, `s1 badges x[${b1.badges.left}..${b1.badges.right}] midX=${(b1.card.left + b1.card.width / 2).toFixed(1)}; s4 nameRight=${b4.name.right} < badgesLeft=${b4.badges.left}`);
  ok(bl.every((c) => c.nameFont === 13.5 && c.priceFont === 21), `${label} 名字 13.5px / 价格 21px 字号保持`, `name=${b1.nameFont}px price=${b1.priceFont}px`);
  ok(g.cardRects.every((c) => c.h === 135), `${label} 卡高仍为 135px`, [...new Set(g.cardRects.map((c) => c.h))].join('/'));
  const editBtns = await page.locator('[data-ann^="onsale-edit-"]').count();
  const delistBtns = await page.locator('[data-ann^="onsale-delist-"]').count();
  const cardBtnH = await page.locator('.lc-actions .btn').evaluateAll(els => els.map(e => +e.getBoundingClientRect().height.toFixed(1)));
  const editW = await page.locator('[data-ann="onsale-edit-s1"]').evaluate(e => +e.getBoundingClientRect().width.toFixed(1));
  ok(editBtns === 8 && delistBtns === 8 && Math.min(...cardBtnH) >= 36, `${label} 每卡都有改价/下架且按钮≥36px`, `edit=${editBtns} delist=${delistBtns} heights=${[...new Set(cardBtnH)].join('/')} editW=${editW}`);
  // ---------- v4 唯一核心：在售整卡 → 居中 dialog 弹窗（不是整页；底层在售列表留在 DOM 并被半透明遮罩压暗） ----------
  const forbidden = ['选择亲本', '更换亲本', '标注此蛋', '保存标注', '批量标注同类蛋', '编辑'];
  await page.evaluate(() => {
    window.__v4ListEl = document.querySelector('[data-ann="onsale-list"]');
    window.__v4ListEl.dataset.keep = 'yes';
    const p = document.querySelector('.page').getBoundingClientRect();
    window.__v4Page = { top: +p.top.toFixed(1), left: +p.left.toFixed(1), width: +p.width.toFixed(1), height: +p.height.toFixed(1) };
  });
  const detailSnapshot = async () => await page.evaluate(() => {
    const el = document.querySelector('[data-ann="egg-detail"]');
    if (!el) return null;
    const R = (node) => { if (!node) return null; const r = node.getBoundingClientRect(); return { left: +r.left.toFixed(1), right: +r.right.toFixed(1), top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), width: +r.width.toFixed(1), height: +r.height.toFixed(1) }; };
    const t = el.innerText.replace(/\s+/g, ' ').trim();
    const mask = document.querySelector('[data-ann="egg-detail-mask"]');
    const backdrop = document.querySelector('[data-ann="detail-backdrop"]');
    const close = document.querySelector('[data-ann="detail-close"]');
    const scrollEl = el.querySelector('[data-ann="detail-scroll"]');
    const footerEl = el.querySelector('[data-ann="detail-actions"]');
    const titleEl = el.querySelector('[data-ann="detail-title"]');
    const cs = getComputedStyle(el), bs = getComputedStyle(backdrop), ss = getComputedStyle(scrollEl);
    const dialogRect = el.getBoundingClientRect(), footerRect = footerEl.getBoundingClientRect();
    const list = document.querySelector('[data-ann="onsale-list"]');
    const cards = [...document.querySelectorAll('[data-ann^="onsale-card-"]')];
    const onScreen = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    const pr = document.querySelector('.page').getBoundingClientRect();
    const actionRects = [...footerEl.querySelectorAll('button')].map(R);
    const actionBtns = [...footerEl.querySelectorAll('button')].map((b) => b.innerText.trim());
    const allBtns = [...el.querySelectorAll('button')].map((b) => (b.innerText.trim() || b.getAttribute('aria-label') || '').trim());
    const clipped = [...el.querySelectorAll('.dt-bar h2,.dt-ro,.dt-mini strong,.dt-mini-sub,.dt-fact span,.dt-fact b,.dt-row .v,.dt-parent-head strong,.dt-nature,.dt-parent-traits,.dt-parent-measure,.dt-section h3')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent.trim().slice(0, 16));
    return {
      isDialog: document.querySelector('[role="dialog"][aria-modal="true"]') === el, role: el.getAttribute('role'), ariaModal: el.getAttribute('aria-modal'), labelledby: el.getAttribute('aria-labelledby'), labelledText: document.getElementById(el.getAttribute('aria-labelledby'))?.innerText.trim() || '',
      dialog: R(el), vw: innerWidth, vh: innerHeight, maxH: cs.maxHeight, maxHPx: parseFloat(cs.maxHeight), cssWidth: cs.width, bg: cs.backgroundColor, radius: cs.borderRadius, overflow: cs.overflow,
      backdropBg: bs.backgroundColor, backdrop: R(backdrop), mask: R(mask), close: { rect: R(close), label: close.getAttribute('aria-label'), text: close.innerText.trim(), tag: close.tagName },
      header: R(el.querySelector('.dt-bar')),
      footer: R(footerEl), footerH: Math.round(footerRect.height), footerInside: footerRect.left >= dialogRect.left - 0.5 && footerRect.right <= dialogRect.right + 0.5 && footerRect.bottom <= dialogRect.bottom + 0.5 && footerRect.top >= dialogRect.top,
      actionBtns, actionRects, allBtns, editables: el.querySelectorAll('input,textarea,select,[contenteditable="true"]').length,
      scroll: { overflowY: ss.overflowY, clientH: scrollEl.clientHeight, scrollH: scrollEl.scrollHeight },
      listStillSame: window.__v4ListEl === list, keepMark: list?.dataset.keep || '', listRect: R(list), cardsInDom: cards.length, cardsVisible: cards.filter((c) => onScreen(c.getBoundingClientRect())).length,
      pageRect: { top: +pr.top.toFixed(1), left: +pr.left.toFixed(1), width: +pr.width.toFixed(1), height: +pr.height.toFixed(1) }, pageBefore: window.__v4Page,
      activeAnn: document.activeElement?.getAttribute('data-ann') || document.activeElement?.tagName || '',
      id: el.dataset.eggId, source: el.dataset.labelSource, text: t, title: titleEl.innerText.trim(), readonly: el.querySelector('[data-ann="detail-readonly"]').innerText.trim(), labelSourceText: el.querySelector('[data-ann="detail-label-source"]').innerText.trim(), trust: el.querySelector('[data-ann="detail-trust"]')?.innerText.trim() || '', trustNote: el.querySelector('[data-ann="detail-trust-note"]')?.innerText.trim() || '', obtained: el.querySelector('[data-ann="detail-obtained"]').innerText.trim(), price: el.querySelector('[data-ann="detail-price"]').innerText.trim(), parents: el.querySelector('[data-ann="detail-parents"]').innerText.replace(/\s+/g, ' ').trim(), parentCards: el.querySelectorAll('[data-ann="detail-parents"] .dt-parent').length, clipped, badImgs: [...el.querySelectorAll('img')].filter((i) => !i.complete || !i.naturalWidth).length, docW: document.documentElement.scrollWidth,
    };
  });
  await page.locator('[data-egg-id="s1"] .measure').click();
  await page.waitForTimeout(60);
  let dt = await detailSnapshot();
  console.log(`DIALOG ${label} role=${dt.role}/${dt.ariaModal} labelledby=${dt.labelledby}->${dt.labelledText} panel=${dt.dialog.width}x${dt.dialog.height} at [${dt.dialog.left},${dt.dialog.top}]..[${dt.dialog.right},${dt.dialog.bottom}] widthStyle=${dt.cssWidth} maxH=${dt.maxH} bg=${dt.bg} radius=${dt.radius} close=${dt.close.rect.width}x${dt.close.rect.height} aria='${dt.close.label}' | backdrop=${dt.backdropBg} ${dt.backdrop.width}x${dt.backdrop.height} | list same=${dt.listStillSame} keep=${dt.keepMark} cardsVisible=${dt.cardsVisible}/${dt.cardsInDom} | active=${dt.activeAnn}`);
  ok(dt && dt.isDialog && dt.role === 'dialog' && dt.ariaModal === 'true' && dt.labelledby === 'detail-title' && dt.labelledText === '蛋详情', `${label} 点 s1 卡面正文 → 弹出 [role=dialog][aria-modal=true]，aria-labelledby→蛋详情（不是整页）`, dt ? `${dt.role}/${dt.ariaModal}/${dt.labelledby}->${dt.labelledText}` : 'missing');
  ok(dt.dialog.width < dt.vw && dt.dialog.left >= 16 && dt.vw - dt.dialog.right >= 16 && Math.abs(dt.dialog.width - (dt.vw - 32)) <= 0.6 && dt.dialog.top > 0 && dt.dialog.bottom < dt.vh, `${label} 弹窗居中、左右留白≥16px、上下不顶满（背景可见）`, `panel x[${dt.dialog.left}..${dt.dialog.right}] w=${dt.dialog.width} in vw=${dt.vw}; y[${dt.dialog.top}..${dt.dialog.bottom}] in vh=${dt.vh}; margins L/R=${dt.dialog.left}/${(dt.vw - dt.dialog.right).toFixed(1)}`);
  ok(Math.abs(dt.maxHPx - 0.85 * dt.vh) <= 1 && dt.dialog.height <= 0.85 * dt.vh + 2 && dt.bg === 'rgb(255, 255, 255)' && dt.radius === '18px' && dt.overflow === 'hidden', `${label} 弹窗白底圆角 max-height:85dvh（内容高度 ≤ 上限）`, `maxH=${dt.maxH} (${dt.maxHPx}px=85%×${dt.vh}); panelH=${dt.dialog.height}px; bg=${dt.bg}; radius=${dt.radius}; overflow=${dt.overflow}`);
  ok(dt.backdrop && dt.backdrop.left === 0 && dt.backdrop.top === 0 && dt.backdrop.width === dt.vw && dt.backdrop.height === dt.vh && dt.backdropBg === 'rgba(15, 23, 42, 0.42)' && dt.mask && dt.mask.width === dt.vw && dt.mask.height === dt.vh, `${label} 半透明遮罩覆盖整屏、压暗底层（不是替换页面）`, `backdrop ${dt.backdrop.width}x${dt.backdrop.height} ${dt.backdropBg} (alpha 0.42)`);
  ok(dt.close.tag === 'BUTTON' && dt.close.rect.width === 44 && dt.close.rect.height === 44 && dt.close.label === '关闭' && dt.close.text === '×', `${label} 弹窗右上关闭 X：44×44px、aria-label=关闭`, `${dt.close.text} ${dt.close.rect.width}x${dt.close.rect.height} aria='${dt.close.label}'`);
  ok(dt.listStillSame && dt.keepMark === 'yes' && dt.listRect && dt.listRect.width === dt.vw - 20 && dt.listRect.height > 0 && dt.cardsInDom === 8 && dt.cardsVisible === 8 && dt.pageRect.top === dt.pageBefore.top && dt.pageRect.left === dt.pageBefore.left && dt.pageRect.width === dt.pageBefore.width && dt.pageRect.height === dt.pageBefore.height, `${label} 弹窗打开时底层在售列表仍是同一 DOM 节点（8 卡有尺寸/可见）且页面 chrome 布局未变`, `sameNode=${dt.listStillSame} keep=${dt.keepMark} list=${dt.listRect.width}x${dt.listRect.height} cards=${dt.cardsVisible}/${dt.cardsInDom}; page=${dt.pageRect.top}/${dt.pageRect.width}x${dt.pageRect.height}=before`);
  ok(dt.activeAnn === 'egg-detail', `${label} 打开后焦点进入弹窗（dialog 获得焦点）`, `active=${dt.activeAnn}`);
  ok(dt.id === 's1' && dt.title === '蛋详情' && dt.readonly === '已标注，信息只读' && dt.source === 'system', `${label} 点 s1 卡面正文 → 蛋详情弹窗只读（系统标注）`, dt ? `${dt.title} / ${dt.readonly} / ${dt.labelSourceText}` : 'missing');
  ok(dt.labelSourceText === '系统标注' && dt.trust === '放心买' && dt.trustNote === '放心买：系统全程追踪记录，性格资质不会出错。', `${label} 弹窗 s1：标注来源 系统标注 + 放心买标签/说明（按用户口径，不是保证承诺）`, `${dt.labelSourceText} / ${dt.trust} / ${dt.trustNote}`);
  ok(dt.obtained === '2026-12-19 21:08' && dt.price === '45 分' && dt.text.includes('身高') && dt.text.includes('0.430 m') && dt.text.includes('体重') && dt.text.includes('18.800 kg') && dt.text.includes('声音') && dt.text.includes('婉转声') && dt.text.includes('获取时间'), `${label} 弹窗 s1 展示规格/声音/获取时间/当前售价`, `${dt.obtained} | ${dt.price}`);
  ok(dt.parentCards === 2 && dt.parents.includes('亲本信息') && dt.parents.includes('母') && dt.parents.includes('公') && dt.parents.includes('布是石') && dt.parents.includes('火豆丁'), `${label} 弹窗 s1 有只读亲本信息（2 张样例卡，无操作按钮）`, dt.parents.slice(0, 64));
  ok(forbidden.every((w) => !dt.text.includes(w)) && JSON.stringify(dt.actionBtns) === JSON.stringify(['改价', '下架']) && dt.allBtns.length === 3 && dt.allBtns[0] === '×' && dt.allBtns[1] === '改价' && dt.allBtns[2] === '下架' && dt.editables === 0, `${label} 弹窗无选择/更换亲本、无标注/保存/批量标注/编辑入口，无输入控件；整层仅 × 关闭 + 底部 改价、下架`, `allBtns=${JSON.stringify(dt.allBtns)} editables=${dt.editables}`);
  ok(dt.footerInside && dt.footerH >= 60 && dt.actionRects.every((b) => b.height === 44) && dt.actionRects.every((b) => b.left >= dt.dialog.left && b.right <= dt.dialog.right && b.bottom <= dt.dialog.bottom + 0.5), `${label} 弹窗底部动作栏在面板内：仅两按钮各 44px 高、不跑出面板`, `footer y[${dt.footer.top}..${dt.footer.bottom}] panel y[${dt.dialog.top}..${dt.dialog.bottom}] footerH=${dt.footerH} actions=${dt.actionRects.map((b) => b.width + 'x' + b.height).join('/')}`);
  ok(dt.clipped.length === 0 && dt.badImgs === 0 && dt.docW === width && dt.scroll.overflowY === 'auto', `${label} 弹窗正文无裁切/坏图/横向溢出，内部滚动容器 overflow-y:auto`, `clipped=${JSON.stringify(dt.clipped)} badImgs=${dt.badImgs} docW=${dt.docW}/${width} overflowY=${dt.scroll.overflowY}`);
  // 内容区可滚动实测：把面板临时压到 240px（只在本断言内改 inline max-height，随即还原），正文应出现可滚动距离且底部动作栏仍在面板内
  const scrollProbe = await page.evaluate(() => {
    const el = document.querySelector('[data-ann="egg-detail"]');
    const oldMax = el.style.maxHeight;
    el.style.maxHeight = '240px';
    const sc = el.querySelector('[data-ann="detail-scroll"]');
    const clientH = sc.clientHeight, scrollH = sc.scrollHeight;
    sc.scrollTop = 9999;
    const topAfter = sc.scrollTop;
    const d = el.getBoundingClientRect(), f = el.querySelector('[data-ann="detail-actions"]').getBoundingClientRect();
    const res = { clientH, scrollH, topAfter, footerInside: f.bottom <= d.bottom + 0.5 && f.top >= d.top };
    el.style.maxHeight = oldMax;
    sc.scrollTop = 0;
    return res;
  });
  console.log(`DIALOG-SCROLL ${label} tempMaxH=240px inner clientH=${scrollProbe.clientH} scrollH=${scrollProbe.scrollH} scrolledTo=${scrollProbe.topAfter} footerInside=${scrollProbe.footerInside}`);
  ok(scrollProbe.scrollH > scrollProbe.clientH && scrollProbe.topAfter > 0 && scrollProbe.topAfter <= scrollProbe.scrollH - scrollProbe.clientH + 1 && scrollProbe.footerInside, `${label} 超高度时仅正文区内部滚动，底部动作栏仍固定在面板内`, `内区 ${scrollProbe.clientH}px / 内容 ${scrollProbe.scrollH}px → scrollTop=${scrollProbe.topAfter}; footerInside=${scrollProbe.footerInside}`);
  await page.keyboard.press('Escape');
  ok((await count(page, '[data-ann="egg-detail"]')) === 0 && (await count(page, '[data-ann="egg-detail-mask"]')) === 0 && (await count(page, '[data-ann="onsale-list"]')) === 1 && (await count(page, '[data-ann="price-sheet"]')) === 0 && (await page.locator('[data-ann="onsale-list"]').getAttribute('data-keep')) === 'yes', `${label} Esc 关闭蛋详情弹窗回原在售页（无浮层残留，列表节点仍在）`);
  // 点蛋图（非按钮区域）也能进详情；manual 蛋无放心买；X 关闭
  await page.locator('[data-egg-id="s2"] .egg-wrap').click();
  await page.waitForTimeout(40);
  dt = await detailSnapshot();
  ok(dt && dt.id === 's2' && dt.source === 'manual' && dt.labelSourceText === '手动标注' && dt.trust === '' && dt.trustNote === '' && forbidden.every((w) => !dt.text.includes(w)) && JSON.stringify(dt.actionBtns) === JSON.stringify(['改价', '下架']) && dt.isDialog && dt.keepMark === 'yes', `${label} 点蛋图进 dialog 弹窗；manual 蛋 s2：手动标注、无放心买标签/说明，底部仍仅改价/下架，底层列表仍同节点`, dt ? `${dt.labelSourceText} trust='${dt.trust}' sameNode=${dt.listStillSame}` : 'missing');
  await page.locator('[data-ann="detail-close"]').click();
  ok((await count(page, '[data-ann="egg-detail"]')) === 0 && (await count(page, '[data-ann="egg-detail-mask"]')) === 0 && (await count(page, '[data-ann="onsale-list"]')) === 1 && (await count(page, '[data-ann^="onsale-card-"]')) === 8 && (await page.locator('[data-ann="onsale-list"]').getAttribute('data-keep')) === 'yes', `${label} 右上 X 关闭弹窗回原在售列表（列表节点/8 卡仍在）`);
  // 点半透明遮罩（左上角，不在面板内）关闭
  await page.locator('[data-egg-id="s1"] .egg-wrap').click();
  await page.waitForTimeout(40);
  ok((await count(page, '[data-ann="egg-detail"]')) === 1 && (await page.locator('[data-ann="detail-backdrop"]').isVisible()), `${label} 再点 s1 蛋图打开弹窗，遮罩按钮可见`);
  await page.locator('[data-ann="detail-backdrop"]').click({ position: { x: 4, y: 4 } });
  await page.waitForTimeout(40);
  ok((await count(page, '[data-ann="egg-detail"]')) === 0 && (await count(page, '[data-ann="onsale-list"]')) === 1 && (await page.locator('[data-ann="onsale-list"]').getAttribute('data-keep')) === 'yes', `${label} 点遮罩（面板外）关闭弹窗回原在售列表`);
  // 弹窗底部改价 → 现有改价浮层；保存后弹窗内售价与背后卡价同步；浮层内无冗余查看详情
  await page.locator('[data-egg-id="s1"] .egg-wrap').click();
  await page.waitForTimeout(40);
  await page.locator('[data-ann="detail-edit"]').click();
  await page.waitForTimeout(40);
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '改价 · 布是石' && (await txt(page, '[data-ann="price-sheet-sub"]')) === '正在售卖 45 分' && await page.locator('#price-input').inputValue() === '45' && (await count(page, '[data-ann="egg-detail"]')) === 1, `${label} 弹窗底部「改价」→ 打开现有改价浮层（预填 45，弹窗保留在浮层下）`);
  ok((await count(page, '[data-ann="price-view-detail"]')) === 0 && (await count(page, '.view-detail')) === 0 && !(await txt(page, '[data-ann="price-sheet"]')).includes('查看详情'), `${label} 改价浮层已移除冗余「查看详情」假入口（无 price-view-detail/.view-detail/文案）`);
  await page.locator('#price-input').fill('48');
  await page.locator('[data-ann="price-confirm"]').click();
  await page.waitForTimeout(40);
  dt = await detailSnapshot();
  ok(dt && dt.id === 's1' && dt.price === '48 分' && dt.isDialog && (await txt(page, '#toast')) === '已改价为 48 分' && (await count(page, '[data-ann="price-sheet"]')) === 0, `${label} 弹窗内改价保存 48 分 → toast 且仍回弹窗，只读售价更新为 48 分`, dt ? dt.price : 'missing');
  ok(norm(await txt(page, '[data-ann="onsale-price-s1"]')) === '48 分', `${label} 弹窗改价 48 分后背后 s1 卡价同步 48 分（未关闭弹窗时已更新）`);
  await page.locator('[data-ann="detail-close"]').click();
  ok((await count(page, '[data-ann="egg-detail"]')) === 0 && norm(await txt(page, '[data-ann="onsale-price-s1"]')) === '48 分' && (await count(page, '[data-ann="onsale-list"]')) === 1, `${label} 关闭弹窗后仍在原在售列表，s1 卡售 48 分`);
  // 重新载入初始态；从弹窗下架 s3
  await page.goto(url + '?state=shelf', { waitUntil: 'load' });
  await waitImg(page);
  await page.locator('[data-egg-id="s3"] .traits').click();
  await page.waitForTimeout(40);
  dt = await detailSnapshot();
  ok(dt && dt.id === 's3' && dt.source === 'manual' && dt.isDialog, `${label} 点卡面特征行（非按钮）→ 打开 s3 蛋详情弹窗`);
  await page.locator('[data-ann="detail-delist"]').click();
  ok((await count(page, '[data-ann="egg-detail"]')) === 0 && (await count(page, '[data-ann="egg-detail-mask"]')) === 0 && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '7' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '9' && (await txt(page, '#toast')) === '已下架，可在备货仓库重新上架' && (await count(page, '[data-ann="warehouse-row-s3"]')) === 1 && norm(await txt(page, '[data-ann="warehouse-lastprice-s3"]')) === '上次定价 30 分' && (await count(page, '[data-ann="onsale-card-s3"]')) === 0, `${label} 弹窗底部「下架」s3 → 弹窗关闭回货架备货子页（备货 9 / 在售 7），保留上次定价 30 分`);
  await page.goto(url + '?state=shelf', { waitUntil: 'load' });
  await waitImg(page);

  // ---------- 改价浮层 ----------
  await page.locator('[data-ann="onsale-edit-s1"]').click();
  await page.waitForTimeout(40);
  ok((await count(page, '[data-ann="egg-detail"]')) === 0 && (await count(page, '[data-ann="price-sheet"]')) === 1, `${label} 点卡内「改价」直接开改价浮层，不误触发蛋详情`);
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '改价 · 布是石' && (await txt(page, '[data-ann="price-sheet-sub"]')) === '正在售卖 45 分', `${label} 改价浮层标题/当前价`, `${await txt(page, '[data-ann="price-sheet-title"]')} | ${await txt(page, '[data-ann="price-sheet-sub"]')}`);
  ok(await page.locator('#price-input').inputValue() === '45' && await page.evaluate(() => document.activeElement && document.activeElement.id === 'price-input'), `${label} 改价输入预填 45 并聚焦`);
  ok((await txt(page, '[data-ann="price-sheet-summary"]')).includes('固执 · 大块头 · 婉转声') && !(await txt(page, '[data-ann="price-sheet"]')).includes('查看详情') && (await count(page, '[data-ann="price-view-detail"]')) === 0 && !(await page.locator('body').innerText()).includes('查看详情'), `${label} 改价浮层摘要只读信息；冗余「查看详情」入口已移除（无假 toast/按钮）`);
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
  ok((await count(page, '[data-ann="egg-detail"]')) === 0 && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '7' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '9' && (await txt(page, '#toast')) === '已下架，可在备货仓库重新上架', `${label} 点卡内「下架」直接下架不误触发详情；自动切备货且计数 7/9`, `toast=${await txt(page, '#toast')}`);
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
  // ---------- v3：搜索框前「全选上架」主操作按钮，工具条仍单行不溢出 ----------
  const tb = await page.evaluate(() => {
    const r = (el) => { const x = el.getBoundingClientRect(); return { left: +x.left.toFixed(1), right: +x.right.toFixed(1), top: +x.top.toFixed(1), bottom: +x.bottom.toFixed(1), width: +x.width.toFixed(1), height: +x.height.toFixed(1) }; };
    const btn = document.querySelector('[data-ann="warehouse-all-list"]');
    const input = document.getElementById('warehouse-search');
    const filter = document.querySelector('[data-ann="warehouse-filters"]');
    const tools = document.querySelector('[data-ann="warehouse-tools"]');
    const cs = getComputedStyle(input), bs = getComputedStyle(btn);
    const cv = document.createElement('canvas').getContext('2d'); cv.font = cs.font;
    const textWidth = cv.measureText(input.placeholder).width;
    const avail = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const chips = [...filter.querySelectorAll('.chip-btn')].map((c) => ({ text: c.textContent.trim(), rect: r(c), clip: c.scrollWidth > c.clientWidth + 1 }));
    return { btn: { ...r(btn), text: btn.textContent.trim(), disabled: btn.disabled, clip: btn.scrollWidth > btn.clientWidth + 1, bg: bs.backgroundColor, color: bs.color, fontWeight: bs.fontWeight }, input: r(input), filter: r(filter), tools: r(tools), placeholder: { textWidth: +textWidth.toFixed(1), avail: +avail.toFixed(1), fits: textWidth <= avail + 0.5 }, chips, toolsScroll: tools.scrollWidth, toolsClient: tools.clientWidth, inputValue: input.value };
  });
  console.log(`TOOLBAR ${label} allBtn="${tb.btn.text}" x[${tb.btn.left}..${tb.btn.right}] y[${tb.btn.top}..${tb.btn.bottom}] ${tb.btn.width}x${tb.btn.height} bg=${tb.btn.bg} | search x[${tb.input.left}..${tb.input.right}] w=${tb.input.width} | filters x[${tb.filter.left}..${tb.filter.right}] chips=${tb.chips.map((c) => c.text).join('/')} | placeholderTextW=${tb.placeholder.textWidth} avail=${tb.placeholder.avail} fits=${tb.placeholder.fits}`);
  ok(tb.btn.text === '全选上架' && tb.btn.height === 36 && tb.btn.width === 64 && !tb.btn.disabled && !tb.btn.clip, `${label} 备货初始有可见「全选上架」36px 按钮且文字完整`, `"${tb.btn.text}" ${tb.btn.width}x${tb.btn.height} disabled=${tb.btn.disabled} clip=${tb.btn.clip}`);
  ok(tb.btn.bg === 'rgb(5, 150, 105)' && tb.btn.color === 'rgb(255, 255, 255)' && tb.btn.fontWeight === '700', `${label} 全选上架 为主操作绿色`, `bg=${tb.btn.bg} color=${tb.btn.color} weight=${tb.btn.fontWeight}`);
  ok(tb.btn.left < tb.input.left && tb.btn.right <= tb.input.left - 3 && tb.input.right <= tb.filter.left - 3 && tb.filter.right <= tb.tools.right + 0.5, `${label} 工具条顺序 全选上架→搜索框→筛选 chips，互不重叠`, `btnRight=${tb.btn.right} < inputLeft=${tb.input.left}; inputRight=${tb.input.right} < filterLeft=${tb.filter.left}; filterRight=${tb.filter.right} = toolsRight=${tb.tools.right}`);
  ok(tb.placeholder.fits && tb.chips.every((c) => !c.clip && c.text && c.rect.height === 36) && tb.toolsScroll === tb.toolsClient, `${label} 搜索占位/筛选 chips 文字不裁切，工具条不溢出`, `placeholder ${tb.placeholder.textWidth}<=${tb.placeholder.avail}px; chips=${tb.chips.map((c) => c.text + (c.clip ? ' CLIP' : '') + ' ' + c.rect.width + 'x' + c.rect.height).join(', ')}; toolsScroll=${tb.toolsScroll}/${tb.toolsClient}`);

  // ---------- v3 新增 B：备货行 system 蛋同样显示「放心买」，manual 不显示；行高 59–62 不变 ----------
  const wt = await page.evaluate(() => {
    const r = (el) => { const x = el.getBoundingClientRect(); return { left: +x.left.toFixed(1), right: +x.right.toFixed(1), top: +x.top.toFixed(1), bottom: +x.bottom.toFixed(1) }; };
    return [...document.querySelectorAll('[data-ann^="warehouse-row-"]')].map((row) => {
      const title = row.querySelector('.stock-title');
      return { id: row.dataset.eggId, source: row.dataset.labelSource, h: +row.getBoundingClientRect().height.toFixed(1), titleClip: title.scrollWidth > title.clientWidth + 1, tags: [...title.querySelectorAll('.tag')].map((t) => ({ text: t.textContent.trim(), cls: t.className, rect: r(t), clip: t.scrollWidth > t.clientWidth + 1 })) };
    });
  });
  const ws = wt.filter((r) => r.source === 'system'), wm = wt.filter((r) => r.source === 'manual');
  console.log(`TRUSTROW ${label} ` + wt.map((r) => `${r.id}:${r.source} h=${r.h} [${r.tags.map((t) => t.text + '(' + t.rect.left + '..' + t.rect.right + ')').join(' ')}]`).join(' | '));
  ok(JSON.stringify(ws.map((r) => r.id)) === JSON.stringify(['w1', 'w3', 'w5', 'w6']) && JSON.stringify(wm.map((r) => r.id)) === JSON.stringify(['w2', 'w4', 'w7', 'w8']), `${label} 备货 labelSource：system=w1/w3/w5/w6，manual=w2/w4/w7/w8（全部已标注）`);
  ok(ws.every((r) => r.tags.filter((t) => t.text === '放心买').length === 1 && r.tags[r.tags.length - 1].text === '放心买' && r.tags.every((t) => !t.clip && Math.abs(t.rect.top - r.tags[0].rect.top) <= 0.2) && r.tags.every((t) => t.rect.right <= 365 + 0.5)) && wm.every((r) => r.tags.every((t) => t.text !== '放心买')), `${label} 备货行：system 蛋在名称/绿窝自产同行右侧显示放心买（不换行不裁切），manual 无放心买`, `system trust=${ws.map((r) => r.tags.filter((t) => t.text === '放心买').length).join('/')}; manual trust=${wm.reduce((n, r) => n + r.tags.filter((t) => t.text === '放心买').length, 0)}`);
  ok(wt.every((r) => r.h >= 59 && r.h <= 62 && !r.titleClip), `${label} 放心买加入后备货行高仍 59–62px 且标题行不裁切`, `rowH=${[...new Set(wt.map((r) => r.h))].join('/')}; titleClips=${wt.filter((r) => r.titleClip).length}`);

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
  ok(!(await page.locator('[data-ann="warehouse-all-list"]').isDisabled()), `${label} 搜索有结果（2 条）时「全选上架」可点`);
  await page.locator('#warehouse-search').fill('zzz');
  ok((await count(page, '[data-ann^="warehouse-row-"]')) === 0 && (await txt(page, '[data-ann="warehouse-no-match"]')).includes('没有符合条件的备货') && (await txt(page, '[data-ann="warehouse-clear-filters"]')) === '清空筛选', `${label} 搜索无命中空态+清空筛选`, norm(await txt(page, '[data-ann="warehouse-no-match"]')));
  ok(await page.locator('[data-ann="warehouse-all-list"]').isDisabled() && (await txt(page, '[data-ann="warehouse-all-list"]')) === '全选上架', `${label} 搜索无结果（命中 0）时「全选上架」disabled 且文字完整`);
  await page.locator('[data-ann="warehouse-clear-filters"]').click();
  ok((await count(page, '[data-ann^="warehouse-row-"]')) === 8 && (await page.locator('#warehouse-search').inputValue()) === '', `${label} 清空筛选恢复 8 行与空搜索框`);
  ok(!(await page.locator('[data-ann="warehouse-all-list"]').isDisabled()), `${label} 清空筛选后「全选上架」恢复可点`);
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

  // ---------- v3 全选上架：当前搜索/筛选结果一键选中 + 统一定价批量上架闭环 ----------
  const idsInDom = async () => await page.locator('[data-ann^="warehouse-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-ann').replace('warehouse-row-', '')));
  const checkedIds = async () => await page.locator('[data-ann^="warehouse-check-"]').evaluateAll((els) => els.filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.getAttribute('data-ann').replace('warehouse-check-', '')));
  await page.goto(url + '?state=warehouse', { waitUntil: 'load' });
  await waitImg(page);
  // 前置：先手动勾选 w1（它不在接下来的搜索结果里），验证全选只取当前命中、替换旧选中
  await page.locator('[data-ann="warehouse-check-w1"]').click();
  ok((await txt(page, '[data-ann="warehouse-batch-count"]')) === '已选 1 颗', `${label} 全选上架前置：手动勾选 w1 已选 1 颗`);
  await page.locator('#warehouse-search').fill('小不点');
  let sr = await idsInDom();
  ok(JSON.stringify(sr) === JSON.stringify(['w2', 'w5', 'w6']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 3 / 8 颗', `${label} 搜索体型「小不点」命中 3 条：w2/w5/w6`, `${sr.join(',')} | ${await txt(page, '[data-ann="warehouse-hit-count"]')}`);
  ok(!(await page.locator('[data-ann="warehouse-all-list"]').isDisabled()) && (await txt(page, '[data-ann="warehouse-all-list"]')) === '全选上架', `${label} 搜索有结果（3 条）时「全选上架」可点、文字完整`);
  const tbSearch = await page.evaluate(() => {
    const r = (el) => { const x = el.getBoundingClientRect(); return { left: +x.left.toFixed(1), right: +x.right.toFixed(1), width: +x.width.toFixed(1) }; };
    const btn = document.querySelector('[data-ann="warehouse-all-list"]'), input = document.getElementById('warehouse-search'), filter = document.querySelector('[data-ann="warehouse-filters"]');
    return { btn: r(btn), input: r(input), filter: r(filter), clip: btn.scrollWidth > btn.clientWidth + 1, disabled: btn.disabled };
  });
  console.log(`TOOLBAR-SEARCH ${label} query=小不点 hits=3/8 allBtn x[${tbSearch.btn.left}..${tbSearch.btn.right}] w=${tbSearch.btn.width} < search x[${tbSearch.input.left}..${tbSearch.input.right}] w=${tbSearch.input.width} < filters x[${tbSearch.filter.left}..${tbSearch.filter.right}] clip=${tbSearch.clip}`);
  ok(tbSearch.btn.left < tbSearch.input.left && tbSearch.btn.right <= tbSearch.input.left - 3 && tbSearch.input.right <= tbSearch.filter.left - 3 && !tbSearch.clip && !tbSearch.disabled, `${label} 搜索态：全选上架仍在搜索框左侧、不裁切且可点`, `btnRight=${tbSearch.btn.right} < searchLeft=${tbSearch.input.left}; searchRight=${tbSearch.input.right} < filtersLeft=${tbSearch.filter.left}`);
  await page.locator('[data-ann="warehouse-all-list"]').click();
  await page.waitForTimeout(40);
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '批量上架 3 颗' && (await txt(page, '[data-ann="price-sheet-sub"]')) === '填统一售价后上架' && (await txt(page, '[data-ann="price-confirm"]')) === '上架 3 颗', `${label} 点「全选上架」一步打开统一售价批量浮层：标题=批量上架 3 颗（=命中数）`, `${await txt(page, '[data-ann="price-sheet-title"]')} / ${await txt(page, '[data-ann="price-confirm"]')}`);
  ok((await txt(page, '[data-ann="price-sheet-summary"]')).includes('3 颗待上架') && (await txt(page, '[data-ann="price-sheet-summary"]')).includes('火豆丁、可立鸡、可爱猿') && await page.locator('#price-input').inputValue() === '' && (await count(page, '[data-ann="price-last-hint"]')) === 0, `${label} 浮层摘要=命中的 3 颗名称，统一售价输入为空不伪造建议价`, norm(await txt(page, '[data-ann="price-sheet-summary"]')));
  const underChecked = await checkedIds();
  ok(JSON.stringify(underChecked) === JSON.stringify(['w2', 'w5', 'w6']) && JSON.stringify(await idsInDom()) === JSON.stringify(['w2', 'w5', 'w6']), `${label} 全选后浮层下仅命中 3 行全部勾选（S.selected 仅命中 ids；此前手动 w1 已被替换）`, `selected=${underChecked.join(',')} visible=${(await idsInDom()).join(',')}`);
  console.log(`SELECT-ALL ${label} query=小不点 hitIds=${sr.join(',')} selected=${underChecked.join(',')} previousManualW1=replaced`);
  await page.locator('[data-ann="price-cancel"]').click();
  const afterCancel = await checkedIds();
  ok((await count(page, '[data-ann="price-sheet"]')) === 0 && (await page.locator('#warehouse-search').inputValue()) === '小不点' && JSON.stringify(afterCancel) === JSON.stringify(['w2', 'w5', 'w6']) && (await txt(page, '[data-ann="warehouse-batch-count"]')) === '已选 3 颗' && (await txt(page, '[data-ann="warehouse-batch-button"]')) === '批量上架' && (await count(page, '.stock-row.selected')) === 3, `${label} 取消批量浮层保留已全选状态：搜索词还在、3 行全勾、批量栏「已选 3 颗」+「批量上架」`, afterCancel.join(','));
  await page.locator('#warehouse-search').fill('');
  const checkedAll = await checkedIds();
  ok(JSON.stringify(checkedAll) === JSON.stringify(['w2', 'w5', 'w6']) && (await count(page, '[data-ann^="warehouse-row-"]')) === 8 && (await page.locator('[data-ann="warehouse-check-w1"]').getAttribute('aria-checked')) === 'false' && (await txt(page, '[data-ann="warehouse-batch-count"]')) === '已选 3 颗', `${label} 清空搜索：8 行中仅命中 w2/w5/w6 被勾，未命中 w1/w3/w4/w7/w8 均未勾（只选当前结果）`, `checked=${checkedAll.join(',')}`);
  await page.locator('#warehouse-search').fill('小不点');
  await page.locator('[data-ann="warehouse-all-list"]').click();
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '批量上架 3 颗', `${label} 再次点全选上架重新打开统一售价浮层（3 颗）`);
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await count(page, '[data-ann="price-error"]')) === 1 && (await txt(page, '[data-ann="price-error"]')) === '请输入大于 0 的整数售价' && (await count(page, '[data-ann="price-sheet"]')) === 1, `${label} 全选后批量浮层空价原位报错不关`);
  await page.locator('#price-input').fill('45');
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await txt(page, '#toast')) === '已上架 3 颗，售价 45 分' && (await count(page, '[data-ann="price-sheet"]')) === 0 && (await count(page, '[data-ann="onsale-list"]')) === 1, `${label} 全选 3 颗填统一 45 分确认 → toast「已上架 3 颗，售价 45 分」、关浮层、回在售`, await txt(page, '#toast'));
  ok((await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '11' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '5' && (await txt(page, '[data-ann="hub-nav"] [data-hub="货架"]')).replace(/\s+/g, '') === '货架11', `${label} 全选上架 3 颗后：在售 8→11、备货 8→5、换蛋货架计数 11`);
  ok((await count(page, '[data-ann^="onsale-card-"]')) === 11 && norm(await txt(page, '[data-ann="onsale-price-w2"]')) === '45 分' && norm(await txt(page, '[data-ann="onsale-price-w5"]')) === '45 分' && norm(await txt(page, '[data-ann="onsale-price-w6"]')) === '45 分' && (await count(page, '[data-ann="warehouse-batch-bar"]')) === 0 && (await count(page, '[data-ann="onsale-card-s1"]')) === 1, `${label} 命中 w2/w5/w6 全部出现在在售且同价 45 分，批量栏消失；其余在售仍在`);
  ok(norm(await txt(page, '[data-ann="onsale-badges-w2"]')) === '自产' && norm(await txt(page, '[data-ann="onsale-badges-w5"]')) === '自产' && norm(await txt(page, '[data-ann="onsale-badges-w6"]')) === '绿窝 自产' && (await count(page, '[data-ann="onsale-trust-w5"]')) === 1 && (await count(page, '[data-ann="onsale-trust-w6"]')) === 1 && (await count(page, '[data-ann="onsale-trust-w2"]')) === 0, `${label} 上架后徽标/来源保留：w2 manual 自产无放心买；w5 system 自产+放心买；w6 system 绿窝+自产+放心买`);
  // 滚动位置保持（11 条在售后列表可滚）：滚到 80 → 打开弹窗 → Esc 关闭，页面 scrollTop 仍 80、列表是同一 DOM 节点
  await page.evaluate(() => { const p = document.querySelector('.page'); p.scrollTop = 80; window.__v4ScrollList = document.querySelector('[data-ann="onsale-list"]'); window.__v4ScrollList.dataset.scrollKeep = 'yes'; });
  const scrollState0 = await page.evaluate(() => ({ scrollTop: document.querySelector('.page').scrollTop, scrollH: document.querySelector('.page').scrollHeight, clientH: document.querySelector('.page').clientHeight }));
  await page.evaluate(() => document.querySelector('[data-egg-id="s2"] .measure').click());
  await page.waitForTimeout(60);
  const scrollOpen = await page.evaluate(() => ({ open: !!document.querySelector('[data-ann="egg-detail"]'), scrollTop: document.querySelector('.page').scrollTop, sameList: window.__v4ScrollList === document.querySelector('[data-ann="onsale-list"]'), cards: document.querySelectorAll('[data-ann^="onsale-card-"]').length }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  const scrollClosed = await page.evaluate(() => ({ open: !!document.querySelector('[data-ann="egg-detail"]'), scrollTop: document.querySelector('.page').scrollTop, sameList: window.__v4ScrollList === document.querySelector('[data-ann="onsale-list"]'), keep: document.querySelector('[data-ann="onsale-list"]')?.dataset.scrollKeep, cards: document.querySelectorAll('[data-ann^="onsale-card-"]').length }));
  console.log(`SCROLL-RESTORE ${label} page scrollH=${scrollState0.scrollH} clientH=${scrollState0.clientH} initialTop=${scrollState0.scrollTop} openTop=${scrollOpen.scrollTop} closedTop=${scrollClosed.scrollTop} open=${scrollOpen.open}/${scrollClosed.open} sameList=${scrollOpen.sameList}/${scrollClosed.sameList} cards=${scrollClosed.cards} keep=${scrollClosed.keep}`);
  ok(scrollState0.scrollTop === 80 && scrollState0.scrollH > scrollState0.clientH && scrollOpen.open && scrollOpen.scrollTop === 80 && scrollOpen.sameList && scrollOpen.cards === 11 && !scrollClosed.open && scrollClosed.scrollTop === 80 && scrollClosed.sameList && scrollClosed.keep === 'yes' && scrollClosed.cards === 11, `${label} 滚动到 80px 后打开/ Esc 关闭蛋详情弹窗：页面 scrollTop 保持 80，在售列表仍是同一 DOM（11 卡）未重渲染`, `scrollH=${scrollState0.scrollH}/clientH=${scrollState0.clientH} top=${scrollState0.scrollTop}→${scrollOpen.scrollTop}→${scrollClosed.scrollTop}`);
  await page.locator('[data-ann="shelf-tab-warehouse"]').click();
  let restRows = await idsInDom();
  ok(JSON.stringify(restRows) === JSON.stringify(['w1', 'w3', 'w4', 'w7', 'w8']) && (await page.locator('#warehouse-search').inputValue()) === '' && (await page.locator('[data-ann="warehouse-filter-all"]').getAttribute('aria-pressed')) === 'true' && (await count(page, '[data-ann="warehouse-hit-count"]')) === 0 && (await count(page, '[data-ann^="warehouse-row-"]')) === 5, `${label} 确认后清空搜索/筛选：备货只剩未命中的 5 颗 w1/w3/w4/w7/w8，列表正确更新`, restRows.join(','));
  const restChecked = await checkedIds();
  ok(restChecked.length === 0 && (await count(page, '[data-ann="warehouse-batch-bar"]')) === 0 && (await page.locator('[data-ann^="warehouse-check-"]').evaluateAll((els) => els.every((e) => e.getAttribute('aria-checked') === 'false'))), `${label} 确认后备货勾选清空、无批量栏残留`);
  ok((await count(page, '[data-ann^="warehouse-lastprice-"]')) === 3 && norm(await txt(page, '[data-ann="warehouse-lastprice-w1"]')) === '上次定价 55 分' && norm(await txt(page, '[data-ann="warehouse-lastprice-w3"]')) === '上次定价 42 分' && norm(await txt(page, '[data-ann="warehouse-lastprice-w8"]')) === '上次定价 60 分' && (await count(page, '[data-ann="warehouse-row-w2"]')) === 0 && (await count(page, '[data-ann="warehouse-row-w5"]')) === 0 && (await count(page, '[data-ann="warehouse-row-w6"]')) === 0, `${label} 未命中 w1/w3/w4/w7/w8 留在备货且历史价小字保留（3 处）；已上架 w2/w5/w6 移出`);
  // 仅筛选绿窝（无关键词）时点全选上架：只取 4 颗命中，同样统一上架
  await page.goto(url + '?state=warehouse', { waitUntil: 'load' });
  await waitImg(page);
  await page.locator('[data-ann="warehouse-filter-green"]').click();
  let gRows = await idsInDom();
  ok(JSON.stringify(gRows) === JSON.stringify(['w1', 'w4', 'w6', 'w7']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 4 / 8 颗' && !(await page.locator('[data-ann="warehouse-all-list"]').isDisabled()), `${label} 仅筛选绿窝（无关键词）命中 4 颗：w1/w4/w6/w7，全选上架可点`, gRows.join(','));
  await page.locator('[data-ann="warehouse-all-list"]').click();
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '批量上架 4 颗' && (await txt(page, '[data-ann="price-sheet-summary"]')).includes('4 颗待上架') && (await txt(page, '[data-ann="price-sheet-summary"]')).includes('布是石、白发懒人、可爱猿、柴渣虫'), `${label} 筛选态点全选上架 → 仅 4 颗绿窝进入浮层（w1/w4/w6/w7），不带上非绿窝 w2/w3/w5/w8`, norm(await txt(page, '[data-ann="price-sheet-summary"]')));
  const under4 = await checkedIds();
  ok(JSON.stringify(under4) === JSON.stringify(['w1', 'w4', 'w6', 'w7']), `${label} 筛选绿窝全选后浮层下 4 行全勾（S.selected 仅 4 颗命中）`, under4.join(','));
  await page.locator('#price-input').fill('66');
  await page.locator('[data-ann="price-confirm"]').click();
  ok((await txt(page, '#toast')) === '已上架 4 颗，售价 66 分' && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '12' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '4' && norm(await txt(page, '[data-ann="onsale-price-w1"]')) === '66 分' && norm(await txt(page, '[data-ann="onsale-price-w4"]')) === '66 分' && norm(await txt(page, '[data-ann="onsale-price-w6"]')) === '66 分' && norm(await txt(page, '[data-ann="onsale-price-w7"]')) === '66 分', `${label} 筛选绿窝全选上架 4 颗统一 66 分 → 在售 12/备货 4，w1/w4/w6/w7 同样 66 分`, await txt(page, '#toast'));
  await page.locator('[data-ann="shelf-tab-warehouse"]').click();
  restRows = await idsInDom();
  ok(JSON.stringify(restRows) === JSON.stringify(['w2', 'w3', 'w5', 'w8']) && (await count(page, '[data-ann="warehouse-hit-count"]')) === 0 && (await page.locator('[data-ann="warehouse-filter-all"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('#warehouse-search').inputValue()) === '', `${label} 筛选上架后筛选重置为全部：备货剩非绿窝 4 颗 w2/w3/w5/w8`, restRows.join(','));
  // 恢复初始态，继续原有单颗上架等回归
  await page.goto(url + '?state=warehouse', { waitUntil: 'load' });
  await waitImg(page);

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
  ok(!(await page.locator('[data-ann="warehouse-all-list"]').isDisabled()), `${label} 在售空态去备货后 16 行可卖，「全选上架」可点`);
  await page.goto(url + '?state=empty-warehouse', { waitUntil: 'load' });
  ok((await count(page, '[data-ann^="warehouse-row-"]')) === 0 && (await txt(page, '[data-ann="warehouse-empty"]')).includes('备货仓库是空的') && (await txt(page, '[data-ann="warehouse-empty"]')).includes('新标注好、可卖的蛋会出现在这里；待标注的蛋先在蛋仓处理。') && (await txt(page, '[data-ann="shelf-tab-onsale-count"]')) === '8' && (await txt(page, '[data-ann="shelf-tab-warehouse-count"]')) === '0', `${label} 备货空态文案与计数 8/0`);
  ok(await page.locator('[data-ann="warehouse-all-list"]').isDisabled() && (await txt(page, '[data-ann="warehouse-all-list"]')) === '全选上架', `${label} 备货空态 filteredWarehouse().length=0 →「全选上架」disabled 且文字完整`);
  ok((await txt(page, '[data-ann="warehouse-empty-go-stock"]')) === '去蛋仓看看' && (await count(page, '[data-ann="warehouse-unsellable-note"]')) === 1, `${label} 备货空态去蛋仓按钮+不可卖说明仍在`);
  await page.locator('[data-ann="warehouse-empty-go-stock"]').click();
  ok((await txt(page, '[data-ann="hub-placeholder"]')).includes('蛋仓沿用现有页面'), `${label} 备货空态去蛋仓看看 → 蛋仓占位`);

  // ---------- v3 可复现演示状态（?state=search|search-selected|search-batch|detail|detail-manual） ----------
  await page.goto(url + '?state=search', { waitUntil: 'load' });
  await waitImg(page);
  ok((await page.locator('#warehouse-search').inputValue()) === '小不点' && JSON.stringify(await idsInDom()) === JSON.stringify(['w2', 'w5', 'w6']) && (await txt(page, '[data-ann="warehouse-hit-count"]')) === '命中 3 / 8 颗' && !(await page.locator('[data-ann="warehouse-all-list"]').isDisabled()) && (await checkedIds()).length === 0, `${label} ?state=search：搜索小不点命中 3 条、未勾选、全选上架可点`);
  await page.goto(url + '?state=search-selected', { waitUntil: 'load' });
  await waitImg(page);
  ok((await page.locator('#warehouse-search').inputValue()) === '小不点' && JSON.stringify(await checkedIds()) === JSON.stringify(['w2', 'w5', 'w6']) && (await txt(page, '[data-ann="warehouse-batch-count"]')) === '已选 3 颗' && (await txt(page, '[data-ann="warehouse-batch-button"]')) === '批量上架' && (await count(page, '[data-ann="price-sheet"]')) === 0, `${label} ?state=search-selected：搜索 3 条全勾 + 批量栏已选 3 颗（取消全选浮层后的状态）`);
  await page.goto(url + '?state=search-batch', { waitUntil: 'load' });
  await waitImg(page);
  ok((await txt(page, '[data-ann="price-sheet-title"]')) === '批量上架 3 颗' && (await txt(page, '[data-ann="price-sheet-sub"]')) === '填统一售价后上架' && (await txt(page, '[data-ann="price-sheet-summary"]')).includes('火豆丁、可立鸡、可爱猿') && await page.locator('#price-input').inputValue() === '' && JSON.stringify(await checkedIds()) === JSON.stringify(['w2', 'w5', 'w6']), `${label} ?state=search-batch：搜索命中 3 颗全选后的统一定价批量上架浮层（输入为空）`);
  await page.goto(url + '?state=detail', { waitUntil: 'load' });
  await waitImg(page);
  let dp = await detailSnapshot();
  ok(dp && dp.isDialog && dp.id === 's1' && dp.source === 'system' && dp.labelSourceText === '系统标注' && dp.trust === '放心买' && dp.trustNote.includes('性格资质不会出错') && JSON.stringify(dp.actionBtns) === JSON.stringify(['改价', '下架']) && forbidden.every((w) => !dp.text.includes(w)), `${label} ?state=detail：s1 系统标注蛋详情弹窗（[role=dialog][aria-modal=true]，含放心买来源/说明；底部仅改价/下架）`);
  ok(dp.dialog.width === width - 32 && dp.dialog.left === 16 && dp.dialog.top > 0 && dp.dialog.bottom < height && dp.footerInside && dp.clipped.length === 0 && dp.badImgs === 0 && dp.docW === width && dp.cardsInDom === 8 && dp.cardsVisible === 8, `${label} ?state=detail：居中弹窗宽 ${width - 32}px 留白 16px、底栏在面板内、无裁切/坏图/溢出，底层 8 卡仍在且可见`, `dialog=${dp.dialog.width}x${dp.dialog.height} x[${dp.dialog.left}..${dp.dialog.right}] y[${dp.dialog.top}..${dp.dialog.bottom}] footerInside=${dp.footerInside} underlying=${dp.cardsVisible}/${dp.cardsInDom}`);
  await page.goto(url + '?state=detail-manual', { waitUntil: 'load' });
  await waitImg(page);
  dp = await detailSnapshot();
  ok(dp && dp.isDialog && dp.id === 's2' && dp.source === 'manual' && dp.labelSourceText === '手动标注' && dp.trust === '' && dp.trustNote === '' && JSON.stringify(dp.actionBtns) === JSON.stringify(['改价', '下架']) && dp.cardsVisible === 8, `${label} ?state=detail-manual：s2 手动标注蛋详情弹窗（无放心买标签/说明，底层列表仍 8 卡）`);

  // ---------- 13 个 URL 状态复查（v2 原有 8 态 + v3 搜索/详情 5 态；v4 详情两态为弹窗） ----------
  for (const state of ['shelf', 'warehouse', 'price', 'list-sheet', 'batch', 'batch-sheet', 'empty-shelf', 'empty-warehouse', 'search', 'search-selected', 'search-batch', 'detail', 'detail-manual']) {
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
