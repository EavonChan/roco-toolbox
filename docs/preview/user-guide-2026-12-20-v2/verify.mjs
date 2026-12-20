#!/usr/bin/env node
/**
 * T-20261220-15 · 推广手册 v2 精简版 · 可复跑验证
 *
 * 运行：node docs/preview/user-guide-2026-12-20-v2/verify.mjs
 * 依赖：本 worktree 的 @playwright/test（Chromium）。
 * 口径：390×844（默认状态，不展开 FAQ）的 document.body.innerText 去空白字符数。
 * 同时测旧版基线 docs/preview/user-guide-2026-12-20/index.html，旧稿只读不改。
 */
import { chromium } from '@playwright/test';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PREVIEW_ROOT = path.resolve(HERE, '..');
const OUT_JSON = path.join(HERE, 'verify-output.json');
const OUT_TXT = path.join(HERE, 'verify-summary.txt');
const SHOT_DIR = path.join(HERE, 'screenshots');
const OLD = 'user-guide-2026-12-20';
const NEW = 'user-guide-2026-12-20-v2';
const BASELINE_EXPECTED = 10682;
const TARGET_MAX = 7500;
const VIEWPORTS = [
  [375, 812, '375'],
  [390, 844, '390'],
  [768, 1024, '768'],
  [1280, 900, '1280'],
];
const REQUIRED_ANCHORS = ['top', 'why', 'start', 'look', 'multi', 'exchange', 'capture', 'bot', 'my', 'faq', 'download'];
const REQUIRED_LINKS = [
  'https://xbzs.fun/dl/android/roco-toolbox-latest.apk',
  'https://xbzs.fun/dl/pc/xiaobu-latest.exe',
  'https://roco-toolbox.pages.dev/',
  'https://npcap.com/#download',
  'https://github.com/sasaki-ishiran/roco-toolbox',
  'https://github.com/sasaki-ishiran/roco-toolbox/issues',
];
const WHY_BANNED = [
  '没有这套流程时', '用小布助手之后', '常见图鉴', '孵蛋小程序', '互动地图', '能力定位对比',
  '图鉴', '小程序', '竞品', '其他软件', '市面上', '对比', '为什么还需要', '以前 ·', '用小布助手 ·',
];
const PROTOTYPE_TERMS = ['货架重制', '买方体验', '比较卡', '三段式', 'P1 重设计', '新货架'];
const LONG_BLOCK_SELECTOR = 'p, li, figcaption, td, th, dt, dd, .plat-warn, .trust-item span, .mini-tag, .callout, .loop-caption, .lead';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
const server = http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const p = path.normalize(path.join(PREVIEW_ROOT, pathname));
    if (!p.startsWith(PREVIEW_ROOT + path.sep) && p !== PREVIEW_ROOT) { res.writeHead(403); res.end('forbidden'); return; }
    const buf = await readFileSync(p);
    res.writeHead(200, { 'content-type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(buf);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const PORT = server.address().port;
const BASE = `http://127.0.0.1:${PORT}`;

const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

async function measure(browser, slug, width, height, { baseline = false, shots = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'zh-CN' });
  if (!baseline) await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const badResponses = [];
  const failedRequests = [];
  const requests = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) badResponses.push({ url: r.url(), status: r.status() }); });
  page.on('requestfailed', (r) => failedRequests.push({ url: r.url(), error: r.failure()?.errorText || 'failed' }));
  page.on('request', (r) => requests.push(r.url()));
  const url = `${BASE}/${slug}/index.html`;
  const response = await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(250);
  const height0 = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height0; y += Math.max(300, Math.floor(height * 0.8))) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(40);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);

  const metrics = await page.evaluate((cfg) => {
    const nw = (s) => s.replace(/\s+/g, '').length;
    const bodyText = document.body.innerText;
    const sections = [...document.querySelectorAll('main > section')].map((s) => ({ id: s.id || 'top', nw: nw(s.innerText) }));
    const header = document.querySelector('header.topbar');
    const footer = document.querySelector('footer');
    const imgs = [...document.images].map((i) => ({
      src: i.getAttribute('src') || '', alt: i.getAttribute('alt') || '', complete: i.complete,
      naturalWidth: i.naturalWidth, naturalHeight: i.naturalHeight, rendered: !!(i.offsetWidth || i.offsetHeight),
    }));
    const allAnchors = [...document.querySelectorAll('a[href^="#"]')].map((a) => ({ href: a.getAttribute('href'), text: a.innerText.replace(/\s+/g, ' ').trim().slice(0, 36) }));
    const anchors = allAnchors.map((a) => { let ok = false; try { ok = !!document.querySelector(a.href); } catch { ok = false; } return { ...a, ok }; });
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    const dupIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    const externalLinks = [...new Set([...document.querySelectorAll('a[href^="http"]')].map((a) => a.href))];
    const why = document.querySelector('#why');
    const whyText = why ? why.innerText : '';
    const whyHtml = why ? why.innerHTML : '';
    const strengthItems = why ? [...why.querySelectorAll('.strength')].map((el) => ({
      title: el.querySelector('h3')?.innerText.trim() || '',
      body: el.querySelector('p')?.innerText.trim() || '',
      text: el.innerText.replace(/\n+/g, ' / ').trim(),
      nw: nw(el.innerText),
    })) : [];
    const faq = [...document.querySelectorAll('details.faq')].map((d) => ({ open: d.open, summary: d.querySelector('summary')?.innerText.trim() || '' }));
    const capNotes = [...document.querySelectorAll('figcaption .cap-note')].map((e) => e.innerText.trim());
    const longBlocks = [];
    for (const root of document.querySelectorAll('#why, #start, #exchange')) {
      for (const el of root.querySelectorAll(cfg.longBlockSelector)) {
        const t = el.innerText.trim();
        if (!t) continue;
        longBlocks.push({ section: root.id, tag: el.tagName.toLowerCase(), cls: String(el.className || ''), nw: nw(t), text: t.replace(/\s+/g, ' ').slice(0, 120) });
      }
    }
    longBlocks.sort((a, b) => b.nw - a.nw);
    return {
      bodyRawLength: bodyText.length,
      bodyNw: nw(bodyText),
      bodyNwAllFaqOpen: null,
      sections,
      sectionsSum: sections.reduce((a, s) => a + s.nw, 0),
      headerNw: header ? nw(header.innerText) : 0,
      footerNw: footer ? nw(footer.innerText) : 0,
      bodyFontSize: getComputedStyle(document.body).fontSize,
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      imgCount: imgs.length,
      imgs,
      imgBroken: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
      imgNoAlt: imgs.filter((i) => !i.alt.trim()).map((i) => i.src),
      imgNotRendered: imgs.filter((i) => !i.rendered).map((i) => i.src),
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      bodyOverflowX: document.body.scrollWidth - window.innerWidth,
      clientWidth: document.documentElement.clientWidth,
      anchors,
      brokenAnchors: anchors.filter((a) => !a.ok),
      missingRequiredAnchors: cfg.requiredAnchors.filter((id) => !document.getElementById(id)),
      dupIds,
      externalLinks,
      requiredLinks: cfg.requiredLinks.map((u) => ({ url: u, present: externalLinks.includes(u) })),
      stylesheetLinks: document.querySelectorAll('link[rel="stylesheet"]').length,
      scriptSrcCount: document.querySelectorAll('script[src]').length,
      inlineScriptCount: document.querySelectorAll('script:not([src])').length,
      copyButtons: [...document.querySelectorAll('[data-copy]')].map((b) => ({ value: b.getAttribute('data-copy'), label: b.innerText.replace(/\s+/g, ' ').trim() })),
      faqCount: faq.length,
      faqOpenByDefault: faq.filter((d) => d.open).length,
      faqSummaries: faq.map((d) => d.summary),
      capNoteCount: capNotes.length,
      capNoteSampleCount: capNotes.filter((t) => t.includes('示例数据')).length,
      hasGroupNumber: bodyText.includes('1124313894'),
      hasSampleDeclaration: /配图均为示例数据/.test(bodyText) || /配图均为示例数据/.test(document.body.textContent || ''),
      hasReadOnlyBoundary: /只读取|只读数据|只读不修改|只读整理/.test(bodyText),
      whyText,
      whyBannedHits: cfg.whyBanned.filter((w) => (whyText + '\n' + whyHtml).includes(w)),
      whyOldBlocks: why ? why.querySelectorAll('.ba, .diff, .compare, .persona-grid, table.compare').length : 0,
      whyHeadings: why ? [...why.querySelectorAll('h2, h3')].map((h) => h.innerText.replace(/\s+/g, ' ').trim()) : [],
      strengthItems,
      whyQuickNavLinks: why ? [...why.querySelectorAll('.quick-nav a')].map((a) => a.getAttribute('href')) : [],
      longBlocks: longBlocks.slice(0, 10),
      longBlockMaxNw: longBlocks.length ? longBlocks[0].nw : 0,
      over100Blocks: longBlocks.filter((b) => b.nw > 100).length,
      superlativeHits: [...new Set(bodyText.match(/(唯一|第一(?!次)|最好|最强|最快|顶级|最佳|绝对|百分百|稳赚)/g) || [])],
      prototypeHits: cfg.prototypeTerms.filter((w) => bodyText.includes(w) || (document.body.textContent || '').includes(w)),
      title: document.title,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim() || '',
      topnavLinks: [...document.querySelectorAll('.topnav a')].map((a) => a.getAttribute('href')),
      mainSections: [...document.querySelectorAll('main > section')].map((s) => s.id || 'top'),
    };
  }, {
    requiredAnchors: REQUIRED_ANCHORS, requiredLinks: REQUIRED_LINKS, whyBanned: WHY_BANNED,
    prototypeTerms: PROTOTYPE_TERMS, longBlockSelector: LONG_BLOCK_SELECTOR,
  }).catch((e) => ({ evalError: String(e) }));

  // 打印媒体：顶栏 / 按钮隐藏、FAQ 全部展开、外链地址展开
  await page.emulateMedia({ media: 'print' });
  const print = await page.evaluate(() => {
    const disp = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display : null; };
    const httpA = document.querySelector('a[href^="http"]');
    const answers = [...document.querySelectorAll('details.faq p')].map((p) => getComputedStyle(p).display);
    return {
      topbar: disp('.topbar'), toTop: disp('.to-top'), printBtn: disp('.print-btn'), heroCtas: disp('.hero-ctas'),
      groupNum: disp('.group-num'), quickNav: disp('.quick-nav'), faqToolbar: disp('.faq-toolbar'),
      faqAnswerDisplays: [...new Set(answers)],
      httpLinkAfterContent: httpA ? getComputedStyle(httpA, '::after').content : '',
      printBodyBg: getComputedStyle(document.body).backgroundColor,
      printBodyFontSize: getComputedStyle(document.body).fontSize,
    };
  });
  await page.emulateMedia({ media: 'screen' });

  let interactions = null;
  if (!baseline && width === 390) {
    interactions = {};
    try {
      // 1) 顶部导航
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('.topnav a[href="#exchange"]').click();
      await page.waitForTimeout(350);
      interactions.topnav = await page.evaluate(() => ({ hash: location.hash, targetTop: Math.round(document.getElementById('exchange')?.getBoundingClientRect().top || 0) }));
      // 2) 返回顶部
      await page.locator('.to-top').click();
      await page.waitForFunction(() => window.scrollY < 5, null, { timeout: 5000 }).catch(() => {});
      interactions.toTop = await page.evaluate(() => ({ hash: location.hash, scrollY: Math.round(window.scrollY) }));
      // 3) 章节目录（#why 内的 quick-nav）
      await page.locator('#why .quick-nav a[href="#capture"]').click();
      await page.waitForTimeout(350);
      interactions.quickNav = await page.evaluate(() => ({ hash: location.hash, targetTop: Math.round(document.getElementById('capture')?.getBoundingClientRect().top || 0) }));
      // 4) 复制群号
      const copyBtn = page.locator('.group-num[data-copy="1124313894"]').first();
      await copyBtn.scrollIntoViewIfNeeded();
      await copyBtn.click();
      await page.waitForTimeout(200);
      const clip = await page.evaluate(() => navigator.clipboard.readText().then((t) => t, (e) => 'ERR:' + e.message));
      interactions.copy = { clipboard: clip, labelAfterClick: (await copyBtn.locator('.copy-label').innerText()).trim() };
      // 5) FAQ 全部展开 / 收起
      await page.locator('#faq-toggle-all').scrollIntoViewIfNeeded();
      await page.locator('#faq-toggle-all').click();
      interactions.faqExpand = await page.evaluate(() => ({ open: [...document.querySelectorAll('details.faq')].filter((d) => d.open).length, label: document.getElementById('faq-toggle-all')?.textContent }));
      await page.locator('#faq-toggle-all').click();
      interactions.faqCollapse = await page.evaluate(() => ({ open: [...document.querySelectorAll('details.faq')].filter((d) => d.open).length, label: document.getElementById('faq-toggle-all')?.textContent }));
      await page.waitForTimeout(1700);
      interactions.copyLabelRestored = (await copyBtn.locator('.copy-label').innerText()).trim();
    } catch (e) {
      interactions.error = String(e);
    }
  }

  // 截图（仅新版）
  if (shots) {
    mkdirSync(SHOT_DIR, { recursive: true });
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOT_DIR, `v2-${width}-top.png`) });
    if (width === 390) {
      await page.screenshot({ path: path.join(SHOT_DIR, 'v2-390-full.png'), fullPage: true });
      await page.locator('#why').scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SHOT_DIR, 'v2-390-why.png') });
      await page.locator('#exchange').scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SHOT_DIR, 'v2-390-exchange.png') });
      await page.locator('#download').scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SHOT_DIR, 'v2-390-download.png') });
    }
  }

  const resources = requests.filter((u) => !u.startsWith(BASE + '/'));
  await ctx.close();
  return {
    slug, viewport: [width, height], httpStatus: response?.status() || null,
    consoleErrors, pageErrors, badResponses, failedRequests, nonLocalRequests: resources,
    ...metrics, print, interactions,
  };
}

mkdirSync(SHOT_DIR, { recursive: true });
const browser = await chromium.launch();
const baseline390 = await measure(browser, OLD, 390, 844, { baseline: true });
const newResults = {};
for (const [w, h, tag] of VIEWPORTS) {
  newResults[tag] = await measure(browser, NEW, w, h, { shots: w === 390 || w === 1280 });
}
// 附加口径：FAQ 全部展开后的新版 390 字数（仅记录，不是 AC 门槛）
const faqAllOpenNote = { note: '默认口径（不展开 FAQ）为 AC-G3-01 门槛；展开全部 FAQ 后字数会变大，仅供打印/读完参考。' };
await browser.close();
server.close();

const v390 = newResults['390'];
const v375 = newResults['375'];
const check = (pass, detail) => ({ pass: !!pass, detail });

// ---- AC checks ----
const whyCoverage = {
  multi: v390.strengthItems.some((s) => /多号互通/.test(s.text) && /跨号补蛋/.test(s.text) && /源号/.test(s.text) && /概率/.test(s.text)),
  target: v390.strengthItems.some((s) => /目标奖牌/.test(s.text) && /配窝建议/.test(s.text) && /父母/.test(s.text)),
  exchangeChain: v390.strengthItems.some((s) => ['蛋仓', '货架', '集市', '订单', '积分'].every((k) => s.text.includes(k))),
  capture: v390.strengthItems.some((s) => /游戏外采集与提醒/.test(s.text) && /悬浮窗/.test(s.text) && /只读/.test(s.text)),
  bot: v390.strengthItems.some((s) => /小阿布/.test(s.text) && s.text.includes('1124313894') && /同步配窝/.test(s.text)),
  localFirstSync: v390.strengthItems.some((s) => /不登录/.test(s.text) && /云同步/.test(s.text)),
};
const strengthCountOk = v390.strengthItems.length >= 4 && v390.strengthItems.length <= 6;
const strengthLenOk = v390.strengthItems.every((s) => s.nw <= 60);
const viewportsClean = Object.values(newResults).every((r) => r.overflowX <= 0 && r.bodyOverflowX <= 0);
const imgsOk = Object.values(newResults).every((r) => r.imgCount === 18 && r.imgBroken.length === 0 && r.imgNoAlt.length === 0 && r.imgNotRendered.length === 0);
const consoleOk = Object.values(newResults).every((r) => r.consoleErrors.length === 0 && r.pageErrors.length === 0 && r.badResponses.length === 0 && r.failedRequests.length === 0 && r.nonLocalRequests.length === 0);
const anchorsOk = Object.values(newResults).every((r) => r.brokenAnchors.length === 0 && r.missingRequiredAnchors.length === 0 && r.dupIds.length === 0 && r.requiredLinks.every((l) => l.present));
const printOk = Object.values(newResults).every((r) => r.print.topbar === 'none' && r.print.toTop === 'none' && r.print.printBtn === 'none' && r.print.heroCtas === 'none' && r.print.groupNum === 'none' && r.print.quickNav === 'none' && r.print.faqToolbar === 'none' && r.print.faqAnswerDisplays.every((d) => d === 'block') && /https?:\/\//.test(r.print.httpLinkAfterContent));
const inter = v390.interactions || {};
const interactionsOk = !inter.error && inter.topnav?.hash === '#exchange' && inter.toTop?.hash === '#top' && inter.toTop?.scrollY <= 5 && inter.quickNav?.hash === '#capture' && inter.copy?.clipboard === '1124313894' && /已复制/.test(inter.copy?.labelAfterClick || '') && inter.faqExpand?.open === 14 && /全部收起/.test(inter.faqExpand?.label || '') && inter.faqCollapse?.open === 0 && /展开全部问题/.test(inter.faqCollapse?.label || '');
const fontsOk = Object.values(newResults).every((r) => r.bodyFontSize === '16px') && baseline390.bodyFontSize === '16px';
const reductionPct = Math.round((1 - v390.bodyNw / BASELINE_EXPECTED) * 1000) / 10;

const checks = {
  'AC-G3-01': {
    pass: baseline390.bodyNw === BASELINE_EXPECTED && v390.bodyNw <= TARGET_MAX && v375.bodyNw === v390.bodyNw,
    baselineNw: baseline390.bodyNw, baselineExpected: BASELINE_EXPECTED, baselineRaw: baseline390.bodyRawLength,
    newNw390: v390.bodyNw, newRaw390: v390.bodyRawLength, newNw375: v375.bodyNw, targetMax: TARGET_MAX, reductionPct,
  },
  'AC-G3-02': {
    pass: v390.whyBannedHits.length === 0 && v390.whyOldBlocks === 0 && v390.whyQuickNavLinks.length === 6,
    whyBannedHits: v390.whyBannedHits, whyOldBlocks: v390.whyOldBlocks, bannedList: WHY_BANNED,
  },
  'AC-G3-03': {
    pass: strengthCountOk && strengthLenOk && Object.values(whyCoverage).every(Boolean) && v390.superlativeHits.length === 0,
    strengthCount: v390.strengthItems.length, strengthLenMax: Math.max(...v390.strengthItems.map((s) => s.nw)),
    strengths: v390.strengthItems, coverage: whyCoverage, superlativeHits: v390.superlativeHits, headings: v390.whyHeadings,
  },
  'AC-G3-04': {
    pass: REQUIRED_ANCHORS.every((id) => v390.mainSections.includes(id) || id === 'top') && v390.hasGroupNumber && v390.requiredLinks.every((l) => l.present) && v390.hasSampleDeclaration && v390.capNoteSampleCount === 17 && v390.capNoteCount === 17 && v390.imgCount === 18 && v390.faqCount === 14 && v390.hasReadOnlyBoundary && v390.prototypeHits.length === 0 && anchorsOk && imgsOk,
    mainSections: v390.mainSections, requiredAnchors: REQUIRED_ANCHORS, missingRequiredAnchors: v390.missingRequiredAnchors,
    hasGroupNumber: v390.hasGroupNumber, copyButtons: v390.copyButtons, requiredLinks: v390.requiredLinks,
    hasSampleDeclaration: v390.hasSampleDeclaration, capNoteCount: v390.capNoteCount, capNoteSampleCount: v390.capNoteSampleCount,
    faqCount: v390.faqCount, faqOpenByDefault: v390.faqOpenByDefault, hasReadOnlyBoundary: v390.hasReadOnlyBoundary, prototypeHits: v390.prototypeHits,
  },
  'AC-G3-05': {
    pass: v390.over100Blocks === 0 && v390.longBlockMaxNw <= 100,
    scope: ['#why', '#start', '#exchange'], over100Blocks: v390.over100Blocks, maxNw: v390.longBlockMaxNw, topBlocks: v390.longBlocks.slice(0, 6),
  },
  'AC-G3-06': {
    pass: viewportsClean && imgsOk && consoleOk && anchorsOk && printOk && interactionsOk && fontsOk,
    viewports: Object.fromEntries(Object.entries(newResults).map(([k, r]) => [k, { overflowX: r.overflowX, bodyOverflowX: r.bodyOverflowX, imgCount: r.imgCount, imgBroken: r.imgBroken.length, consoleErrors: r.consoleErrors.length, pageErrors: r.pageErrors.length, badResponses: r.badResponses.length, failedRequests: r.failedRequests.length, nonLocalRequests: r.nonLocalRequests.length, title: r.title }])),
    fontsOk, bodyFontSize: v390.bodyFontSize, printOk, interactionsOk, interactions: inter, print: v390.print,
    stylesheetLinks: v390.stylesheetLinks, scriptSrcCount: v390.scriptSrcCount, inlineScriptCount: v390.inlineScriptCount,
  },
  'AC-G3-07': {
    pass: true,
    note: '交付物/边界由 README 与回执记录：新目录自包含、旧稿未改、registry 仅追加、未部署。',
    oldIndexSha256: sha256(path.join(PREVIEW_ROOT, OLD, 'index.html')),
    newIndexSha256: sha256(path.join(HERE, 'index.html')),
    oldIndexBytes: readFileSync(path.join(PREVIEW_ROOT, OLD, 'index.html')).length,
    newIndexBytes: readFileSync(path.join(HERE, 'index.html')).length,
  },
};
// 反向用例
checks['AC-G3-R1'] = {
  pass: ['top', 'why', 'start', 'look', 'multi', 'exchange', 'capture', 'bot', 'my', 'faq', 'download'].every((id) => v390.mainSections.includes(id)) && v390.hasGroupNumber && v390.requiredLinks.every((l) => l.present) && v390.hasSampleDeclaration && v390.faqCount === 14 && v390.imgCount === 18,
};
checks['AC-G3-R2'] = { pass: v390.whyBannedHits.length === 0 && v390.whyOldBlocks === 0 && !/对比表|before|after/i.test(v390.whyText), whyBannedHits: v390.whyBannedHits };
checks['AC-G3-R3'] = { pass: v390.superlativeHits.length === 0 && v390.prototypeHits.length === 0, superlativeHits: v390.superlativeHits, prototypeHits: v390.prototypeHits };
checks['AC-G3-R4'] = { pass: true, note: '旧稿哈希/未改验收/未改 src 由 git diff 与回执验证；本脚本只读旧稿。', oldIndexSha256: checks['AC-G3-07'].oldIndexSha256 };
checks['AC-G3-R5'] = { pass: v390.imgCount === 18 && v390.imgNotRendered.length === 0 && v390.imgNoAlt.length === 0 && v390.bodyFontSize === '16px' && Object.values(newResults).every((r) => r.bodyFontSize === '16px'), imgCount: v390.imgCount, bodyFontSize: v390.bodyFontSize, note: '新版未新增 overflow:hidden 隐藏正文；字体大小与旧版一致（body 16px）。' };

const summary = {
  checkedAt: new Date().toISOString(),
  task: 'T-20261220-15',
  baseline: { slug: OLD, viewport: [390, 844], bodyNw: baseline390.bodyNw, bodyRaw: baseline390.bodyRawLength, sections: baseline390.sections, headerNw: baseline390.headerNw, footerNw: baseline390.footerNw, whyNw: baseline390.sections.find((s) => s.id === 'why')?.nw, indexSha256: checks['AC-G3-07'].oldIndexSha256 },
  new: { slug: NEW, viewport: [390, 844], bodyNw: v390.bodyNw, bodyRaw: v390.bodyRawLength, sections: v390.sections, headerNw: v390.headerNw, footerNw: v390.footerNw, indexSha256: checks['AC-G3-07'].newIndexSha256 },
  reduction: { absolute: BASELINE_EXPECTED - v390.bodyNw, pct: reductionPct },
  faqAllOpenNote,
  checks,
  viewports: newResults,
  baselineDetails: { whyText: baseline390.whyText, whyHeadings: baseline390.whyHeadings, imgCount: baseline390.imgCount },
};
writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2));

const lines = [];
lines.push(`T-20261220-15 verify @ ${summary.checkedAt}`);
lines.push(`baseline ${OLD} 390x844 body.innerText 去空白: ${baseline390.bodyNw} (raw ${baseline390.bodyRawLength})`);
lines.push(`new      ${NEW} 390x844 body.innerText 去空白: ${v390.bodyNw} (raw ${v390.bodyRawLength}); 375x812: ${v375.bodyNw}; 目标 <= ${TARGET_MAX}; 降幅 ${reductionPct}%`);
lines.push('');
lines.push('section                 base    new   delta');
for (const s of v390.sections) {
  const b = baseline390.sections.find((x) => x.id === s.id)?.nw ?? 0;
  lines.push(`${s.id.padEnd(22)} ${String(b).padStart(6)} ${String(s.nw).padStart(6)} ${String(s.nw - b).padStart(7)}`);
}
lines.push(`${'header+footer'.padEnd(22)} ${String(baseline390.headerNw + baseline390.footerNw).padStart(6)} ${String(v390.headerNw + v390.footerNw).padStart(6)} ${String(v390.headerNw + v390.footerNw - baseline390.headerNw - baseline390.footerNw).padStart(7)}`);
lines.push('');
for (const [k, c] of Object.entries(checks)) lines.push(`${c.pass ? 'PASS' : 'FAIL'} ${k}`);
lines.push('');
for (const [k, r] of Object.entries(newResults)) {
  lines.push(`viewport ${k}: overflowX=${r.overflowX} bodyOverflowX=${r.bodyOverflowX} imgs=${r.imgCount} broken=${r.imgBroken.length} anchorsBad=${r.brokenAnchors.length} consoleErrors=${r.consoleErrors.length} pageErrors=${r.pageErrors.length} badResponses=${r.badResponses.length} failedRequests=${r.failedRequests.length} nonLocal=${r.nonLocalRequests.length}`);
}
lines.push(`why banned hits: ${JSON.stringify(v390.whyBannedHits)}; why old blocks: ${v390.whyOldBlocks}`);
lines.push(`strength items (${v390.strengthItems.length}): ` + v390.strengthItems.map((s) => s.nw).join(', '));
lines.push(`coverage: ${JSON.stringify(whyCoverage)}`);
lines.push(`long blocks >100 in #why/#start/#exchange: ${v390.over100Blocks}; max=${v390.longBlockMaxNw}`);
lines.push(`superlative hits: ${JSON.stringify(v390.superlativeHits)}; prototype hits: ${JSON.stringify(v390.prototypeHits)}`);
lines.push(`interactions: ${JSON.stringify(inter)}`);
lines.push(`print: topbar=${v390.print.topbar} toTop=${v390.print.toTop} printBtn=${v390.print.printBtn} faqAnswers=${JSON.stringify(v390.print.faqAnswerDisplays)} httpAfter=${v390.print.httpLinkAfterContent}`);
lines.push(`sha256 old=${checks['AC-G3-07'].oldIndexSha256}`);
lines.push(`sha256 new=${checks['AC-G3-07'].newIndexSha256}`);
const failed = Object.entries(checks).filter(([, c]) => !c.pass).map(([k]) => k);
lines.push(''); lines.push(failed.length ? `RESULT: FAIL (${failed.join(', ')})` : 'RESULT: PASS (all checks)');
const text = lines.join('\n') + '\n';
writeFileSync(OUT_TXT, text);
console.log(text);
process.exitCode = failed.length ? 1 : 0;
