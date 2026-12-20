import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { importFixtures } from './helpers/importFixture';

/**
 * T-20261220-19 · 用户反馈 #5 / #6 的页面级回归。
 * - #5：看板配窝建议（data-testid="breed-suggestion"）动效结束稳定态必须平铺：
 *   相邻卡 rect 不交叠、最后一张恢复平铺高度（= offsetHeight）、文字可见；
 *   动效本身还在（滚动中仍会写 scale/role，由 stackCards.test.ts 断言）。
 * - #6：已登录、有本地家园快照时，反复从别的页签点进家园只发一次 /api/home-pairs；
 *   再次进入首帧就是远程合并后的内容（不再先本机再被远程覆盖 = 不再"刷新加载"）；
 *   手动「刷新家园」入口仍在。
 */

const MANY = 'docs/preview/feedback-5-6-2026-12-21/fixture-many-pairings.json';
const SINGLE = 'src/domain/__fixtures__/backup-breed-pair.json';
const HOME = 'docs/preview/feedback-5-6-2026-12-21/fixture-home.json';
const HOME_GAME_ID = '1000001';

const TOUR_VERSION = (() => {
  const source = readFileSync(join(process.cwd(), 'src', 'ui', 'tour.ts'), 'utf8');
  const matched = source.match(/TOUR_VERSION\s*=\s*'([^']+)'/);
  if (!matched) throw new Error('cannot parse TOUR_VERSION');
  return matched[1];
})();
const CHANGELOG_SEEN = (() => {
  const entries = JSON.parse(readFileSync(join(process.cwd(), 'src/data/changelog.json'), 'utf8')) as {
    entries: Array<{ id: string }>;
  };
  return entries.entries[0]?.id ?? '';
})();

const openTab = async (page: Page, name: string) => {
  const tab = page.getByRole('button', { name, exact: true });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-current', 'page', { timeout: 1000 });
  }).toPass({ timeout: 15000 });
};

const suppressOverlays = (page: Page) =>
  page.addInitScript(
    ({ changelogSeen, tourVersion }) => {
      localStorage.setItem('roco.changelogSeen', changelogSeen);
      for (const k of ['start', 'dashboard', 'collection', 'groups', 'home', 'profile']) {
        localStorage.setItem(`roco.tourSeen.${k}`, tourVersion);
      }
    },
    { changelogSeen: CHANGELOG_SEEN, tourVersion: TOUR_VERSION },
  );

const cardGeometry = (page: Page) =>
  page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('[data-testid="breed-suggestion"]'));
    return items.map((el) => {
      const rect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const head = el.querySelector('[data-testid="pairing-head"]');
      return {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        height: rect.height,
        offsetHeight: parseFloat(cs.height),
        transform: cs.transform,
        role: el.getAttribute('data-sc-role'),
        headVisible: head ? head.getBoundingClientRect().height > 0 : false,
        text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      };
    });
  });

const expectFlatList = async (page: Page, requireInViewport = true) => {
  await expect
    .poll(
      async () => {
        const cards = await cardGeometry(page);
        if (cards.length === 0) return { ok: false, reason: 'no cards' };
        const scaled = cards.filter((c) => c.transform && c.transform !== 'none').length;
        const overlap = cards.slice(1).filter((c, i) => c.top < cards[i].bottom - 0.5).length;
        const notFlat = cards.filter((c) => Math.abs(c.height - c.offsetHeight) > 0.5).length;
        return { ok: scaled === 0 && overlap === 0 && notFlat === 0, scaled, overlap, notFlat };
      },
      { timeout: 5000 },
    )
    .toMatchObject({ ok: true });
  const cards = await cardGeometry(page);
  // 最后一张：平铺高度、没被 transform 缩小、抬头文字可见，并且完整落在视口内
  const last = cards[cards.length - 1];
  expect(last.height).toBeCloseTo(last.offsetHeight, 1);
  expect(last.transform === '' || last.transform === 'none').toBe(true);
  expect(last.headVisible).toBe(true);
  if (requireInViewport) {
    expect(last.bottom).toBeLessThanOrEqual(page.viewportSize()!.height + 0.5);
  }
  for (let i = 1; i < cards.length; i += 1) {
    expect(cards[i].top).toBeGreaterThanOrEqual(cards[i - 1].bottom - 0.5);
  }
  return cards;
};

test.describe('#5 看板配窝建议最后一张卡', () => {
  test('多张卡（低概率页 4 张）+ 滚到列表底部：稳定态平铺不交叠，375×812 也不回归', async ({ page }) => {
    await suppressOverlays(page);
    await page.goto('/');
    await importFixtures(page, [MANY]);
    await openTab(page, '看板');
    await page.getByTestId('breed-list').waitFor();
    await page.getByTestId('stud-tab-low').click();
    // 等列表重挂 + 稳定态
    await page.waitForTimeout(900);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(900);
    let cards = await expectFlatList(page);
    expect(cards.length).toBe(4);
    // 最后一张就是最后一张配窝建议，高度 = 平铺原高
    const last = cards[cards.length - 1];
    expect(last.text.length).toBeGreaterThan(0);

    // 375×812
    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(900);
    cards = await expectFlatList(page);
    expect(cards.length).toBe(4);
  });

  test('数据少（只有 1 张配窝建议）：落地稳定态也是平铺原高（不再停在 0.72 缩放）', async ({ page }) => {
    await suppressOverlays(page);
    await page.goto('/');
    await importFixtures(page, [SINGLE]);
    await openTab(page, '看板');
    await page.getByTestId('breed-list').waitFor();
    await page.waitForTimeout(900);
    // 落地时（还没滚到底）也已经是平铺原高，不再停在 0.72 缩放
    let cards = await expectFlatList(page, false);
    expect(cards.length).toBe(1);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(900);
    cards = await expectFlatList(page);
    expect(cards.length).toBe(1);
  });
});

test.describe('#6 家园重复刷新加载', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('反复从别的页签点进家园：只请求一次 /api/home-pairs，首帧即远程合并结果，手动刷新入口仍在', async ({
    page,
  }) => {
    await page.addInitScript(
      ({ changelogSeen, tourVersion }) => {
        localStorage.setItem('roco.changelogSeen', changelogSeen);
        for (const k of ['start', 'dashboard', 'collection', 'groups', 'home', 'profile']) {
          localStorage.setItem(`roco.tourSeen.${k}`, tourVersion);
        }
        localStorage.setItem('roco.deviceToken', 'e2e-token');
        localStorage.setItem('roco.accountId', 'acc-1');
      },
      { changelogSeen: CHANGELOG_SEEN, tourVersion: TOUR_VERSION },
    );

    const remote = {
      homes: [
        {
          uid: HOME_GAME_ID,
          accountName: '测试甲',
          capturedAt: '2026-12-20T12:00:00.000Z',
          source: 'rc-ingest',
          pairs: [
            {
              mother: { petId: 'rc-m1', nestId: 'n1', speciesGameId: 3003, natureId: 2, voiceDb: 100, weightKg: 1.4, heightCm: 120, nestConfigId: 1 },
              fathers: [{ petId: 'rc-f1', nestId: 'n1', speciesGameId: 3003, natureId: 2, voiceDb: 100, weightKg: 1.4, heightCm: 120, nestConfigId: 1 }],
            },
          ],
          sceneEggs: [],
        },
      ],
    };
    let homePairRequests = 0;
    await page.route('**/api/home-pairs*', async (route) => {
      homePairRequests += 1;
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(remote) });
    });
    await page.route('**/api/event*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    );
    await page.route('**/api/me*', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
    );

    await page.goto('/');
    await importFixtures(page, [HOME]);
    await openTab(page, '家园');
    const section = page.getByTestId(`home-account-${HOME_GAME_ID}`);
    await expect(section).toBeVisible();
    // 第一次进入允许拉一次远程（比本机新 → 合并后显示 rc 上报）
    await expect(page.getByTestId('home-captured-at')).toContainText('rc 上报');
    expect(homePairRequests).toBe(1);

    // 再反复切走、点回来 3 次：不再请求、首帧直接是上次合并后的内容（没有「本机 → 远程」二次刷新）
    for (let i = 0; i < 3; i += 1) {
      await openTab(page, '看板');
      await page.waitForTimeout(120);
      await openTab(page, '家园');
      await expect(section).toBeVisible();
      await expect(page.getByTestId('home-captured-at')).toContainText('rc 上报');
      expect(homePairRequests).toBe(1);
      await page.waitForTimeout(500);
      await expect(page.getByTestId('home-captured-at')).toContainText('rc 上报');
    }
    expect(homePairRequests).toBe(1);

    // 显式刷新入口没被删
    await expect(page.getByTestId('home-refresh-start')).toBeVisible();
  });
});
