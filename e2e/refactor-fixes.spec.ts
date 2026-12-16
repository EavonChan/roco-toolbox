import { expect, test } from '@playwright/test';
import { importFixtures } from './helpers/importFixture';

test('文件导入入口已删除，也不再显示旧的外部文件导入指引', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('import-input')).toHaveCount(0);
  await expect(page.getByTestId('import-button')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /下载安卓采集器/ })).toHaveCount(0);
});

test('主导航键盘顺序、弹层焦点循环与 Esc 返焦', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('app-refresh').focus();
  for (const control of [page.getByTestId('guide-open'), ...['看板', '家园', '收集', '换蛋', '我的'].map((name) => page.getByRole('button', { name, exact: true }))]) {
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
  }
  // 2026-11-22：「调整」入口已从看板移到 收集 · 种公（筛选改动后出现「编辑目标」）
  // 种公页的筛选栏要有数据才渲染，先导样本
  await importFixtures(page, ['src/domain/__fixtures__/backup-sample.json']);
  await expect(page.getByText('还没有数据')).toHaveCount(0);
  await page.getByRole('button', { name: '收集', exact: true }).click();
  await page.getByTestId('collection-kind-studs').click();
  await page.getByTestId('coverage-groups-toggle').click();
  await page.getByTestId('coverage-group-2').click();
  const trigger = page.getByTestId('coverage-open-target-editor');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '调整目标' });
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: '完成', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: '关闭', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('缩短视口后目标弹层正文可滚动，完成按钮留在视口内', async ({ page }) => {
  await page.goto('/');
  // 2026-11-22：同上，弹层入口改到 收集 · 种公（先导样本，筛选栏才会渲染）
  await importFixtures(page, ['src/domain/__fixtures__/backup-sample.json']);
  await expect(page.getByText('还没有数据')).toHaveCount(0);
  await page.getByRole('button', { name: '收集', exact: true }).click();
  await page.getByTestId('collection-kind-studs').click();
  await page.getByTestId('coverage-groups-toggle').click();
  await page.getByTestId('coverage-group-2').click();
  await page.getByTestId('coverage-open-target-editor').click();
  await page.setViewportSize({ width: 390, height: 360 });
  const dialog = page.getByRole('dialog', { name: '调整目标' });
  const bounds = await dialog.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(360);
  expect(await dialog.evaluate((element) => {
    const body = element.children[1];
    return body.scrollHeight > body.clientHeight;
  })).toBe(true);
  const done = dialog.getByRole('button', { name: '完成', exact: true });
  await expect(done).toBeInViewport();
  await done.click();
  await expect(dialog).toHaveCount(0);
});

for (const width of [320, 375, 390, 1280]) {
  test(`${width}px 覆盖度筛选控件符合紧凑尺寸，所有主页面无横向溢出`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto('/');
    await importFixtures(page, ['src/domain/__fixtures__/backup-sample.json']);
    for (const name of ['看板', '家园', '收集', '换蛋', '我的']) {
      await page.getByRole('button', { name, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
    await page.getByRole('button', { name: '收集', exact: true }).click();
    await page.getByTestId('collection-kind-studs').click();
    // 2026-11-19：筛选提成页首一级卡片，常显
    await page.getByTestId('coverage-groups-toggle').click();
    await page.getByTestId('nature-mode-custom').click();
    const controls = page.locator('[data-testid="nature-mode"] button, [data-testid="coverage-filter"] button');
    // 2026-10-25 用户拍板：芯片 / 分段 / 文字动作统一 28px，不再一律 44px
    const tooSmall = await controls.evaluateAll((buttons) => buttons.filter((b) => b.getBoundingClientRect().height < 28).map((b) => b.getAttribute('data-testid')));
    expect(tooSmall).toEqual([]);
    expect(errors).toEqual([]);
  });
}
