import { expect, test, type Page } from '@playwright/test';
import { importFixtures } from './helpers/importFixture';
import { progressOf } from './progress';

const importSample = async (page: Page) => {
  await page.goto('/');
  // 2026-11-28 CLEAN2：文件导入 UI 已删除，改走 roco-share 播种（helper 会等「已保存到本机」）
  await importFixtures(page, ['src/domain/__fixtures__/backup-sample.json']);
  await page.getByRole('button', { name: '看板', exact: true }).click();
};

test('旧共享记忆不影响看板求蛋：点「全部」落到收集 · 种公阵列', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('roco.lastTab', 'groups');
    window.localStorage.setItem('roco.swapView', 'sharing');
  });
  await page.goto('/');

  // 旧的「共享视图」记忆不再决定启动落点（现在就按上次页签走）；个人求蛋已删除
  await expect(page.getByTestId('personal-eggs')).toHaveCount(0);

  await page.getByRole('button', { name: '看板', exact: true }).click();

  // 旧「全部」数量按钮已随推荐卡改版删除（2026-11-19）：直接走「收集 · 种公阵列」入口。
  // 断言页签选中态 + 该页独有空态，不写成「某页可见」，否则跳错目标也能过（不会被上次的共享视图带偏）。
  await page.getByRole('button', { name: '收集', exact: true }).click();
  await page.getByTestId('collection-kind-studs').click();
  await expect(page.getByTestId('collection-kind-studs')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('empty-state')).toBeVisible();
});

test('看板两类进度一步直达目标；换蛋页只剩计划收集 / 集市 / 蛋仓', async ({ page }) => {
  await importSample(page);

  // 种公进度卡 → 收集 · 种公（种公阵列）；「合格种公」页已取消
  await page.getByTestId('progress-card-action-stud').click();
  await expect(page.getByTestId('collection-kind-studs')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('stud-matrix')).toBeVisible();

  // 母本进度卡 → 收集 · 母本 · 未收集
  await page.getByRole('button', { name: '看板', exact: true }).click();
  await page.getByTestId('progress-card-action-mother').click();
  await expect(page.getByTestId('mother-chain-filter-uncollected')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('mother-search')).toBeVisible();

  // 收集 · 种公只剩筛选 + 覆盖度 + 种公阵列
  await page.getByTestId('collection-kind-studs').click();
  await expect(page.getByTestId('stud-matrix')).toBeVisible();
  await expect(page.getByTestId('coverage-filter-card')).toBeVisible();
  await expect(page.getByTestId('coverage-groups-toggle')).toBeVisible();
  await expect(page.getByTestId('stud-tool-eggs')).toHaveCount(0);
  // 2026-12-08 S35：换蛋页签直接进，不再经「我的 · 小组」；没有蛋仓数据时给中性落点
  await page.getByRole('button', { name: '换蛋', exact: true }).click();
  await expect(page.getByTestId('collection-groups')).toBeVisible();
  await expect(page.getByTestId('group-login-hint')).toHaveCount(0);
  await expect(page.getByTestId('personal-eggs')).toHaveCount(0);
});

test('改本页筛选不改收集进度（看板数字保持）', async ({ page }) => {
  await importSample(page);
  const before = await progressOf(page, 'progress-card-action-mother');

  await page.getByRole('button', { name: '收集', exact: true }).click();
  await page.getByTestId('collection-kind-inventory').click();
  // 2026-11-22：筛选改成常显整行，不再有每维一个 tile
  await page.getByTestId('filter-opt-body-body:大块头').click();

  await page.getByRole('button', { name: '看板', exact: true }).click();
  const after = await progressOf(page, 'progress-card-action-mother');
  expect(after.numerator).toBe(before.numerator);
  expect(after.denominator).toBe(before.denominator);
});
