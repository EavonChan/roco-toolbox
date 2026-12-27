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
  glass: 'blur(14px)',
  acrylic: 'blur(20px)',
  matte: 'none',
};
for (const mat of ['none', 'blur', 'glass', 'acrylic', 'matte']) {
  await page.click(`.chip[data-material="${mat}"]`);
  await page.waitForTimeout(120);
  const ds = await page.evaluate(() => document.documentElement.dataset.material);
  const filter = await page.evaluate(() => getComputedStyle(document.querySelector('.appbar')).backdropFilter);
  const pressed = await page.getAttribute(`.chip[data-material="${mat}"]`, 'aria-pressed');
  check(`材质 ${mat} 切换`, ds === mat && pressed === 'true', `data-material=${ds} aria-pressed=${pressed}`);
  check(`材质 ${mat} 滤镜`, filter.includes(expectFilter[mat]), `appbar backdrop-filter=${filter}`);
  await page.locator('#phone').screenshot({ path: path.join(shotDir, `material-${mat}-390.png`) });
}
await page.click('.chip[data-material="glass"]');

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
check('弹窗入场结束 transform=none', modal.transform === 'none' && modal.scrim === '1', `transform=${modal.transform} scrim=${modal.scrim}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'modal-publish-glass-390.png') });

await page.fill('#needName', '星辉苔藓蛋');
await page.fill('#needQty', '2');
await page.click('#confirmPublish');
await page.waitForTimeout(320);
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

/* ---------- 6. 按压：替代 vs 现状 ---------- */
async function pressTransform(selector) {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 26);
  await page.mouse.down();
  await page.waitForTimeout(170);
  const st = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const cs = getComputedStyle(el);
    const after = getComputedStyle(el, '::after');
    return { transform: cs.transform, opacity: cs.opacity, veil: after.opacity };
  }, selector);
  return { box, st };
}
let pr = await pressTransform('#heroCard');
check('替代按压：玻璃卡 scale(.98) + 变暗层', pr.st.transform.startsWith('matrix(0.98') && pr.st.veil === '1' && pr.st.opacity === '1', `transform=${pr.st.transform} veil=${pr.st.veil}`);
await page.locator('#phone').screenshot({ path: path.join(shotDir, 'press-new-glass-390.png') });
await page.mouse.up();
await page.click('.chip[data-press="legacy"]');
await page.waitForTimeout(100);
pr = await pressTransform('#heroCard');
check('现状按压：scale(.93)+opacity .85', pr.st.transform.startsWith('matrix(0.93') && pr.st.opacity === '0.85', `transform=${pr.st.transform} opacity=${pr.st.opacity}`);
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
