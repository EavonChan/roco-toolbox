/**
 * 材质与动效对照稿 · 自动化验收
 * 运行：node docs/prototypes/material-motion-2026-12-22/verify.mjs
 * 依赖：Playwright（若 worktree 无 node_modules，可用 PLAYWRIGHT_PKG 指向含 playwright 的 package.json）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const protoFile = path.resolve(here, '../material-motion-2026-12-22.html');
const shotDir = path.join(here, 'screenshots');
fs.mkdirSync(shotDir, { recursive: true });

let chromium;
try {
  const req = createRequire(process.env.PLAYWRIGHT_PKG || path.join(repoRoot, 'package.json'));
  ({ chromium } = req('playwright'));
} catch {
  ({ chromium } = createRequire('D:/Code/roco-toolbox-clone/package.json')('playwright'));
}

const results = [];
let failed = 0;
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: String(detail) });
  if (!ok) failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + detail);
}

const browser = await chromium.launch();
const errors = [];
const animCalls = [];
async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await page.addInitScript(() => {
    window.__animCalls = [];
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (frames, opts) {
      try { window.__animCalls.push({ tag: this.tagName, cls: this.className, frames, opts }); } catch {}
      return orig.call(this, frames, opts);
    };
  });
  await page.goto(pathToFileURL(protoFile).href);
  await page.waitForTimeout(600);
  return { ctx, page };
}

/* ---------- 1. 桌面主视图 & 材质 ---------- */
const { ctx: dctx, page } = await newPage({ width: 1280, height: 1000 });
const htmlSrc = fs.readFileSync(protoFile, 'utf8');
const annCount = (htmlSrc.match(/data-ann\s*=/g) || []).length;
check('data-ann ≥ 40', annCount >= 40, `data-ann ${annCount} 处`);
check('无外部依赖（自包含）', !/<link[^>]+stylesheet/i.test(htmlSrc) && !/<script[^>]+src=/i.test(htmlSrc), '无外链 CSS / JS');
await page.screenshot({ path: path.join(shotDir, 'desktop-1280-glass-full.png'), fullPage: true });

const expectFilter = {
  none: 'none',
  blur: 'blur(16px)',
};
for (const mat of ['none', 'blur', 'glass']) {
  await page.click(`.chip[data-material="${mat}"]`);
  await page.waitForTimeout(120);
  const ds = await page.evaluate(() => document.documentElement.dataset.material);
  const filter = await page.evaluate((m) => {
    if (m === 'glass') {
      const layer = document.querySelector('.appbar .lg-refract');
      const cs = getComputedStyle(layer);
      return cs.backdropFilter + ' | ' + cs.filter;
    }
    return getComputedStyle(document.querySelector('.appbar')).backdropFilter;
  }, mat);
  const pressed = await page.getAttribute(`.chip[data-material="${mat}"]`, 'aria-pressed');
  check(`材质 ${mat} 切换`, ds === mat && pressed === 'true', `data-material=${ds} aria-pressed=${pressed}`);
  check(`材质 ${mat} 滤镜`, mat === 'glass' ? (filter.includes('blur(3px)') && filter.includes('glass-distortion')) : filter.includes(expectFilter[mat]), `filter=${filter}`);
  await page.locator('#phone').screenshot({ path: path.join(shotDir, `material-${mat}-390.png`) });
}

/* 用户 2026-12-22 配方：毛玻璃 = linear-gradient(#fff2, transparent) + 1px rgba(255,255,255,.1) + 0 25px 25px rgba(0,0,0,.25) */
await page.click('.chip[data-material="blur"]');
await page.waitForTimeout(120);
const blurCss = await page.evaluate(() => {
  const cs = getComputedStyle(document.querySelector('.appbar'));
  return { bg: cs.backgroundImage, border: cs.borderTopColor, shadow: cs.boxShadow, bf: cs.backdropFilter };
});
check('毛玻璃：linear-gradient(#fff2, transparent)', blurCss.bg.includes('linear-gradient') && blurCss.bg.includes('rgba(255, 255, 255, 0.133)'), blurCss.bg);
check('毛玻璃：1px 白描边 + 25px 柔影 + 16px 模糊', blurCss.border === 'rgba(255, 255, 255, 0.1)' && blurCss.shadow === 'rgba(0, 0, 0, 0.25) 0px 25px 25px 0px' && blurCss.bf === 'blur(16px)', `border=${blurCss.border} shadow=${blurCss.shadow} bf=${blurCss.bf}`);

/* 液态玻璃：lucasromerodb/liquid-glass-effect-macos 的 折射层 + tint + 高光 结构 */
await page.click('.chip[data-material="glass"]');
await page.waitForTimeout(120);
const glassCss = await page.evaluate(() => {
  const ab = document.querySelector('.appbar');
  const layer = ab.querySelector('.lg-refract');
  const cs = getComputedStyle(ab);
  const ls = getComputedStyle(layer);
  return {
    layers: document.querySelectorAll('.surface > .lg-refract').length,
    surfaces: document.querySelectorAll('.surface').length,
    enabled: [...document.querySelectorAll('.surface[data-mat-on="on"]')].length,
    enabledMissing: [...document.querySelectorAll('.surface[data-mat-on="on"]')].filter((el) => !el.querySelector(':scope > .lg-refract')).length,
    offWithLayer: [...document.querySelectorAll('.surface[data-mat-on="off"]')].filter((el) => { const l = el.querySelector(':scope > .lg-refract'); return l && getComputedStyle(l).display !== 'none'; }).length,
    bgc: cs.backgroundColor,
    shadow: cs.boxShadow,
    layerBF: ls.backdropFilter,
    layerFilter: ls.filter,
    layerRadius: ls.borderRadius,
    svg: !!document.querySelector('#glass-distortion feTurbulence') && !!document.querySelector('#glass-distortion feDisplacementMap'),
  };
});
check('液态玻璃：加入材质的 surface 有折射层，未加入的没有', glassCss.layers === glassCss.enabled && glassCss.enabledMissing === 0 && glassCss.offWithLayer === 0 && glassCss.enabled >= 25 && glassCss.surfaces > glassCss.enabled, `layers=${glassCss.layers} enabled=${glassCss.enabled} surfaces=${glassCss.surfaces} offWithLayer=${glassCss.offWithLayer}`);
check('液态玻璃：折射层 blur(3px) + url(#glass-distortion)', glassCss.layerBF === 'blur(3px)' && glassCss.layerFilter.includes('glass-distortion') && glassCss.svg, `backdrop=${glassCss.layerBF} filter=${glassCss.layerFilter} svg=${glassCss.svg}`);
check('液态玻璃：25% 白 tint + 内外高光', glassCss.bgc === 'rgba(255, 255, 255, 0.25)' && glassCss.shadow.includes('inset') && glassCss.shadow.includes('rgba(255, 255, 255, 0.5)'), `bg=${glassCss.bgc} shadow=${glassCss.shadow.slice(0, 90)}…`);

/* 材质只剩 3 档：无 / 毛玻璃 / 液态玻璃（2026-12-22 用户：移除亚克力和哑光纸感） */
const matChips = await page.evaluate(() => [...document.querySelectorAll('.chip[data-material]')].map((b) => b.dataset.material));
check('材质仅 3 档（无 / 毛玻璃 / 液态玻璃）', JSON.stringify(matChips) === JSON.stringify(['none', 'blur', 'glass']), matChips.join(','));
const removedRules = await page.evaluate(() => {
  const hits = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      const t = (r.selectorText || '') + ' ' + (r.cssText || '');
      if (/data-material=["']?(acrylic|matte)/.test(t)) hits.push(t.slice(0, 70));
    }
  }
  return hits;
});
check('亚克力 / 哑光纸感样式已移除', removedRules.length === 0, removedRules.join(' | ') || '0 rules');

/* 精灵卡片材质：可选加入，默认不选 */
await page.click('.tab-btn[data-tab="2"]');
await page.waitForTimeout(260);
const readPet = () => page.evaluate(() => {
  const pet = document.querySelector('.coll-card[data-kind="pet"]');
  const egg = document.querySelector('.coll-card[data-kind="egg"]');
  const cs = getComputedStyle(pet);
  const es = getComputedStyle(egg);
  return {
    attr: document.documentElement.dataset.petMaterial,
    rowText: document.querySelector('[data-set-val="petMaterial"]').textContent,
    chip: document.querySelector('.scope-chip[data-scope="pet"]').getAttribute('aria-pressed'),
    petBg: cs.backgroundColor, petImg: cs.backgroundImage, petBf: cs.backdropFilter,
    petLayer: pet.querySelector('.lg-refract') ? getComputedStyle(pet.querySelector('.lg-refract')).display : 'MISSING',
    eggBg: es.backgroundColor, eggLayer: getComputedStyle(egg.querySelector('.lg-refract')).display,
  };
});
let pet = await readPet();
check('精灵卡片材质默认不选', pet.attr === 'off' && pet.chip === 'false' && pet.rowText === '不加入', `attr=${pet.attr} chip=${pet.chip} row=${pet.rowText}`);
check('默认精灵卡片不吃材质（纯白卡、无折射层）', pet.petBg === 'rgb(255, 255, 255)' && pet.petImg === 'none' && pet.petBf === 'none' && pet.petLayer === 'MISSING', `bg=${pet.petBg} img=${pet.petImg} bf=${pet.petBf} layer=${pet.petLayer}`);
check('对照：蛋卡片仍吃材质', pet.eggBg === 'rgba(255, 255, 255, 0.25)' && pet.eggLayer === 'block', `egg bg=${pet.eggBg} layer=${pet.eggLayer}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'collect-pet-material-off-glass-390.png') });
await page.click('.scope-chip[data-scope="pet"]');
await page.waitForTimeout(160);
pet = await readPet();
check('开启后精灵卡片加入当前材质', pet.attr === 'on' && pet.chip === 'true' && pet.rowText === '加入' && pet.petBg === 'rgba(255, 255, 255, 0.25)' && pet.petLayer === 'block', `attr=${pet.attr} chip=${pet.chip} row=${pet.rowText} bg=${pet.petBg} layer=${pet.petLayer}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'collect-pet-material-on-glass-390.png') });
await page.click('.tab-btn[data-tab="3"]');
await page.waitForTimeout(240);
await page.click('#setPetMaterial');
await page.waitForTimeout(160);
pet = await readPet();
check('「我的」页关闭后精灵卡片回到不加入材质，范围开关同步', pet.attr === 'off' && pet.chip === 'false' && pet.rowText === '不加入' && pet.petBg === 'rgb(255, 255, 255)' && (pet.petLayer === 'MISSING' || pet.petLayer === 'none'), `attr=${pet.attr} chip=${pet.chip} row=${pet.rowText} bg=${pet.petBg} layer=${pet.petLayer}`);
await page.click('.tab-btn[data-tab="0"]');
await page.waitForTimeout(240);

/* 深色底色 */
await page.click('.chip[data-theme="dark"]');
await page.waitForTimeout(150);
const darkBg = await page.evaluate(() => getComputedStyle(document.querySelector('.hero-card')).backgroundImage);
check('深色底色切换', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark' && darkBg.includes('linear-gradient'), 'theme=dark, glass surface gradient');
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'material-glass-dark-390.png') });
await page.click('.chip[data-theme="light"]');
await page.waitForTimeout(100);

/* ---------- 2. 动效档位 ---------- */
async function rootVar(name) { return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name); }
await page.click('.chip[data-motion="full"]');
check('动效完整 token', (await rootVar('--dur-press')) === '110ms' && (await rootVar('--dur-base')) === '200ms', `press=${await rootVar('--dur-press')} base=${await rootVar('--dur-base')}`);
await page.click('.chip[data-motion="soft"]');
check('动效轻柔 token（×0.8）', (await rootVar('--dur-press')) === '90ms' && (await rootVar('--dur-base')) === '160ms', `press=${await rootVar('--dur-press')} base=${await rootVar('--dur-base')}`);
await page.click('.chip[data-motion="off"]');
check('动效关闭 token', (await rootVar('--dur-press')) === '1ms' && (await rootVar('--dur-base')) === '1ms', `press=${await rootVar('--dur-press')} base=${await rootVar('--dur-base')}`);
await page.click('.chip[data-motion="full"]');
await page.check('#reduceSim');
await page.waitForTimeout(60);
check('系统减少动态效果 → 自动轻柔', (await page.evaluate(() => document.documentElement.dataset.motion)) === 'soft' && (await page.textContent('#reduceState')).includes('轻柔'), `data-motion=${await page.evaluate(() => document.documentElement.dataset.motion)}`);
await page.uncheck('#reduceSim');
await page.waitForTimeout(60);
check('取消模拟 → 回到完整', (await page.evaluate(() => document.documentElement.dataset.motion)) === 'full', 'data-motion=full');

/* ---------- 3. 交互：展开 / 堆叠卡 ---------- */
await page.click('#expandBtn');
await page.waitForTimeout(320);
let exp = await page.evaluate(() => {
  const card = document.querySelector('#heroCard');
  return { open: card.classList.contains('open'), aria: document.querySelector('#expandBtn').getAttribute('aria-expanded'), h: document.querySelector('#heroExpand').getBoundingClientRect().height };
});
check('展开配窝详情', exp.open && exp.aria === 'true' && exp.h > 40, `open=${exp.open} aria=${exp.aria} height=${exp.h.toFixed(1)}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'board-expanded-glass-390.png') });
await page.click('#expandBtn');
await page.waitForTimeout(320);
exp = await page.evaluate(() => ({ open: document.querySelector('#heroCard').classList.contains('open'), h: document.querySelector('#heroExpand').getBoundingClientRect().height }));
check('收起配窝详情', !exp.open && exp.h < 1, `open=${exp.open} height=${exp.h.toFixed(1)}`);

const t1 = await page.textContent('#stackTitle');
await page.click('#stackBtn');
await page.waitForTimeout(300);
const t2 = await page.textContent('#stackTitle');
await page.click('#stackBtn');
await page.waitForTimeout(300);
const t3 = await page.textContent('#stackTitle');
check('堆叠卡换一批', t1 === '暖阳绒窝' && t2 === '潮汐贝壳窝' && t3 === '星辉苔藓窝', `${t1} → ${t2} → ${t3}`);

/* ---------- 4. 页签方向转场 & 分段控件 ---------- */
await page.evaluate(() => { window.__animCalls.length = 0; });
await page.click('.tab-btn[data-tab="1"]');
await page.waitForTimeout(260);
let pg = await page.evaluate(() => ({ active: document.querySelector('.page.active').dataset.page, title: document.querySelector('#appTitle').textContent, calls: window.__animCalls }));
check('切到家页面', pg.active === 'home' && pg.title === '家园', `page=${pg.active} title=${pg.title}`);
check('前进方向转场（+12px）', pg.calls.some((c) => c.frames && c.frames[0] && c.frames[0].transform === 'translateX(12px)'), JSON.stringify(pg.calls.filter((c) => c.frames && c.frames[0] && c.frames[0].transform).map((c) => c.frames[0].transform)));
await page.evaluate(() => { window.__animCalls.length = 0; });
await page.click('.tab-btn[data-tab="0"]');
await page.waitForTimeout(260);
pg = await page.evaluate(() => ({ active: document.querySelector('.page.active').dataset.page, calls: window.__animCalls }));
check('返回方向转场（-12px）', pg.active === 'board' && pg.calls.some((c) => c.frames && c.frames[0] && c.frames[0].transform === 'translateX(-12px)'), JSON.stringify(pg.calls.filter((c) => c.frames && c.frames[0] && c.frames[0].transform).map((c) => c.frames[0].transform)));

await page.click('.tab-btn[data-tab="2"]');
await page.waitForTimeout(260);
const segInitial = await page.evaluate(() => ({ i: getComputedStyle(document.querySelector('#segTrack')).getPropertyValue('--seg-i').trim(), thumb: getComputedStyle(document.querySelector('.seg-thumb')).transform }));
await page.click('.seg-btn[data-seg="2"]');
await page.waitForTimeout(260);
const segEgg = await page.evaluate(() => ({
  i: getComputedStyle(document.querySelector('#segTrack')).getPropertyValue('--seg-i').trim(),
  thumb: getComputedStyle(document.querySelector('.seg-thumb')).transform,
  visible: [...document.querySelectorAll('.coll-card')].filter((c) => !c.hidden).length,
  summary: document.querySelector('#collCount').textContent,
}));
check('分段控件滑块移动', segInitial.i === '0' && segEgg.i === '2' && segEgg.thumb !== segInitial.thumb, `thumb ${segInitial.thumb} → ${segEgg.thumb}`);
check('分段筛选「蛋」', segEgg.visible === 2 && segEgg.summary.includes('蛋 · 3'), `visible=${segEgg.visible} summary=${segEgg.summary}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'collect-egg-glass-390.png') });
await page.click('.seg-btn[data-seg="1"]');
await page.waitForTimeout(220);
const segPet = await page.evaluate(() => [...document.querySelectorAll('.coll-card')].filter((c) => !c.hidden).length);
check('分段筛选「精灵」', segPet === 2, `visible=${segPet}`);
await page.click('.seg-btn[data-seg="0"]');
await page.waitForTimeout(220);

/* ---------- 5. 弹窗：居中、入场/退场、成功勾线 ---------- */
await page.click('.tab-btn[data-tab="0"]');
await page.waitForTimeout(240);
await page.click('#fab');
await page.waitForTimeout(320);
let modal = await page.evaluate(() => {
  const layer = document.querySelector('#modalLayer');
  const panel = document.querySelector('.modal-panel');
  const phone = document.querySelector('#phone').getBoundingClientRect();
  const r = panel.getBoundingClientRect();
  return {
    open: layer.classList.contains('open') && !layer.hidden,
    cx: r.left + r.width / 2, cy: r.top + r.height / 2,
    px: phone.left + phone.width / 2, py: phone.top + phone.height / 2,
    transform: getComputedStyle(panel).transform,
    scrim: getComputedStyle(document.querySelector('.scrim')).opacity,
    title: document.querySelector('#modalTitle').textContent,
  };
});
check('弹窗打开且标题正确', modal.open && modal.title === '发布需求', `open=${modal.open} title=${modal.title}`);
check('弹窗严格居中（非底部）', Math.abs(modal.cx - modal.px) < 1.5 && Math.abs(modal.cy - modal.py) < 1.5, `panel中心(${modal.cx.toFixed(1)},${modal.cy.toFixed(1)}) phone中心(${modal.px.toFixed(1)},${modal.py.toFixed(1)})`);
const mtx = modal.transform === 'none' ? [1, 0, 0, 1, 0, 0] : (modal.transform.match(/matrix\(([^)]+)\)/) || ['', '0,0,0,0,99,99'])[1].split(',').map(Number);
check('弹窗入场结束 transform=none（或仅剩 <0.5px 的浮点余量）', Math.abs(mtx[0] - 1) < 0.005 && Math.abs(mtx[1]) < 0.005 && Math.abs(mtx[2]) < 0.005 && Math.abs(mtx[3] - 1) < 0.005 && Math.abs(mtx[4]) < 0.5 && Math.abs(mtx[5]) < 0.5 && modal.scrim === '1', `transform=${modal.transform} scrim=${modal.scrim}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'modal-publish-glass-390.png') });

await page.fill('#needName', '星辉苔藓蛋');
await page.fill('#needQty', '2');
await page.click('#confirmPublish');
await page.waitForTimeout(320);
await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.animationName === 'draw-check').map(a => a.finished.catch(() => {}))));
const success = await page.evaluate(() => ({
  has: !!document.querySelector('.success'),
  title: document.querySelector('#modalTitle') && document.querySelector('#modalTitle').textContent,
  sub: document.querySelector('.success .modal-sub') && document.querySelector('.success .modal-sub').textContent,
  anim: getComputedStyle(document.querySelector('.check path')).animationName,
  dash: getComputedStyle(document.querySelector('.check path')).strokeDashoffset,
}));
check('发布成功勾线动画', success.has && success.title === '已发布' && success.anim === 'draw-check' && success.dash === '0px', `anim=${success.anim} dashoffset=${success.dash}`);
check('成功文案使用输入值', success.sub.includes('星辉苔藓蛋 · 需求 2 枚'), success.sub.replace(/\n/g, ' / '));
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'modal-success-glass-390.png') });
await page.click('[data-ann="modal-done"]');
await page.waitForTimeout(300);
check('弹窗关闭后隐藏', await page.evaluate(() => document.querySelector('#modalLayer').hidden), 'hidden=true');

await page.click('.row[data-egg="1"]');
await page.waitForTimeout(320);
const eggModal = await page.evaluate(() => ({ title: document.querySelector('#modalTitle').textContent, open: document.querySelector('#modalLayer').classList.contains('open') }));
check('蛋仓行 → 居中蛋详情', eggModal.open && eggModal.title === '暖阳绒蛋', `title=${eggModal.title}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
check('Esc 关闭弹窗', await page.evaluate(() => document.querySelector('#modalLayer').hidden), 'hidden=true');

/* ---------- 5b. 材质加入范围：逐类可选（2026-12-22 第三轮） ---------- */
const scopeDefault = await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.scope-chip')].map((b) => [b.dataset.scope, b.getAttribute('aria-pressed')]),
  label: document.querySelector('#scopeLabel').textContent,
  spec: document.querySelector('#specLine').textContent,
}));
check('材质范围 19 类，默认仅精灵卡片不加入', scopeDefault.chips.length === 19 && scopeDefault.chips.filter((c) => c[1] === 'false').map((c) => c[0]).join(',') === 'pet' && scopeDefault.label === '18 / 19 类已加入' && scopeDefault.spec.includes('scope=18/19'), `chips=${scopeDefault.chips.length} off=${scopeDefault.chips.filter((c) => c[1] === 'false').map((c) => c[0]).join(',')} label=${scopeDefault.label} spec=${scopeDefault.spec}`);

/* 收集页：搜索框 */
await page.click('.tab-btn[data-tab="2"]');
await page.waitForTimeout(260);
const collectState = () => page.evaluate(() => ({
  visible: [...document.querySelectorAll('.coll-card')].filter((c) => !c.hidden).map((c) => c.querySelector('.coll-name').textContent),
  order: [...document.querySelectorAll('.coll-card')].map((c) => c.dataset.order).join(','),
  summary: document.querySelector('#collCount').textContent,
  expanded: document.querySelector('#sortSelect').getAttribute('aria-expanded'),
  menuHidden: document.querySelector('#sortMenu').hidden,
  sortLabel: document.querySelector('#sortLabel').textContent,
}));
await page.fill('#collSearch', '绒');
await page.waitForTimeout(120);
let cs1 = await collectState();
check('搜索框：输入「绒」筛出 2 张卡', cs1.visible.length === 2 && cs1.visible.includes('绒绒') && cs1.visible.includes('蜜桃绒蛋') && cs1.summary === '搜索「绒」· 2 个结果', `visible=${cs1.visible.join('/')} summary=${cs1.summary}`);
await page.click('.seg-btn[data-seg="2"]');
await page.waitForTimeout(180);
cs1 = await collectState();
check('搜索与分段叠加：「蛋」+「绒」只剩蜜桃绒蛋', cs1.visible.length === 1 && cs1.visible[0] === '蜜桃绒蛋' && cs1.summary.includes('1 个结果'), `visible=${cs1.visible.join('/')} summary=${cs1.summary}`);
await page.click('.seg-btn[data-seg="0"]');
await page.waitForTimeout(160);
await page.fill('#collSearch', '不存在的蛋');
await page.waitForTimeout(100);
cs1 = await collectState();
check('搜索无结果：0 张卡且摘要如实', cs1.visible.length === 0 && cs1.summary === '搜索「不存在的蛋」· 0 个结果', `visible=${cs1.visible.length} summary=${cs1.summary}`);
await page.fill('#collSearch', '');
await page.waitForTimeout(120);
cs1 = await collectState();
check('清空搜索恢复 4 张卡与默认摘要', cs1.visible.length === 4 && cs1.summary === '共 12 只精灵 · 3 枚蛋', `visible=${cs1.visible.length} summary=${cs1.summary}`);

/* 收集页：下拉排序 */
await page.click('#sortSelect');
await page.waitForTimeout(140);
cs1 = await collectState();
const optCount = await page.locator('#sortMenu .drop-opt').count();
check('下拉框展开：3 个选项、aria-expanded=true', !cs1.menuHidden && cs1.expanded === 'true' && optCount === 3, `hidden=${cs1.menuHidden} expanded=${cs1.expanded} opts=${optCount}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'collect-search-dropdown-glass-390.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(120);
cs1 = await collectState();
check('Esc 收起下拉框', cs1.menuHidden && cs1.expanded === 'false', `hidden=${cs1.menuHidden} expanded=${cs1.expanded}`);
await page.click('#sortSelect');
await page.waitForTimeout(100);
await page.click('.drop-opt[data-sort="name"]');
await page.waitForTimeout(160);
cs1 = await collectState();
check('下拉选择「按名称」重排且收起', cs1.order !== '1,2,3,4' && cs1.sortLabel === '按名称' && cs1.menuHidden && cs1.expanded === 'false', `order=${cs1.order} label=${cs1.sortLabel} hidden=${cs1.menuHidden}`);
await page.click('#sortSelect');
await page.waitForTimeout(100);
await page.click('.drop-opt[data-sort="kind"]');
await page.waitForTimeout(160);
cs1 = await collectState();
check('下拉选择「精灵在前」：精灵卡排前', cs1.order === '1,3,2,4' && cs1.sortLabel === '精灵在前', `order=${cs1.order} label=${cs1.sortLabel}`);
await page.click('#sortSelect');
await page.waitForTimeout(100);
await page.click('.drop-opt[data-sort="default"]');
await page.waitForTimeout(160);
cs1 = await collectState();
check('下拉恢复「默认排序」', cs1.order === '1,2,3,4' && cs1.sortLabel === '默认排序', `order=${cs1.order} label=${cs1.sortLabel}`);
await page.click('#sortSelect');
await page.waitForTimeout(100);
await page.mouse.click(40, 500);
await page.waitForTimeout(120);
cs1 = await collectState();
check('点击下拉框外部收起', cs1.menuHidden && cs1.expanded === 'false', `hidden=${cs1.menuHidden}`);

/* 浮窗：看板左下，可收起/恢复；轻提示同属浮窗类 */
await page.click('.tab-btn[data-tab="0"]');
await page.waitForTimeout(260);
const floatState = () => page.evaluate(() => {
  const fw = document.querySelector('#floatWin');
  const cs = getComputedStyle(fw);
  const toast = getComputedStyle(document.querySelector('#toast'));
  return {
    hidden: fw.hidden, display: cs.display, bg: cs.backgroundColor, bf: cs.backdropFilter,
    layer: fw.querySelector('.lg-refract') ? getComputedStyle(fw.querySelector('.lg-refract')).display : 'MISSING',
    matOn: fw.dataset.matOn,
    toastBg: toast.backgroundColor, toastColor: toast.color, toastBf: toast.backdropFilter,
    toastLayer: document.querySelector('#toast').querySelector('.lg-refract') ? getComputedStyle(document.querySelector('#toast .lg-refract')).display : 'MISSING',
    inPhone: fw.getBoundingClientRect().right <= document.querySelector('#phone').getBoundingClientRect().right + 0.5,
  };
});
let fw = await floatState();
check('浮窗默认在看板左下、吃玻璃材质', !fw.hidden && fw.display === 'flex' && fw.bg === 'rgba(255, 255, 255, 0.25)' && fw.layer === 'block' && fw.inPhone, `hidden=${fw.hidden} bg=${fw.bg} layer=${fw.layer}`);
await page.click('.tab-btn[data-tab="1"]');
await page.waitForTimeout(240);
fw = await floatState();
check('浮窗只在家园看板出现', fw.hidden, `hidden on home=${fw.hidden}`);
await page.click('[data-quick="float"]');
await page.waitForTimeout(260);
fw = await floatState();
check('控制台「浮窗」：回到看板并恢复浮窗', !fw.hidden && (await page.evaluate(() => document.querySelector('.page.active').dataset.page)) === 'board', `hidden=${fw.hidden}`);
await page.click('#floatWinClose');
await page.waitForTimeout(160);
fw = await floatState();
check('点浮窗「×」收起并提示', fw.hidden && (await page.textContent('#toast')) === '浮窗已收起', `hidden=${fw.hidden} toast=${await page.textContent('#toast')}`);
await page.click('[data-quick="float"]');
await page.waitForTimeout(200);
await page.waitForTimeout(1700); /* 等「浮窗已收起」轻提示淡出，再拍浮窗本体 */
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'board-floatwin-glass-390.png') });

/* 弹窗打开时逐类开关：19 类都有实例；关 → 无模糊无折射；开 → 恢复材质 */
await page.click('#fab');
await page.waitForTimeout(320);
const scopeKeys = scopeDefault.chips.map((c) => c[0]);
await page.click('.scope-chip[data-scope="pet"]');
await page.waitForTimeout(80);
const readKey = (key) => page.evaluate((k) => {
  const els = [...document.querySelectorAll('[data-mat="' + k + '"]')];
  return {
    n: els.length,
    onCount: els.filter((e) => e.dataset.matOn === 'on').length,
    bf: [...new Set(els.map((e) => getComputedStyle(e).backdropFilter))],
    layers: els.filter((e) => e.classList.contains('surface') && e.tagName !== 'INPUT').map((e) => { const l = e.querySelector(':scope > .lg-refract'); return l ? getComputedStyle(l).display : 'MISSING'; }),
    layerBfs: els.filter((e) => e.classList.contains('surface') && e.tagName !== 'INPUT').map((e) => { const l = e.querySelector(':scope > .lg-refract'); return l ? getComputedStyle(l).backdropFilter : 'MISSING'; }),
    inputLayers: els.filter((e) => e.tagName === 'INPUT').reduce((n, e) => n + e.querySelectorAll('.lg-refract').length, 0),
  };
}, key);
const sweepBad = [];
for (const key of scopeKeys) {
  const before = await readKey(key);
  if (before.n === 0 || before.onCount !== before.n || before.layers.some((v) => v !== 'block') || before.layerBfs.some((v) => !v.includes('blur(3px)')) || before.inputLayers !== 0) { sweepBad.push(`${key}:ON n=${before.n} on=${before.onCount} layers=${before.layers.join('|')} layerBfs=${before.layerBfs.join('|')}`); continue; }
  await page.click(`.scope-chip[data-scope="${key}"]`);
  await page.waitForTimeout(50);
  const off = await readKey(key);
  if (off.onCount !== 0 || off.bf.some((v) => v !== 'none') || off.layers.some((v) => v !== 'none' && v !== 'MISSING')) sweepBad.push(`${key}:OFF on=${off.onCount} bf=${off.bf.join('|')} layers=${off.layers.join('|')}`);
  await page.click(`.scope-chip[data-scope="${key}"]`);
  await page.waitForTimeout(50);
  const on = await readKey(key);
  if (on.onCount !== on.n || on.layers.some((v) => v !== 'block') || on.layerBfs.some((v) => !v.includes('blur(3px)'))) sweepBad.push(`${key}:BACK on=${on.onCount}/${on.n} layers=${on.layers.join('|')} layerBfs=${on.layerBfs.join('|')}`);
}
check('19 类逐一关闭/恢复：关闭后无模糊无折射，恢复后重新吃材质', sweepBad.length === 0, sweepBad.length ? sweepBad.join(' ; ') : `19/19 类往返通过（${scopeKeys.join(',')}）`);
const afterSweep = await page.evaluate(() => ({ label: document.querySelector('#scopeLabel').textContent, pressed: document.querySelectorAll('.scope-chip[aria-pressed="true"]').length, inputLayers: [...document.querySelectorAll('#modalLayer input')].reduce((n, e) => n + e.querySelectorAll('.lg-refract').length, 0), inputOn: [...document.querySelectorAll('#modalLayer input')].map((e) => getComputedStyle(e).backgroundColor + '/' + getComputedStyle(e).backdropFilter) }));
check('逐类往返后 19 类全部加入，输入框吃材质但不注入折射层', afterSweep.label === '19 / 19 类已加入' && afterSweep.pressed === 19 && afterSweep.inputLayers === 0 && afterSweep.inputOn.every((v) => v === 'rgba(255, 255, 255, 0.25)/none'), `label=${afterSweep.label} pressed=${afterSweep.pressed} input=${afterSweep.inputOn.join(' | ')}`);
await page.click('.scope-chip[data-scope="pet"]');
await page.waitForTimeout(80);

/* 具体样式对照：ON 用材质 token，OFF 回到实心/原样 */
const styleOf = (sel) => page.evaluate((s) => { const e = document.querySelector(s); const c = getComputedStyle(e); const l = e.querySelector(':scope > .lg-refract'); const lc = l ? getComputedStyle(l) : null; return { bg: c.backgroundColor, img: c.backgroundImage, color: c.color, bf: c.backdropFilter, border: c.borderTopColor, layerDisplay: lc ? lc.display : 'MISSING', layerBf: lc ? lc.backdropFilter : 'MISSING', layerFilter: lc ? lc.filter : 'MISSING' }; }, sel);
const toggleScope = async (key) => { await page.click(`.scope-chip[data-scope="${key}"]`); await page.waitForTimeout(70); };
const offKeys = ['modal', 'btn', 'input', 'fab', 'appbar', 'tabbar', 'search', 'select', 'tag', 'float'];
for (const key of offKeys) await toggleScope(key);
const offStyles = {
  modal: await styleOf('.modal-panel'), primary: await styleOf('#confirmPublish'), ghost: await styleOf('[data-ann="modal-cancel"]'),
  input: await styleOf('#needName'), fab: await styleOf('#fab'), appbar: await styleOf('.appbar'), tabbar: await styleOf('.tabbar'),
  search: await styleOf('.search'), select: await styleOf('#sortSelect'), tag: await styleOf('.tag'), float: await styleOf('#floatWin'), toast: await styleOf('#toast'),
};
check('弹窗不加入：纯白面板、无模糊', offStyles.modal.bg === 'rgb(255, 255, 255)' && offStyles.modal.bf === 'none', `bg=${offStyles.modal.bg} bf=${offStyles.modal.bf}`);
check('按钮不加入：主按钮回到绿色实心、次按钮描边透明', offStyles.primary.img.includes('linear-gradient') && offStyles.primary.color === 'rgb(255, 255, 255)' && offStyles.primary.bf === 'none' && offStyles.ghost.bg === 'rgba(0, 0, 0, 0)' && offStyles.ghost.bf === 'none', `primary=${offStyles.primary.color}/${offStyles.primary.bf} ghost=${offStyles.ghost.bg}`);
check('输入框不加入：回到实心输入框、无模糊', offStyles.input.bg === 'rgb(255, 255, 255)' && offStyles.input.bf === 'none', `bg=${offStyles.input.bg} bf=${offStyles.input.bf}`);
check('悬浮按钮不加入：回到绿色渐变圆钮', offStyles.fab.img.includes('linear-gradient') && offStyles.fab.color === 'rgb(255, 255, 255)' && offStyles.fab.bf === 'none', `img=${offStyles.fab.img.slice(0, 40)}… color=${offStyles.fab.color}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'modal-controls-off-glass-390.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(320);
const offMore = { appbar: await styleOf('.appbar'), tabbar: await styleOf('.tabbar'), search: await styleOf('.search'), select: await styleOf('#sortSelect'), tag: await styleOf('.tag'), float: await styleOf('#floatWin'), toast: await styleOf('#toast') };
check('顶部栏 / 底部导航 / 搜索框 / 下拉框不加入：纯白表面、无模糊', [offMore.appbar, offMore.tabbar, offMore.search, offMore.select].every((s) => s.bg === 'rgb(255, 255, 255)' && s.bf === 'none'), `appbar=${offMore.appbar.bg}/${offMore.appbar.bf} tabbar=${offMore.tabbar.bg}/${offMore.tabbar.bf} search=${offMore.search.bg}/${offMore.search.bf} select=${offMore.select.bg}/${offMore.select.bf}`);
check('标签徽章不加入：回到浅绿底；浮窗不加入：回到白底（轻提示回到深色胶囊）', offMore.tag.bg === 'rgba(46, 125, 91, 0.12)' && offMore.tag.bf === 'none' && offMore.float.bg === 'rgb(255, 255, 255)' && offMore.float.bf === 'none' && offMore.toast.bf === 'none', `tag=${offMore.tag.bg}/${offMore.tag.bf} float=${offMore.float.bg}/${offMore.float.bf} toast=${offMore.toast.bg}/${offMore.toast.bf}`);

/* 全部恢复后与默认一致，并补拍范围面板 */
for (const key of offKeys) await toggleScope(key);
const onStyles = { modal: await styleOf('.modal-panel'), appbar: await styleOf('.appbar'), tabbar: await styleOf('.tabbar'), search: await styleOf('.search'), select: await styleOf('#sortSelect'), tag: await styleOf('.tag'), float: await styleOf('#floatWin'), toast: await styleOf('#toast') };
check('重新加入：弹窗 / 顶部栏 / 底部导航 / 搜索框 / 下拉框 / 浮窗恢复玻璃底与折射层', [onStyles.modal, onStyles.appbar, onStyles.tabbar, onStyles.search, onStyles.select, onStyles.float].every((s) => s.bg === 'rgba(255, 255, 255, 0.25)' && s.layerDisplay === 'block' && s.layerBf.includes('blur(3px)') && s.layerFilter.includes('glass-distortion')), `modal=${onStyles.modal.bg}/${onStyles.modal.layerBf} appbar=${onStyles.appbar.bg}/${onStyles.appbar.layerBf} tabbar=${onStyles.tabbar.bg}/${onStyles.tabbar.layerBf} search=${onStyles.search.bg}/${onStyles.search.layerBf} select=${onStyles.select.bg}/${onStyles.select.layerBf} float=${onStyles.float.bg}/${onStyles.float.layerBf}`);
check('重新加入：标签徽章与轻提示恢复材质底与折射层', onStyles.tag.bg === 'rgba(255, 255, 255, 0.25)' && onStyles.tag.layerBf.includes('blur(3px)') && onStyles.toast.bg === 'rgba(255, 255, 255, 0.25)' && onStyles.toast.color !== 'rgb(255, 255, 255)' && onStyles.toast.layerBf.includes('blur(3px)'), `tag=${onStyles.tag.bg}/${onStyles.tag.layerBf} toast=${onStyles.toast.bg}/${onStyles.toast.color}/${onStyles.toast.layerBf}`);
const finalScope = await page.evaluate(() => ({ label: document.querySelector('#scopeLabel').textContent, spec: document.querySelector('#specLine').textContent, pressed: [...document.querySelectorAll('.scope-chip[aria-pressed="false"]')].map((b) => b.dataset.scope).join(',') }));
check('范围面板回到默认并同步状态栏', finalScope.label === '18 / 19 类已加入' && finalScope.spec.includes('scope=18/19') && finalScope.pressed === 'pet', `label=${finalScope.label} spec=${finalScope.spec} off=${finalScope.pressed}`);
await page.evaluate(() => { const p = document.querySelector('.panel'); p.dataset.prevStyle = p.getAttribute('style') || ''; p.style.maxHeight = 'none'; p.style.overflow = 'visible'; });
await page.locator('.panel').screenshot({ path: path.join(shotDir, 'scope-panel-1280.png') });
await page.evaluate(() => { const p = document.querySelector('.panel'); const prev = p.dataset.prevStyle || ''; if (prev) p.setAttribute('style', prev); else p.removeAttribute('style'); });

/* ---------- 6. 按压：替代 vs 现状 ---------- */
async function pressTransform(selector) {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 26);
  await page.waitForTimeout(40);
  await page.mouse.down();
  let st = null;
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(40);
    st = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const cs = getComputedStyle(el);
      const after = getComputedStyle(el, '::after');
      return { transform: cs.transform, opacity: cs.opacity, veil: after.opacity };
    }, selector);
    /* 过渡第一帧可能仍是单位矩阵/零遮罩：等到真的离开初值再退出轮询 */
    const moved = st.transform && st.transform !== 'none' && st.transform !== 'matrix(1, 0, 0, 1, 0, 0)';
    if (moved || st.veil === '1' || parseFloat(st.opacity) < 0.99) break;
  }
  await page.waitForTimeout(120); /* 等 110ms 过渡收尾，避免抓到 0.995 的中间帧 */
  st = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const cs = getComputedStyle(el);
    const after = getComputedStyle(el, '::after');
    return { transform: cs.transform, opacity: cs.opacity, veil: after.opacity };
  }, selector);
  return { box, st };
}
let pr = await pressTransform('#heroCard');
check('替代按压：玻璃卡 scale(.98) + 变暗层', pr.st.transform.startsWith('matrix(0.98') && parseFloat(pr.st.veil) > 0.99 && pr.st.opacity === '1', `transform=${pr.st.transform} veil=${pr.st.veil}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'press-new-glass-390.png') });
await page.mouse.up();
await page.waitForTimeout(360); /* 等卡片松手后的收尾与可能的展开过渡稳定 */
await page.click('.chip[data-press="legacy"]');
await page.waitForTimeout(160);
pr = await pressTransform('#heroCard');
check('现状按压：scale(.93)+opacity .85', pr.st.transform.startsWith('matrix(0.93') && parseFloat(pr.st.opacity) > 0.8 && parseFloat(pr.st.opacity) < 0.9, `transform=${pr.st.transform} opacity=${pr.st.opacity}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'press-legacy-glass-390.png') });
await page.mouse.up();
await page.click('.chip[data-press="new"]');
await page.waitForTimeout(80);

/* ---------- 7. 动效关闭：反馈仍在、无位移动画 ---------- */
await page.click('.chip[data-motion="off"]');
await page.waitForTimeout(80);
pr = await pressTransform('#heroCard');
check('关闭动效：按压不缩放但立即变暗', pr.st.transform === 'none' && pr.st.veil === '1', `transform=${pr.st.transform} veil=${pr.st.veil}`);
await page.mouse.up();
await page.evaluate(() => { window.__animCalls.length = 0; });
await page.click('.tab-btn[data-tab="2"]');
await page.waitForTimeout(120);
const offAnim = await page.evaluate(() => ({ active: document.querySelector('.page.active').dataset.page, calls: window.__animCalls.length }));
check('关闭动效：切页无 WAAPI 动画', offAnim.active === 'collect' && offAnim.calls === 0, `calls=${offAnim.calls}`);
await page.click('.seg-btn[data-seg="1"]');
await page.waitForTimeout(80);
const offSeg = await page.evaluate(() => ({ i: getComputedStyle(document.querySelector('#segTrack')).getPropertyValue('--seg-i').trim(), dur: getComputedStyle(document.querySelector('.seg-thumb')).transitionDuration }));
check('关闭动效：分段仍即时切换', offSeg.i === '1' && parseFloat(offSeg.dur) <= 0.01, `i=${offSeg.i} duration=${offSeg.dur}`);
await page.click('.tab-btn[data-tab="0"]');
await page.waitForTimeout(80);
await page.click('#refreshBtn');
await page.waitForTimeout(60);
const skOff = await page.evaluate(() => ({
  skVisible: !document.querySelector('#skeleton').hidden,
  listHidden: document.querySelector('#eggList').hidden,
  skAnim: getComputedStyle(document.querySelector('.sk-row')).animationName,
  label: document.querySelector('.sk-label').textContent,
}));
check('关闭动效：静态骨架 + 加载中', skOff.skVisible && skOff.listHidden && skOff.skAnim === 'none' && skOff.label.includes('加载中'), `anim=${skOff.skAnim} label=${skOff.label}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'skeleton-off-glass-390.png') });
await page.waitForTimeout(520);
check('刷新完成恢复列表', await page.evaluate(() => document.querySelector('#skeleton').hidden && !document.querySelector('#eggList').hidden), 'list restored');
await page.click('.chip[data-motion="full"]');
await page.waitForTimeout(80);
await page.click('#refreshBtn');
await page.waitForTimeout(120);
const skFull = await page.evaluate(() => getComputedStyle(document.querySelector('.sk-row')).animationName);
check('完整动效：骨架流光', skFull === 'shimmer', `animation=${skFull}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'skeleton-full-glass-390.png') });
await page.waitForTimeout(1000);

/* 首屏错峰 */
await page.evaluate(() => { window.__animCalls.length = 0; });
await page.click('.tab-btn[data-tab="1"]');
await page.waitForTimeout(450);
const stagger = await page.evaluate(() => window.__animCalls.filter((c) => c.opts && c.opts.delay !== undefined && c.opts.delay > 0).map((c) => c.opts.delay));
check('首屏错峰（24ms 递增）', stagger.includes(24) && stagger.includes(48), `delays=${stagger.slice(0, 6).join(',')}`);

await page.click('.chip[data-motion="soft"]');
await page.waitForTimeout(80);
await page.evaluate(() => { window.__animCalls.length = 0; });
await page.click('.tab-btn[data-tab="0"]');
await page.waitForTimeout(300);
const softCalls = await page.evaluate(() => window.__animCalls.map((c) => ({ frames: c.frames, opts: c.opts })));
check('轻柔：淡入无位移、无错峰', softCalls.length > 0 && softCalls.every((c) => !c.frames[0].transform) && softCalls.every((c) => !c.opts.delay), `calls=${softCalls.length}`);

/* ---------- 8. 页面健康 ---------- */
check('无 console / page 错误', errors.length === 0, errors.length ? errors.join(' | ') : '0 errors');
await dctx.close();

/* ---------- 9. 移动端 375 / 390 / 320 布局 ---------- */
for (const w of [320, 375, 390]) {
  const { ctx, page: mp } = await newPage({ width: w, height: 900 });
  await mp.waitForTimeout(200);
  const lay = await mp.evaluate(() => {
    const de = document.documentElement;
    const phone = document.querySelector('#phone').getBoundingClientRect();
    const panel = document.querySelector('.panel').getBoundingClientRect();
    const overflow = [...document.querySelectorAll('button')].filter((b) => {
      const r = b.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(b).visibility === 'hidden') return false;
      return r.right > innerWidth + 0.6 || r.left < -0.6;
    }).length;
    return { sw: de.scrollWidth, iw: innerWidth, phoneL: phone.left, phoneR: phone.right, phoneW: phone.width, panelW: panel.width, overflow };
  });
  check(`移动端 ${w}px 无横向溢出`, lay.sw <= lay.iw && lay.phoneL >= 0 && lay.phoneR <= lay.iw + 0.5 && lay.overflow === 0, `scrollW=${lay.sw} innerW=${lay.iw} phone=${lay.phoneW.toFixed(1)} panel=${lay.panelW.toFixed(1)} overflowBtns=${lay.overflow}`);
  await mp.screenshot({ path: path.join(shotDir, `mobile-${w}-full.png`), fullPage: true });
  await mp.locator('#phone').screenshot({ path: path.join(shotDir, `phone-${w}.png`) });
  if (w === 390) {
    // 390 竖屏弹窗截图（整页）
    await mp.click('.tab-btn[data-tab="0"]');
    await mp.waitForTimeout(200);
    await mp.click('#fab');
    await mp.waitForTimeout(320);
    await mp.screenshot({ path: path.join(shotDir, 'mobile-390-modal.png'), fullPage: false });
  }
  await ctx.close();
}

await browser.close();
const summary = { at: new Date().toISOString(), total: results.length, failed, results };
fs.writeFileSync(path.join(here, 'verify-output.json'), JSON.stringify(summary, null, 2));
console.log(`\n${failed === 0 ? 'ALL PASS' : 'FAILED'} — ${results.length - failed}/${results.length}`);
process.exit(failed === 0 ? 0 : 1);
