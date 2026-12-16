import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = 'docs/汇报/S27-截图';
mkdirSync(OUT, { recursive: true });

const TEST_URL = 'https://test.roco-toolbox.pages.dev';
const PROD_URL = 'https://roco-toolbox.pages.dev';

const seedScript = ({ fakeServer, testUrl, prodUrl }) => {
  localStorage.setItem('roco.changelogSeen', '2026-11-28');
  for (const segment of ['start', 'dashboard', 'collection', 'groups', 'home', 'profile']) {
    localStorage.setItem(`roco.tourSeen.${segment}`, '7');
  }
  if (fakeServer) {
    window.__serverApplyCalls = 0;
    window.RocoServer = {
      read: () =>
        JSON.stringify({ current: testUrl, defaultUrl: testUrl, productionUrl: prodUrl }),
      apply: (url) => {
        window.__serverApplyCalls += 1;
        return JSON.stringify({ ok: true, message: `已切换到 ${url}，正在重新加载。`, baseUrl: url });
      },
      reset: () => JSON.stringify({ ok: true, message: '已切换到测试服，正在重新加载。', baseUrl: testUrl }),
    };
  }
};

const openProfile = async (browser, port, { fakeServer = false } = {}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await context.addInitScript(seedScript, { fakeServer, testUrl: TEST_URL, prodUrl: PROD_URL });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  // 测试构建会注入标注工具，右侧悬浮按钮会挡住设置弹层；截图与点击都先把它藏掉。
  await page.addStyleTag({ content: '#ma-root{display:none!important}' });
  await page.locator('[data-tour="tab-profile"]').click();
  await page.waitForTimeout(400);
  return { context, page };
};

const browser = await chromium.launch();
try {
  // 测试构建：设置里有「服务器地址」行，点开是浏览器版编辑器
  {
    const { context, page } = await openProfile(browser, 8811);
    const row = page.getByTestId('profile-settings-server');
    console.log(`test-build settings-server rows: ${await row.count()}`);
    await page.getByTestId('profile-settings-list').screenshot({ path: `${OUT}/01-设置行-测试构建-390.png` });
    await row.click();
    await page.waitForTimeout(300);
    await page.getByTestId('server-address-editor').screenshot({ path: `${OUT}/02-地址编辑器-测试构建-390.png` });

    // 错误地址：探活正文不是 {"ok":true} → 不保存并显示原因
    await page.route('https://bad.example.com/api/health', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html>not the api</html>' }),
    );
    await page.getByTestId('server-address-editor-input').fill('https://bad.example.com');
    await page.getByTestId('server-address-editor-save').click();
    await page.getByTestId('server-address-editor-notice').waitFor();
    console.log(
      `editor bad-address notice: ${await page.getByTestId('server-address-editor-notice').innerText()}`,
    );
    console.log(
      `editor bad-address saved: ${await page.evaluate(() => localStorage.getItem('roco.apiBase'))}`,
    );
    await page.getByTestId('server-address-editor').screenshot({ path: `${OUT}/03-地址探活失败-测试构建-390.png` });
    await context.close();
  }

  // 内测壳：连点 5 次只打开面板，不自动切站；快捷按钮点了才切
  {
    const { context, page } = await openProfile(browser, 8811, { fakeServer: true });
    const version = page.getByTestId('app-version');
    for (let tap = 0; tap < 5; tap += 1) await version.click();
    await page.getByTestId('server-address-panel').waitFor();
    console.log(`5-tap apply calls: ${await page.evaluate(() => window.__serverApplyCalls)}`);
    console.log(
      `5-tap toggle label: ${await page.getByTestId('server-address-toggle').innerText()}`,
    );
    await page.getByTestId('server-address-panel').screenshot({ path: `${OUT}/04-连点5次打开面板-390.png` });
    await page.getByTestId('server-address-toggle').click();
    await page.waitForTimeout(120);
    console.log(`after toggle apply calls: ${await page.evaluate(() => window.__serverApplyCalls)}`);
    await context.close();
  }

  // 正确地址：探活通过 → 写入 roco.apiBase → 页面按新地址重载
  {
    const { context, page } = await openProfile(browser, 8811);
    await page.route('https://good.example.com/api/health', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }),
    );
    await page.getByTestId('profile-settings-server').click();
    await page.getByTestId('server-address-editor-input').fill('https://good.example.com');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
      page.getByTestId('server-address-editor-save').click(),
    ]);
    console.log(
      `saved apiBase after reload: ${await page.evaluate(() => localStorage.getItem('roco.apiBase'))}`,
    );
    console.log(`editor closed by reload: ${(await page.getByTestId('server-address-editor').count()) === 0}`);
    await context.close();
  }

  // 正式构建：同一条设置列表里没有「服务器地址」行
  {
    const { context, page } = await openProfile(browser, 8812);
    const row = page.getByTestId('profile-settings-server');
    console.log(`prod-build settings-server rows: ${await row.count()}`);
    await page.getByTestId('profile-settings-list').screenshot({ path: `${OUT}/05-设置行-正式构建-390.png` });
    await context.close();
  }
} finally {
  await browser.close();
}
