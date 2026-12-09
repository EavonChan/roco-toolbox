import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 425, height: 871 } });
const skip = async () => { for (let i = 0; i < 6; i++) { const b = page.getByTestId('tour-skip'); if (!(await b.count())) break; await b.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200); } };
await page.goto('http://127.0.0.1:5173/?mock=group', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await skip();
await page.getByTestId('egg-hub-tab-market').click({ force: true });
await page.waitForTimeout(900);
// 1) 筛选面板
await page.getByTestId('market-filters-toggle').click({ force: true });
await page.waitForTimeout(300);
await page.getByTestId('filter-tile-nature').click({ force: true });
await page.waitForTimeout(400);
await page.screenshot({ path: '/tmp/pr-filters.png' });
// 2) 蛋详情（货架卡）
await page.getByTestId('filter-tile-nature').click({ force: true });
await page.waitForTimeout(200);
await page.getByTestId('market-filters-toggle').click({ force: true }).catch(()=>{});
await page.waitForTimeout(300);
const card = page.locator('[data-testid="market-listing-price"]').first();
if (await card.count()) { await card.click({ force: true }); await page.waitForTimeout(600); await page.screenshot({ path: '/tmp/pr-sheet.png' }); await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
// 3) 订单卡
await page.getByTestId('market-tab-orders').click({ force: true }).catch(()=>{});
await page.waitForTimeout(700);
await page.screenshot({ path: '/tmp/pr-orders.png' });
// 4) 蛋仓
await page.getByTestId('egg-hub-tab-stock').click({ force: true }).catch(()=>{});
await page.waitForTimeout(900);
await page.screenshot({ path: '/tmp/pr-stock.png' });
console.log('DONE');
await browser.close();
