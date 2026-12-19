import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const BASE = process.env.MANUAL_URL || 'http://127.0.0.1:8787/index.html';
const OUT = join(ROOT, 'docs', 'preview', 'user-guide-2026-12-20');
mkdirSync(join(OUT, 'screenshots'), { recursive: true });

const browser = await chromium.launch();
const results = [];
let allLinks = [];
for (const [w, h, tag] of [[375, 812, '375'], [390, 844, '390'], [768, 1024, '768'], [1280, 900, '1280']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  // 逐屏滚动，触发 lazy 图片加载
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += Math.max(300, Math.floor(h * 0.8))) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(80);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const res = await page.evaluate(() => {
    const imgs = [...document.images];
    const anchors = [...document.querySelectorAll('a[href^="#"]')].map((a) => ({
      href: a.getAttribute('href'),
      ok: Boolean(a.getAttribute('href') && document.querySelector(a.getAttribute('href'))),
    }));
    const links = [...new Set([...document.querySelectorAll('a[href^="http"]')].map((a) => a.href))];
    return {
      viewport: [innerWidth, innerHeight],
      overflow: document.documentElement.scrollWidth - innerWidth,
      bodyOverflow: document.body.scrollWidth - innerWidth,
      imgCount: imgs.length,
      imgBroken: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')),
      brokenAnchors: anchors.filter((a) => !a.ok),
      links,
      title: document.title,
      sections: [...document.querySelectorAll('main section')].map((s) => s.id || '(hero)'),
      height: document.documentElement.scrollHeight,
      h1: document.querySelector('h1')?.textContent,
    };
  });
  allLinks = res.links;
  if (tag === '375' || tag === '390' || tag === '1280') {
    await page.screenshot({ path: join(OUT, 'screenshots', `manual-${tag}.png`) });
  }
  await page.emulateMedia({ media: 'print' });
  const print = await page.evaluate(() => ({
    topbar: getComputedStyle(document.querySelector('.topbar')).display,
    toTop: getComputedStyle(document.querySelector('.to-top')).display,
    pageBg: getComputedStyle(document.body).backgroundColor,
  }));
  results.push({ tag, ...res, print });
  await ctx.close();
}

const linkStatus = [];
for (const url of allLinks) {
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'follow' });
    linkStatus.push({ url, status: res.status });
  } catch (e) {
    linkStatus.push({ url, error: String(e) });
  }
}
const out = { checkedAt: new Date().toISOString(), baseUrl: BASE, results, linkStatus };
writeFileSync(join(OUT, 'capture', 'verify-final-report.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  viewports: results.map((r) => ({ tag: r.tag, overflow: r.overflow, bodyOverflow: r.bodyOverflow, imgs: r.imgCount, broken: r.imgBroken, brokenAnchors: r.brokenAnchors.length, sections: r.sections, height: r.height, printTopbar: r.print.topbar })),
  linkStatus,
}, null, 2));
await browser.close();
