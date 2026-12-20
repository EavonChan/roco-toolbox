/* 可复跑：node docs/preview/market-buyer-2026-12-20/verify.cjs
 * 只读 docs/prototypes/market-buyer-2026-12-20.html；依赖测试工作树已安装的 @playwright/test。
 * 输出：控制台 + 本目录 verify-output.txt + verify-summary.json
 */
const fs = require('fs');
const path = require('path');

function loadPlaywright() {
  const candidates = [
    'D:/roco-build/wt-int1218/node_modules/@playwright/test',
    'playwright',
    '@playwright/test',
  ];
  for (const c of candidates) {
    try { return require(c); } catch (e) { /* next */ }
  }
  throw new Error('找不到 @playwright/test；请设置 Playwright 依赖路径');
}
const { chromium } = loadPlaywright();
const protoFile = path.resolve(__dirname, '../../prototypes/market-buyer-2026-12-20.html');
if (!fs.existsSync(protoFile)) throw new Error('找不到原型：' + protoFile);
const URL_BASE = 'file:///' + protoFile.replace(/\\/g, '/');
const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

let pass = 0, fail = 0;
const failures = [];
const lines = [];
const summary = { generatedAt: new Date().toISOString(), prototype: 'docs/prototypes/market-buyer-2026-12-20.html', viewports: {} };
function log(s) { lines.push(s); console.log(s); }
function section(s) { log('\n## ' + s); }
function ok(cond, name, detail) {
  if (cond) { pass++; log('PASS ' + name + (detail !== undefined ? ' :: ' + detail : '')); }
  else { fail++; failures.push(name + (detail !== undefined ? ' :: ' + detail : '')); log('FAIL ' + name + (detail !== undefined ? ' :: ' + detail : '')); }
}
const R = `(function(){var q=function(e){if(!e)return null;var r=e.getBoundingClientRect();return {l:+r.left.toFixed(1),t:+r.top.toFixed(1),r:+r.right.toFixed(1),b:+r.bottom.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)};};return {q:q};})()`;

async function runViewport(browser, w, h) {
  const stats = { width: w, height: h, metrics: {} };
  const allErrors = [];
  const allRequests = [];
  section('视口 ' + w + '×' + h);

  async function fresh(query) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => { errors.push('pageerror: ' + e.message); allErrors.push('pageerror: ' + e.message); });
    page.on('console', (m) => { if (m.type() === 'error') { errors.push('console: ' + m.text()); allErrors.push('console: ' + m.text()); } });
    page.on('request', (r) => { allRequests.push(r.url()); });
    await page.goto(URL_BASE + (query || ''));
    await page.waitForTimeout(90);
    return { page, errors };
  }
  const text = async (page, sel) => norm(await page.locator(sel).first().innerText());
  const lit = async (page, sel) => await page.locator(sel).count();
  const sheetState = async (page) => await page.evaluate((R) => {
    const q = eval(R).q;
    const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
    const body = document.querySelector('.sheet-body');
    const foot = document.querySelector('.sheet-foot');
    const secs = [...document.querySelectorAll('.sheet [data-section]')].map((e) => ({ name: e.getAttribute('data-section'), rect: q(e) }));
    const cards = [...document.querySelectorAll('[data-testid="pairing-pet-card"], [data-testid="pairing-pet-card-missing"]')].map(q);
    return {
      dialogs: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length,
      overlays: [...document.querySelectorAll('.overlay')].filter((e) => !e.hidden).length,
      mode: dlg ? dlg.getAttribute('data-mode') : null,
      title: dlg ? normEl(dlg.querySelector('#sheetTitle')) : null,
      sheet: q(dlg), body: q(body), foot: q(foot),
      bodySH: body ? body.scrollHeight : null, bodyCH: body ? body.clientHeight : null,
      secs, cards,
      badImgs: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length,
      docW: document.documentElement.scrollWidth,
      sibScrollW: (() => { const s = document.querySelector('.sibling-strip'); return s ? [s.scrollWidth, s.clientWidth] : null; })(),
      selectedSib: (() => { const s = document.querySelector('.sib[aria-selected="true"]'); return s ? s.getAttribute('data-id') : null; })(),
      focused: document.activeElement ? document.activeElement.className : null,
    };
    function normEl(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }
  }, R);

  /* ============ A. 默认逛集市 ============ */
  section('A. 逛 · 2 列买蛋比较卡（默认首屏）');
  let freshA = await fresh('');
  let page = freshA.page;
  let m = await page.evaluate((R) => {
    const q = eval(R).q;
    const cards = [...document.querySelectorAll('.compare-card')];
    return {
      docW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
      phoneSW: document.getElementById('phone').scrollWidth, phoneCW: document.getElementById('phone').clientWidth,
      badImgs: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length,
      dupAnn: (() => { const n = [...document.querySelectorAll('[data-ann]')].map((e) => e.getAttribute('data-ann')); return [...new Set(n.filter((x, i) => n.indexOf(x) !== i))]; })(),
      annCount: document.querySelectorAll('[data-ann]').length,
      cards: cards.map(q),
      species: cards.map((e) => e.getAttribute('data-species')),
      cardTexts: cards.map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      trustCounts: cards.map((e) => e.querySelectorAll('.trust').length),
      summary: document.getElementById('resultSummary').innerText.replace(/\s+/g, ' ').trim(),
      wallet: document.querySelector('.wallet-pill').innerText.replace(/\s+/g, ' ').trim(),
      signin: document.getElementById('signinTop').innerText.replace(/\s+/g, ' ').trim(),
      signinDisabled: document.getElementById('signinTop').disabled,
      budget: document.querySelector('[data-testid="budget-chip"]').innerText.replace(/\s+/g, ' ').trim(),
      collapseExpanded: document.getElementById('collapseBtn').getAttribute('aria-expanded'),
      bodyText: document.body.innerText,
      externalTags: document.querySelectorAll('script[src],link[href],img[src^="http"]').length,
    };
  }, R);
  stats.metrics.browse = { cards: m.cards.length, firstCard: m.cards[0], summary: m.summary, docW: m.docW };
  ok(m.docW === w && m.vw === w, 'A01 无横向溢出', 'docW=' + m.docW + ' vw=' + w + ' phone=' + m.phoneSW + '/' + m.phoneCW);
  ok(m.phoneSW === m.phoneCW, 'A02 手机容器无横向滚动', m.phoneSW + '/' + m.phoneCW);
  ok(m.badImgs === 0, 'A03 图片全部加载（0 坏图）', 'badImgs=' + m.badImgs);
  ok(m.dupAnn.length === 0, 'A04 data-ann 无重复', 'ann=' + m.annCount + ' dup=[' + m.dupAnn.join(',') + ']');
  ok(m.cards.length === 7, 'A05 物种比较卡 7 张', 'count=' + m.cards.length);
  const expW = (w - 24 - 8) / 2;
  ok(Math.abs(m.cards[0].w - expW) < 0.7, 'A06 双列等宽', 'card0=' + m.cards[0].w + ' expected=' + expW);
  ok(Math.abs(m.cards[0].t - m.cards[1].t) < 0.6 && m.cards[1].l > m.cards[0].r, 'A07 第一行两张并排', JSON.stringify([m.cards[0], m.cards[1]]));
  const full = m.cards.filter((c) => c.t >= -0.5 && c.b <= h + 0.5).length;
  ok(full >= 4, 'A08 首屏完整比较卡 ≥4', 'fullyVisible=' + full + '/7, firstTop=' + m.cards[0].t + ', row3Bottom=' + m.cards[4].b);
  ok(m.cards[0].t < 290, 'A09 首卡在首屏上部', 'top=' + m.cards[0].t);
  ok(m.species.join(',') === '布是石,火豆丁,可立鸡,小不点,喵喵,水蓝蓝,毛毛虫', 'A10 默认物种顺序', m.species.join(','));
  ok(m.summary === '共 7 种 · 18 只在售 · 43–118 分', 'A11 结果数 + 价格区间', m.summary);
  ok(m.wallet === '可用 100 分 · 结算中 0 分', 'A12 顶部余额', m.wallet);
  ok(m.signin === '签到 +50' && m.signinDisabled === false, 'A13 签到入口可用', m.signin);
  ok(m.budget === '只看 ≤ 100 分', 'A14 一键预算筛选可见', m.budget);
  ok(m.collapseExpanded === 'true', 'A15 集市默认展开（反馈 #8）', 'aria-expanded=' + m.collapseExpanded);
  const c0 = m.cardTexts[0];
  for (const part of ['布是石', '在售 4 颗', '45 分起', '区间 45–55 分', '固执', '大胆', '大块头', '婉转声', '蛋重 17.10–18.80 kg', '放心买 2', '绿窝 1', '卖家 1']) {
    ok(c0.includes(part), 'A16 首卡必显「' + part + '」', c0);
  }
  ok(m.cardTexts.every((t) => t.includes('在售 ') && t.includes('分起') && t.includes('蛋重 ') && t.includes('放心买 ') && t.includes('绿窝 ') && t.includes('卖家 ')), 'A17 7 张卡都含在售/起价/蛋重/信任摘要');
  ok(m.trustCounts.every((n) => n === 3), 'A18 每卡 3 个信任摘要 chip', m.trustCounts.join(','));
  ok(!/加入购物车|购物车|查看亲本/.test(m.bodyText), 'A19 无假加购按钮 / 无「查看亲本」/无购物车文案');
  ok(m.externalTags === 0, 'A20 无外链 script/link/img 标签', 'externalTags=' + m.externalTags);

  /* ============ B. 看一只 · 三段式蛋详情 ============ */
  section('B. 看一只 · 蛋详情三段式（蛋信息 / 亲本平铺 / 底部动作）');
  await page.locator('[data-testid="compare-card"][data-species="布是石"]').click();
  await page.waitForTimeout(80);
  let d = await sheetState(page);
  stats.metrics.detail = { sheet: d.sheet, body: d.body, foot: d.foot, bodySH: d.bodySH, bodyCH: d.bodyCH, cards: d.cards, secs: d.secs };
  ok(d.dialogs === 1 && d.overlays === 1, 'B01 只开 1 个 dialog / 1 个 overlay', 'dialogs=' + d.dialogs + ' overlays=' + d.overlays);
  ok(d.mode === 'detail' && d.title === '蛋详情', 'B02 蛋详情弹窗标题/模式', d.mode + ' / ' + d.title);
  ok(Math.abs(d.sheet.w - w) < 0.6 && Math.abs(d.sheet.b - h) < 0.6 && d.sheet.t >= 0, 'B03 底部弹层贴底、不顶出视口', JSON.stringify(d.sheet));
  ok(d.secs.map((s) => s.name).join(',') === 'egg-info,parents,action', 'B04 三段顺序：egg-info → parents → action', JSON.stringify(d.secs.map((s) => s.name)));
  ok(d.secs[0].rect.t < d.secs[1].rect.t && d.secs[1].rect.t < d.secs[2].rect.t, 'B05 三段自上而下不交叠', d.secs.map((s) => s.name + '@' + s.rect.t).join(' '));
  ok(d.bodySH <= d.bodyCH + 1, 'B06 三段一屏可见（弹窗正文无需滚动）', 'scrollH=' + d.bodySH + ' clientH=' + d.bodyCH);
  ok(d.cards.length === 3 && d.cards.every((c) => c.t >= d.body.t - 0.5 && c.b <= d.body.b + 0.5), 'B07 亲本 3 张卡全部在正文可视区内', JSON.stringify(d.cards));
  ok(d.badImgs === 0, 'B08 弹窗图片全部加载', 'badImgs=' + d.badImgs);
  ok(d.docW === w, 'B09 打开弹窗后仍无横向溢出', 'docW=' + d.docW);
  ok(d.sibScrollW && d.sibScrollW[0] <= d.sibScrollW[1] + 1, 'B10 同种在售切换条 4 个 chip 不需横向滚动', JSON.stringify(d.sibScrollW));
  ok(d.selectedSib === 'b1', 'B11 默认选中 45 分（最便宜可买）', 'selected=' + d.selectedSib);

  const st = norm(await page.locator('.sheet').innerText());
  for (const part of ['布是石', '45 分', '固执', '大块头', '婉转声', '身高 0.43 m', '体重 18.80 kg', '获取时间 2026-12-19 21:08', '标注来源 系统标注 放心买', '卖家 阿布的蛋铺 · 在售 4 只 · 绿窝', '放心买：系统全程追踪记录，性格资质不会出错。']) {
    ok(st.includes(part), 'B12 蛋信息含「' + part + '」');
  }
  ok(st.includes('母本 1 只 · 父本 2 只（全部）'), 'B13 亲本标题写明母本+全部父本', (st.match(/母本[^亲]{0,30}/) || [''])[0]);
  const pt = [];
  for (let i = 0; i < 3; i++) pt.push(norm(await page.locator('.parent-slot').nth(i).innerText()));
  ok(pt[0].includes('母本') && pt[0].includes('巨灵组') && pt[0].includes('妖精组') && pt[0].includes('大块头') && pt[0].includes('婉转声') && pt[0].includes('100dB') && pt[0].includes('高 84%') && pt[0].includes('重 92%') && pt[0].includes('绿窝 · 100%性格') && pt[0].includes('♀') && pt[0].includes('固执'), 'B14 母本完整卡字段（蛋组/奖牌/性别/性格/dB/高%/重%/小窝）', pt[0]);
  ok(pt[1].includes('父本 1') && pt[1].includes('火豆丁') && pt[1].includes('96dB') && pt[1].includes('♂') && pt[1].includes('高 62%') && pt[1].includes('重 55%'), 'B15 父本 1 完整卡字段', pt[1]);
  ok(pt[2].includes('父本 2') && pt[2].includes('可立鸡') && pt[2].includes('大块头') && pt[2].includes('声音 未记录') && pt[2].includes('dB 未记录') && pt[2].includes('高 未记录') && pt[2].includes('重 未记录'), 'B16 父本 2 缺失字段写「未记录」而不是隐藏', pt[2]);
  ok((pt[2].match(/未记录/g) || []).length >= 4, 'B17 父本 2 可见 4+ 处未记录', 'count=' + (pt[2].match(/未记录/g) || []).length);
  let foot = await text(page, '.sheet-foot');
  ok(foot.includes('可用 100 分 · 买后 55 分'), 'B18 底部余额同屏', foot);
  ok(norm(await text(page, '[data-testid="detail-buy"]')) === '购买 · 45 分', 'B19 底部主按钮「购买 · 45 分」');
  ok((await lit(page, '[data-testid="detail-buy"]')) === 1, 'B20 可买状态只有 1 个主购买按钮');
  ok(!/加入购物车|购物车|查看亲本|48 小时/.test(st + ' ' + foot), 'B21 详情无购物车/无查看亲本/无 48h 交付文案');

  /* ============ C. 不可买原因 / 同种切换 / 关闭 ============ */
  section('C. 不可买原因可见 + 同种切换 + 关闭路径 + 滚动保持');
  await page.locator('[data-testid="sib-b2"]').click();
  await page.waitForTimeout(50);
  let ctext = norm(await page.locator('.sheet').innerText());
  ok(ctext.includes('已被其他买家下单') && ctext.includes('这只蛋暂不可购买'), 'C01 已被下单原因可见（非 title）');
  ok((await lit(page, '[data-testid="detail-buy"]')) === 0, 'C02 已被下单不出现可用购买按钮');
  ok((await lit(page, '[data-testid="next-available"]')) === 1, 'C03 已被下单给「看同种其他在售」出口');
  await page.locator('[data-testid="next-available"]').click();
  await page.waitForTimeout(50);
  ok((await page.locator('.sib[aria-selected="true"]').getAttribute('data-id')) === 'b1' && (await lit(page, '[data-testid="detail-buy"]')) === 1, 'C04 看同种其他在售 → 切到 45 分可买单');

  await page.locator('[data-testid="sib-b3"]').click();
  await page.waitForTimeout(50);
  ctext = norm(await page.locator('.sheet').innerText());
  ok(ctext.includes('这是你上架的蛋，不能购买') && ctext.includes('要改价或下架，请到「换蛋 › 货架」'), 'C05 自己的上架原因可见');
  ok((await lit(page, '[data-testid="detail-buy"]')) === 0, 'C06 自己的上架不出现购买按钮');
  ok((await lit(page, '[data-testid="pairing-pet-card-missing"]')) === 1 && ctext.includes('父本未记录'), 'C07 父本缺失 → 占位卡「未记录」+标题父本未记录');
  ok(norm(await text(page, '[data-testid="parents-note"]')) === '母本 1 只 · 父本未记录', 'C08 亲本计数如实写未记录');
  await page.locator('[data-testid="next-available"]').click();
  await page.waitForTimeout(50);
  ok((await page.locator('.sib[aria-selected="true"]').getAttribute('data-id')) === 'b1', 'C09 自己的上架 → 看同种其他在售回 45 分');

  /* X 关闭 + 滚动保持 */
  await page.locator('[data-testid="sheet-close"]').click();
  await page.waitForTimeout(50);
  ok((await lit(page, '.overlay:not([hidden])')) === 0 && (await lit(page, '[role="dialog"]')) === 0, 'C10 右上 X 关闭弹窗');
  await page.evaluate(() => { document.getElementById('scroll').scrollTop = 120; });
  await page.locator('[data-testid="compare-card"][data-species="小不点"]').click();
  await page.waitForTimeout(60);
  const openTop = await page.evaluate(() => document.getElementById('scroll').scrollTop);
  ok((await lit(page, '[role="dialog"]')) === 1 && openTop > 0, 'C11 滚动后打开小不点详情', 'scrollTop=' + openTop);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  const closedTop = await page.evaluate(() => document.getElementById('scroll').scrollTop);
  ok((await lit(page, '[role="dialog"]')) === 0 && Math.abs(closedTop - openTop) <= 1, 'C12 Esc 关闭并保持列表滚动位置', 'open=' + openTop + ' close=' + closedTop);
  await page.locator('[data-testid="compare-card"][data-species="小不点"]').click();
  await page.waitForTimeout(50);
  await page.mouse.click(6, 6);
  await page.waitForTimeout(50);
  ok((await lit(page, '[role="dialog"]')) === 0, 'C13 点遮罩关闭弹窗');
  ok(freshA.errors.length === 0, 'C14 本组页面无 console/page error', freshA.errors.join(' | '));
  stats.metrics.unavailable = { ordered: 'visible', own: 'visible', missingParents: 1 };
  await page.close();

  /* ============ D. 购买确认 + 下单成功（同一弹层内） ============ */
  section('D. 购买确认 → 下单成功（不再叠第二层弹窗）');
  let freshD = await fresh('?state=detail');
  page = freshD.page;
  await page.locator('[data-testid="detail-buy"]').click();
  await page.waitForTimeout(80);
  d = await sheetState(page);
  const confirmState = d;
  stats.metrics.confirm = { sheet: d.sheet, body: d.body, foot: d.foot, bodySH: d.bodySH, bodyCH: d.bodyCH };
  ok(d.mode === 'confirm' && d.title === '确认购买', 'D01 购买确认是同一弹层的 confirm 步骤', d.mode + ' / ' + d.title);
  ok(d.dialogs === 1 && d.overlays === 1, 'D02 确认时仍只有 1 个 dialog（不叠弹层）', 'dialogs=' + d.dialogs + ' overlays=' + d.overlays);
  ok(d.bodySH <= d.bodyCH + 1, 'D03 确认内容一屏可见（无需滚动）', 'scrollH=' + d.bodySH + ' clientH=' + d.bodyCH);
  ok(Math.abs(d.sheet.w - w) < 0.6 && Math.abs(d.sheet.b - h) < 0.6, 'D04 确认弹层尺寸/贴底', JSON.stringify(d.sheet));
  const ct = norm(await page.locator('.sheet').innerText());
  for (const part of ['布是石', '固执 · 大块头 · 婉转声', '0.43 m · 18.80 kg', '系统标注 · 放心买', '售价 45 分', '可用余额 100 分', '买后余额 可 用余额 − 售价 55 分', '卖家 阿布的蛋铺', '本单只涉及这 1 位卖家', '发货前 · 72 小时', '下单后积分先冻结。卖家 72 小时内未发货，订单自动取消并全额退回积分。', '发货后 · 48 小时', '卖家发货后 48 小时内未确认收货，将自动确认收货，积分结算给卖家。']) {
    const p = part.replace('可 用余额', '可用余额');
    ok(ct.replace(/\s+/g, '').includes(p.replace(/\s+/g, '')), 'D05 确认屏含「' + p + '」');
  }
  ok(!/48 小时内未交付|48h 内未交付|48 小时内未发货|未交付会自动退回/.test(ct), 'D06 不含旧口径「48h 未交付退款」', '');
  ok(!/加入购物车|购物车/.test(ct), 'D07 确认屏无购物车');
  ok(norm(await text(page, '[data-testid="confirm-buy"]')) === '确认购买 · 45 分', 'D08 确认按钮写清金额「确认购买 · 45 分」');
  ok((await lit(page, '[data-testid="confirm-back"]')) === 1, 'D09 确认屏有「返回」不丢蛋详情');
  await page.locator('[data-testid="confirm-back"]').click();
  await page.waitForTimeout(50);
  ok((await sheetState(page)).mode === 'detail', 'D10 返回回到蛋详情');
  await page.locator('[data-testid="detail-buy"]').click();
  await page.waitForTimeout(50);
  await page.locator('[data-testid="confirm-buy"]').click();
  await page.waitForTimeout(80);
  d = await sheetState(page);
  ok(d.mode === 'success' && d.title === '下单成功', 'D11 确认后进入下单成功（同弹层）', d.mode + ' / ' + d.title);
  ok(d.dialogs === 1 && d.overlays === 1, 'D12 成功态仍只有 1 个 dialog', 'dialogs=' + d.dialogs);
  const stt = norm(await page.locator('.sheet').innerText());
  for (const part of ['已冻结 45 分，等待卖家发货', '12-23 21:50', '72 小时', '48 小时', '继续逛集市']) ok(stt.includes(part), 'D13 成功屏含「' + part + '」');
  ok(norm(await text(page, '[data-testid="success-available"]')) === '55 分' && norm(await text(page, '[data-testid="success-settling"]')) === '45 分', 'D14 成功屏余额：可用 55 / 结算中 45');
  await page.locator('[data-testid="success-close"]').click();
  await page.waitForTimeout(60);
  ok((await lit(page, '[role="dialog"]')) === 0, 'D15 继续逛集市关闭弹层');
  ok(norm(await text(page, '.wallet-pill')) === '可用 55 分 · 结算中 45 分', 'D16 关闭后顶部余额更新', await text(page, '.wallet-pill'));
  const afterCard = norm(await page.locator('[data-testid="compare-card"][data-species="布是石"]').innerText());
  ok(afterCard.includes('在售 4 颗') && afterCard.includes('55 分起') && afterCard.includes('统一价 55 分') && !afterCard.includes('45 分'), 'D17 买掉 45 分后比较卡起价/区间重算为 55 分', afterCard);
  await page.locator('[data-testid="compare-card"][data-species="布是石"]').click();
  await page.waitForTimeout(60);
  const reText = norm(await page.locator('.sheet').innerText());
  ok(reText.includes('购买 · 55 分') && reText.includes('可用 55 分 · 买后 0 分'), 'D18 重开布是石 → 默认可买 55 分，余额同屏', '');
  ok((await page.locator('.sib[aria-selected="true"]').getAttribute('data-id')) === 'b4', 'D19 重开默认选中最便宜可买 b4');
  ok(norm(await page.locator('[data-testid="sib-b1"]').innerText()).includes('已被下单'), 'D20 刚买的 b1 在同种条标记已被下单');
  await page.keyboard.press('Escape');
  ok(freshD.errors.length === 0, 'D21 本组页面无 console/page error', freshD.errors.join(' | '));
  await page.close();

  /* ============ E. 筛选 / 预算 / 搜索 / 空结果 / 排序 / 折叠 ============ */
  section('E. 搜索 / 筛选 / 排序 / 空结果 / 折叠');
  let freshE = await fresh('');
  page = freshE.page;
  await page.locator('[data-testid="filter-btn"]').click();
  await page.waitForTimeout(50);
  ok((await lit(page, '#filterPanel:not([hidden])')) === 1 && (await page.locator('[data-testid="filter-btn"]').getAttribute('aria-expanded')) === 'true', 'E01 筛选面板展开（aria-expanded=true）');
  ok((await lit(page, '#filterPanel .opt')) === 13, 'E02 筛选选项 13 个（性格6/体型2/声音2/资质2/价格1）', String(await lit(page, '#filterPanel .opt')));
  await page.locator('[data-action="toggle-facet"][data-facet="natures"][data-value="保守"]').click();
  await page.waitForTimeout(50);
  let speciesNow = await page.evaluate(() => [...document.querySelectorAll('.compare-card')].map((e) => e.getAttribute('data-species')));
  ok(speciesNow.join(',') === '喵喵', 'E03 筛性格「保守」→ 只剩喵喵', speciesNow.join(','));
  ok(norm(await text(page, '.list-summary')) === '共 1 种 · 2 只在售 · 79–88 分', 'E04 筛选后结果数/区间同步', await text(page, '.list-summary'));
  ok(norm(await text(page, '.chips-row')).includes('性格 保守 ×'), 'E05 激活筛选 chip 带 ×', await text(page, '.chips-row'));
  await page.locator('[data-action="remove-facet"][data-facet="natures"][data-value="保守"]').click();
  await page.waitForTimeout(50);
  ok((await lit(page, '.compare-card')) === 7, 'E06 点 chip × 移除筛选 → 7 张');
  await page.locator('[data-action="toggle-facet"][data-facet="bodies"][data-value="大块头"]').click();
  await page.waitForTimeout(50);
  ok((await lit(page, '.compare-card')) === 4, 'E07 筛体型「大块头」→ 4 张', String(await lit(page, '.compare-card')));
  await page.locator('[data-testid="filter-reset"]').click();
  await page.waitForTimeout(50);
  ok((await lit(page, '.compare-card')) === 7, 'E08 筛选面板「重置」恢复 7 张');
  await page.locator('#filterPanel [data-action="close-panel"]').click();
  await page.waitForTimeout(40);
  ok((await lit(page, '#filterPanel:not([hidden])')) === 0, 'E09 「完成」收起筛选面板');

  await page.locator('[data-testid="budget-chip"]').click();
  await page.waitForTimeout(50);
  ok(norm(await text(page, '.list-summary')) === '共 7 种 · 15 只在售 · 43–88 分', 'E10 一键「≤ 我的积分」→ 15 只 · 43–88 分（118 分超出 100 分；自己的上架/已被下单不计入可买）', await text(page, '.list-summary'));
  ok((await page.locator('[data-testid="budget-chip"]').getAttribute('aria-pressed')) === 'true', 'E11 预算 chip 激活');
  await page.locator('[data-testid="budget-chip"]').click();
  await page.waitForTimeout(50);
  ok(norm(await text(page, '.list-summary')) === '共 7 种 · 18 只在售 · 43–118 分', 'E12 再点预算 chip 取消 → 18 只');

  await page.locator('#search').fill('火');
  await page.waitForTimeout(60);
  speciesNow = await page.evaluate(() => [...document.querySelectorAll('.compare-card')].map((e) => e.getAttribute('data-species')));
  ok(speciesNow.join(',') === '火豆丁,小不点', 'E13 搜「火」→ 火豆丁 + 小不点（卖家命中）', speciesNow.join(','));
  ok(norm(await text(page, '.list-summary')) === '共 2 种 · 4 只在售 · 63–118 分', 'E14 搜索结果数/区间', await text(page, '.list-summary'));
  ok(norm(await text(page, '.chips-row')).includes('搜索 “火”'), 'E15 搜索条件以可清除 chip 呈现');
  await page.locator('#search').fill('zzz');
  await page.waitForTimeout(60);
  ok((await lit(page, '[data-testid="empty-filter"]')) === 1 && norm(await text(page, '[data-testid="empty-filter"] h2')) === '没有符合条件的蛋', 'E16 筛选无结果：标题「没有符合条件的蛋」');
  ok(norm(await text(page, '[data-testid="empty-filter"]')).includes('放宽条件，或清除筛选后再看看'), 'E17 筛选无结果：买家口吻说明 + 清除筛选');
  ok((await lit(page, '[data-testid="empty-market"]')) === 0, 'E18 筛选无结果时不显示真空集市文案');
  ok(norm(await text(page, '.list-summary')) === '共 0 种 · 0 只在售', 'E19 无结果 summary', await text(page, '.list-summary'));
  await page.locator('[data-testid="empty-filter"] [data-testid="clear-filters"]').click();
  await page.waitForTimeout(60);
  ok((await lit(page, '.compare-card')) === 7 && (await page.locator('#search').inputValue()) === '', 'E20 清除筛选 → 恢复 7 张、搜索框清空');

  await page.locator('[data-testid="collapse-btn"]').click();
  await page.waitForTimeout(40);
  ok((await lit(page, '#browseBody:not([hidden])')) === 0 && (await page.locator('[data-testid="collapse-btn"]').getAttribute('aria-expanded')) === 'false' && norm(await text(page, '[data-testid="collapse-btn"]')) === '展开', 'E21 收起集市：列表/工具收起、按钮变展开');
  ok((await lit(page, '.list-summary:visible')) === 1 && norm(await text(page, '.list-summary')).includes('共 7 种 · 18 只在售'), 'E22 收起后摘要仍在');
  await page.locator('[data-testid="collapse-btn"]').click();
  await page.waitForTimeout(40);
  ok((await lit(page, '.compare-card')) === 7, 'E23 再点展开恢复比较卡');

  await page.locator('[data-testid="sort-btn"]').click();
  await page.waitForTimeout(40);
  ok((await lit(page, '#sortPanel:not([hidden])')) === 1 && (await lit(page, '#sortPanel .sort-opt')) === 4, 'E24 排序菜单 4 项');
  await page.locator('[data-testid="sort-opt-price"]').click();
  await page.waitForTimeout(50);
  speciesNow = await page.evaluate(() => [...document.querySelectorAll('.compare-card')].map((e) => e.getAttribute('data-species')));
  ok(speciesNow.join(',') === '毛毛虫,布是石,水蓝蓝,小不点,可立鸡,火豆丁,喵喵', 'E25 价格从低到高排序', speciesNow.join(','));
  await page.locator('[data-testid="sort-btn"]').click();
  await page.waitForTimeout(30);
  await page.locator('[data-testid="sort-opt-weight"]').click();
  await page.waitForTimeout(50);
  ok((await page.locator('.compare-card').first().getAttribute('data-species')) === '火豆丁', 'E26 蛋重从重到轻 → 火豆丁第一');
  await page.locator('[data-testid="sort-btn"]').click();
  await page.waitForTimeout(30);
  await page.locator('[data-testid="sort-opt-new"]').click();
  await page.waitForTimeout(50);
  ok((await page.locator('.compare-card').first().getAttribute('data-species')) === '火豆丁' && (await page.locator('.compare-card').last().getAttribute('data-species')) === '水蓝蓝', 'E27 最新上架排序：火豆丁第一、水蓝蓝最后');
  await page.locator('[data-testid="sort-btn"]').click();
  await page.waitForTimeout(30);
  await page.locator('[data-testid="sort-opt-recommend"]').click();
  await page.waitForTimeout(50);
  ok((await page.locator('.compare-card').first().getAttribute('data-species')) === '布是石' && (await page.locator('.compare-card').last().getAttribute('data-species')) === '毛毛虫', 'E28 推荐排序恢复默认顺序');
  ok(freshE.errors.length === 0, 'E29 本组页面无 console/page error', freshE.errors.join(' | '));
  await page.close();

  /* ============ F. 直达状态 ============ */
  section('F. 状态直达（?state=）与空/空集区分、积分不足签到、自己的上架/已被下单、下单后');
  /* F1 真空集市 */
  let f1 = await fresh('?state=empty-market');
  page = f1.page;
  ok((await lit(page, '[data-testid="empty-market"]')) === 1 && norm(await text(page, '[data-testid="empty-market"] h2')) === '集市暂时没有在售的蛋', 'F01 真空集市：标题「集市暂时没有在售的蛋」');
  ok(norm(await text(page, '[data-testid="empty-market"]')).includes('有新蛋上架后会出现在这里') && !/去蛋仓|把蛋挂出|货架/.test(norm(await text(page, '[data-testid="empty-market"]'))), 'F02 真空集市是买家口吻，不指导卖蛋');
  ok((await lit(page, '.compare-card')) === 0 && (await lit(page, '[data-testid="empty-filter"]')) === 0, 'F03 真空集市无卡片、不混用筛选无结果');
  ok(norm(await text(page, '.list-summary')) === '集市暂无在售', 'F04 真空集市摘要「集市暂无在售」', await text(page, '.list-summary'));
  ok((await lit(page, '[data-testid="clear-filters"]')) === 0 && (await lit(page, '#browseBody:not([hidden])')) === 0, 'F05 真空集市没有「清除筛选」也没有搜索工具条');
  await page.locator('[data-action="refresh-empty"]').click();
  await page.waitForTimeout(60);
  ok((await lit(page, '#toast.on')) === 1 && norm(await text(page, '#toast')) === '暂时还没有在售的蛋', 'F06 真空集市「刷新看看」有反馈', await text(page, '#toast'));
  await page.close();

  /* F2 筛选无结果直达 */
  let f2 = await fresh('?state=filter-empty');
  page = f2.page;
  ok((await lit(page, '[data-testid="empty-filter"]')) === 1 && (await lit(page, '[data-testid="empty-market"]')) === 0, 'F07 ?state=filter-empty 直达筛选无结果');
  ok(norm(await text(page, '.chips-row')).includes('搜索 “zzz”') && (await page.locator('#search').inputValue()) === 'zzz', 'F08 搜索词保留且可单个 ×');
  await page.close();

  /* F3 积分不足 → 签到 → 可买 */
  let f3 = await fresh('?state=insufficient');
  page = f3.page;
  d = await sheetState(page);
  let it = norm(await page.locator('.sheet').innerText());
  ok(d.mode === 'detail' && it.includes('积分不足，还差 18 分'), 'F09 积分不足：可见「还差 18 分」', '');
  ok(it.includes('可用 100 分 · 售价 118 分') && it.includes('签到可得 50 分'), 'F10 积分不足：余额/售价/签到收益同屏');
  ok(norm(await text(page, '[data-testid="detail-signin"]')) === '去签到 +50 分', 'F11 积分不足：签到入口按钮可见');
  ok((await lit(page, '[data-testid="detail-buy"]')) === 0 && (await page.locator('[data-testid="detail-buy-disabled"]').isDisabled()), 'F12 积分不足：无可用购买按钮，禁用的说明按钮写还差 18 分', await text(page, '[data-testid="detail-buy-disabled"]'));
  await page.locator('[data-testid="detail-signin"]').click();
  await page.waitForTimeout(70);
  ok((await lit(page, '#toast.on')) === 1 && norm(await text(page, '#toast')) === '已签到：+50 分', 'F13 签到 toast +50 分', await text(page, '#toast'));
  it = norm(await page.locator('.sheet').innerText());
  ok(it.includes('可用 150 分 · 买后 32 分') && norm(await text(page, '[data-testid="detail-buy"]')) === '购买 · 118 分', 'F14 签到后余额 150、可买 118 分', '');
  ok(!it.includes('还差 18 分'), 'F15 签到后「还差 18 分」消失');
  ok((await page.locator('[data-testid="signin-top"]').isDisabled()) && norm(await text(page, '[data-testid="signin-top"]')) === '今日已签', 'F16 顶部签到变「今日已签」禁用');
  await page.locator('[data-testid="detail-buy"]').click();
  await page.waitForTimeout(50);
  const ctext2 = norm(await page.locator('.sheet').innerText());
  ok(ctext2.includes('买后余额') && ctext2.includes('32 分') && norm(await text(page, '[data-testid="confirm-buy"]')) === '确认购买 · 118 分', 'F17 签到后确认屏写清 118 分与买后 32 分');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  ok(norm(await text(page, '.wallet-pill')) === '可用 150 分 · 结算中 0 分', 'F18 签到后关闭弹层顶部余额 150');
  await page.close();

  /* F4 自己的上架 */
  let f4 = await fresh('?state=own');
  page = f4.page;
  it = norm(await page.locator('.sheet').innerText());
  ok(it.includes('这是你上架的蛋，不能购买'), 'F19 ?state=own 直达自己的上架原因');
  ok((await lit(page, '[data-testid="pairing-pet-card-missing"]')) === 1 && (await lit(page, '[data-testid="detail-buy"]')) === 0, 'F20 自己的上架：父本占位未记录 + 无购买按钮');
  await page.close();

  /* F5 已被下单 */
  let f5 = await fresh('?state=ordered');
  page = f5.page;
  it = norm(await page.locator('.sheet').innerText());
  ok(it.includes('已被其他买家下单'), 'F21 ?state=ordered 直达已被下单原因');
  await page.locator('[data-testid="next-available"]').click();
  await page.waitForTimeout(50);
  ok((await page.locator('.sib[aria-selected="true"]').getAttribute('data-id')) === 'b1', 'F22 已被下单 → 切到同种其他在售 b1');
  await page.close();

  /* F6 其它直达预设的可见性 */
  for (const [stateName, sel] of [['filter-panel', '#filterPanel:not([hidden])'], ['sort-menu', '#sortPanel:not([hidden])'], ['collapsed', '#browseBody:not([hidden])'], ['confirm', '.sheet[data-mode="confirm"]'], ['success', '.sheet[data-mode="success"]'], ['after-signin', '.sheet[data-mode="detail"]'], ['after-buy', '[data-testid="compare-card"][data-species="布是石"]']]) {
    const f = await fresh('?state=' + stateName);
    const pg = f.page;
    const wantHidden = stateName === 'collapsed';
    const cnt = await pg.locator(sel).count();
    ok(wantHidden ? cnt === 0 : cnt >= 1, 'F23 ?state=' + stateName + ' 可直达', sel + ' count=' + cnt);
    if (stateName === 'after-buy') {
      ok(norm(await text(pg, '.wallet-pill')) === '可用 55 分 · 结算中 45 分' && norm(await text(pg, '[data-testid="compare-card"][data-species="布是石"]')).includes('55 分起'), 'F24 after-buy 列表：余额 55/45、布是石 55 分起');
    }
    if (stateName === 'after-signin') {
      ok(norm(await text(pg, '[data-testid="detail-buy"]')) === '购买 · 118 分' && norm(await text(pg, '.sheet-foot')).includes('可用 150 分 · 买后 32 分'), 'F25 after-signin：签到后可买 118 分');
    }
    if (stateName === 'success') {
      ok(norm(await text(pg, '[data-testid="success-available"]')) === '55 分' && norm(await text(pg, '[data-testid="success-settling"]')) === '45 分', 'F26 success：可用 55 / 结算中 45');
    }
    await pg.close();
  }

  section('G. 自包含 / 零外链 / 运行错误');
  const external = allRequests.filter((u) => !(u.startsWith('file://') || u.startsWith('data:') || u.startsWith('about:')));
  ok(external.length === 0, 'G01 全部请求均为本地 file:// 或 data:（0 外链）', 'requests=' + allRequests.length + ' external=' + external.length + (external.length ? ' ' + external.slice(0, 3).join(' ') : ''));
  ok(allErrors.length === 0, 'G02 全组无 console error / page error', allErrors.join(' | ') || 'none');

  stats.pass = 0; /* 每视口 pass/fail 由 run 级别统一统计，见 summary.viewports[w] 的 global counters 差值 */
  stats.metrics.requests = allRequests.length;
  stats.metrics.externalRequests = external.length;
  stats.metrics.errors = allErrors.length;
  await page.close().catch(() => {});
  return stats;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  log('集市 · 买方体验 P1 原型验证（Chromium ' + browser.version() + '，DPR1，file://，headless）');
  log('原型：' + URL_BASE);
  try {
    for (const [w, h] of [[390, 844], [375, 812]]) {
      const before = { pass, fail };
      const stats = await runViewport(browser, w, h);
      stats.pass = pass - before.pass;
      stats.fail = fail - before.fail;
      summary.viewports[w + 'x' + h] = stats;
    }
  } finally {
    await browser.close();
  }
  summary.pass = pass; summary.fail = fail; summary.failures = failures;
  log('\nRESULT total=' + (pass + fail) + ' pass=' + pass + ' fail=' + fail);
  if (failures.length) log('FAILURES:\n' + failures.join('\n'));
  fs.writeFileSync(path.join(__dirname, 'verify-output.txt'), lines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(path.join(__dirname, 'verify-summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
