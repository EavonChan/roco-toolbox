import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:5310';
const OUT = join(process.cwd(), 'docs', 'preview', 'tutorial-2026-12-20');
const segments = ['start','dashboard','home','collection','groups','profile','nearby'];
const browser = await chromium.launch();
const results = {};
async function run(label, seen, changelogSeen) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.addInitScript((arg) => {
    localStorage.clear();
    if (arg.changelogSeen) localStorage.setItem('roco.changelogSeen', arg.changelogSeen);
    for (const s of arg.seen) localStorage.setItem('roco.tourSeen.' + s, '8');
  }, { seen, changelogSeen });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  results[label] = {
    tourRoot: await page.getByTestId('tour-root').count(),
    changelogModal: await page.getByTestId('changelog-modal').count(),
  };
  await ctx.close();
}
await run('allSeen_changelogUnseen', segments, '');
await run('groupsUnseen_changelogUnseen', segments.filter((s) => s !== 'groups'), '');
await run('startSeenOnly_changelogUnseen', ['start'], '');
writeFileSync(join(OUT, 'probe-run5.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
await browser.close();
