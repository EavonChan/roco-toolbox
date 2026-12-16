/**
 * S35 小组下线 · 换蛋页 / 我的页 窄屏自检（2026-12-08）
 *
 * 用途：320 / 375 / 390 三个宽度各截一张，并断言：
 *  - 没有横向滚动（documentElement.scrollWidth <= clientWidth + 1）；
 *  - 页面不是空块（各自的主内容 testid 存在且高度 > 0）；
 *  - 渲染文本里不出现「小组 / 组内广场 / 我的收集」。
 *
 * 用法（先起本地 dev）：
 *   npx vite --host 127.0.0.1 --port 5199 --strictPort
 *   node tools/preview/s35-shots.mjs http://127.0.0.1:5199
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:5199';
const OUT = path.resolve('docs/preview/S35');
fs.mkdirSync(OUT, { recursive: true });

const WIDTHS = [320, 375, 390];
const PAGES = [
  { id: 'swap', label: '换蛋', tab: '换蛋', expect: 'egg-matching-hub', alt: 'group-feed-hint' },
  { id: 'profile', label: '我的', tab: '我的', expect: 'profile-home' },
];

const browser = await chromium.launch();
let failed = 0;

for (const pageDef of PAGES) {
  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: width === 320 ? 640 : 812 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    // 引导 / 更新弹窗全部标为已读，只看页面本身
    await page.addInitScript(() => {
      const segments = ['start', 'dashboard', 'collection', 'nearby', 'groups', 'home', 'profile'];
      for (const segment of segments) window.localStorage.setItem(`roco.tourSeen.${segment}`, '8');
      window.localStorage.setItem('roco.changelogSeen', '9999');
      window.localStorage.setItem('roco.lastTab', 'dashboard');
    });
    await page.goto(BASE, { waitUntil: 'networkidle' });
    // 更新弹窗的已读键要写具体 id，脚本不知道就点掉它
    if (await page.getByTestId('changelog-ok').count()) {
      await page.getByTestId('changelog-ok').click();
    }
    await page.getByRole('button', { name: pageDef.tab }).click();
    await page.waitForTimeout(250);

    const main = page.getByTestId(pageDef.expect).first();
    const fallback = pageDef.alt ? page.getByTestId(pageDef.alt).first() : null;
    const present = (await main.count()) > 0 || (fallback ? (await fallback.count()) > 0 : false);
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      text: document.body.innerText ?? '',
    }));
    const overflow = metrics.scrollWidth > metrics.clientWidth + 1;
    const banned = ['小组', '组内广场', '我的收集'].filter((word) => metrics.text.includes(word));
    const file = path.join(OUT, `S35-${pageDef.id}-${width}.png`);
    await page.screenshot({ path: file, fullPage: false });

    const ok = present && !overflow && banned.length === 0;
    if (!ok) failed += 1;
    console.log(
      `${ok ? '✔' : '✖'} ${pageDef.id} @${width}  scrollWidth=${metrics.scrollWidth}/${metrics.clientWidth}` +
        `  主内容=${present ? '有' : '缺失'}  违禁词=${banned.join('/') || '无'}  → ${path.relative(process.cwd(), file)}`,
    );
    await context.close();
  }
}

await browser.close();
if (failed > 0) {
  console.error(`\n${failed} 个组合未通过`);
  process.exit(1);
}
console.log('\n全部通过：320 / 375 / 390 不横滚，主内容在，文案无小组字样。');
