import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport:{width:1280,height:900} })).newPage();
const errors=[]; page.on('pageerror', e=>errors.push(String(e)));
await page.goto('file:///D:/desk/%E6%B4%9B%E5%85%8B%E5%B7%A5%E5%85%B7%E7%AE%B1/tools/canvas/canvas.html');
await page.waitForTimeout(600);
console.log('页面错误 =', errors.slice(0,3));
console.log('初始块数 =', await page.evaluate(()=>document.querySelectorAll('.phone .blk').length));
// 加一个按钮
await page.evaluate(()=>{ const bs=[...document.querySelectorAll('#pal button')]; bs.find(b=>b.textContent.includes('按钮')).click(); });
await page.waitForTimeout(200);
console.log('加按钮后块数 =', await page.evaluate(()=>document.querySelectorAll('.phone .blk').length));
// 选中最后一个并改成半行
await page.evaluate(()=>{ const els=[...document.querySelectorAll('.phone .blk')]; els[els.length-1].click(); });
await page.waitForTimeout(200);
await page.evaluate(()=>{ const b=[...document.querySelectorAll('#props [data-seg="half"] button')].find(x=>x.textContent.includes('半行')); if(b) b.click(); });
await page.waitForTimeout(200);
console.log('半行生效 =', await page.evaluate(()=>document.querySelectorAll('.phone .blk.half').length));
// 导出 HTML
await page.click('#export');
await page.waitForTimeout(300);
const html = await page.inputValue('#out');
console.log('导出 HTML 长度 =', html.length, '| 含 390 宽 =', html.includes('width:390px'));
await page.screenshot({ path:'docs/preview/canvas/画布-首屏.png' });
await browser.close();
console.log(html.length > 1000 ? '结论：可用' : '结论：有问题');