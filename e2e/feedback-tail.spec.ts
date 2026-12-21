import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { importFixtures } from './helpers/importFixture';

/**
 * T-20261220-19 / T-20261220-22 · 用户反馈 #5（含 2026-12-21 08:15 返工）/ #6 的页面级回归。
 * - #5 返工口径（用户 08:15）：「这块没修好，现在一点进来就展开了，并不是我拉到底部，确实没有能拉的卡片时才铺开」。
 *   看板配窝建议列表（data-testid="breed-suggestion"）浏览中保留堆叠/焦点动效：
 *   初进 scrollY=0 不是平铺；中途停滚 1s 也不铺开；只有真正拉到页面最底部（scrollY+innerHeight >= scrollHeight-2）
 *   才铺平（相邻卡不交叠、最后一张高度=平铺高度、文字可见）；向上离开底部重新接上；不可滚/单卡直接平铺。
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
        active: el.getAttribute('data-sc-active'),
        next: el.getAttribute('data-sc-next'),
        headVisible: head ? head.getBoundingClientRect().height > 0 : false,
        text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      };
    });
  });

const scrollGeometry = (page: Page) =>
  page.evaluate(() => ({
    scrollY: window.scrollY,
    innerHeight: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
    maxScroll: document.documentElement.scrollHeight - window.innerHeight,
  }));

/** 滚动中/停滚后的堆叠态：恰好一张 active、至少一张 stack、至少一组非 none 的 scale。 */
const expectStacked = async (page: Page) => {
  await expect
    .poll(
      async () => {
        const cards = await cardGeometry(page);
        return {
          active: cards.filter((c) => c.active === 'true').length,
          stack: cards.filter((c) => c.role === 'stack').length,
          scaled: cards.filter((c) => c.transform && c.transform !== 'none').length,
        };
      },
      { timeout: 5000 },
    )
    .toMatchObject({ active: 1, stack: 1 });
  const cards = await cardGeometry(page);
  expect(cards.filter((c) => c.transform && c.transform !== 'none').length).toBeGreaterThanOrEqual(1);
  expect(cards.filter((c) => c.role === 'below').length).toBeLessThan(cards.length);
  return cards;
};

const expectFlatList = async (page: Page, requireInViewport = true) => {
  await expect
    .poll(
      async () => {
        const cards = await cardGeometry(page);
        if (cards.length === 0) return { ok: false, reason: 'no cards' };
        const scaled = cards.filter((c) => c.transform && c.transform !== 'none').length;
        const notBelow = cards.filter((c) => c.role !== 'below').length;
        const active = cards.filter((c) => c.active === 'true').length;
        const overlap = cards.slice(1).filter((c, i) => c.top < cards[i].bottom - 0.5).length;
        const notFlat = cards.filter((c) => Math.abs(c.height - c.offsetHeight) > 0.5).length;
        return {
          ok: scaled === 0 && overlap === 0 && notFlat === 0 && notBelow === 0 && active === 0,
          scaled,
          overlap,
          notFlat,
          notBelow,
          active,
        };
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

const openMultiCardLowTab = async (page: Page, viewport: { width: number; height: number }) => {
  await suppressOverlays(page);
  await page.setViewportSize(viewport);
  await page.goto('/');
  await importFixtures(page, [MANY]);
  await openTab(page, '看板');
  await page.getByTestId('breed-list').waitFor();
  await page.getByTestId('stud-tab-low').click();
  await expect(page.locator('[data-testid="breed-suggestion"]')).toHaveCount(4);
  // 切到低概率页后回到顶部（正常就是 scrollY=0）
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1000);
};

test.describe('#5 返工：浏览保留堆叠动效，拉到底（无卡可拉）才铺开', () => {
  test('390×844 多卡（低概率 4 张）：初进/中途停滚保持堆叠，拉到底才铺平不交叠，向上离开底部重新接上', async ({
    page,
  }) => {
    await openMultiCardLowTab(page, { width: 390, height: 844 });

    // 1) 初进 scrollY=0：不是全平铺（旧 T-19 停滚 160ms 会在这里全 below）
    const top = await scrollGeometry(page);
    expect(top.scrollY).toBe(0);
    expect(top.maxScroll).toBeGreaterThan(100);
    await expectStacked(page);

    // 2) 中途停滚 1s：仍保留堆叠 / 放大（不是「停滚即平铺」）
    await page.evaluate((y) => window.scrollTo(0, y), top.maxScroll - 200);
    await page.waitForTimeout(1000);
    const mid = await scrollGeometry(page);
    expect(mid.scrollY).toBeGreaterThan(0);
    expect(mid.scrollY + mid.innerHeight).toBeLessThan(mid.scrollHeight - 2);
    await expectStacked(page);

    // 3) 真正拉到底（后面没有更多可滚内容）→ 全部铺平、最后一张完整可见、无交叠
    await page.evaluate((y) => window.scrollTo(0, y), mid.maxScroll);
    await page.waitForTimeout(700);
    const bottom = await scrollGeometry(page);
    expect(bottom.scrollY + bottom.innerHeight).toBeGreaterThanOrEqual(bottom.scrollHeight - 2);
    let cards = await expectFlatList(page);
    expect(cards).toHaveLength(4);
    expect(cards[cards.length - 1].height).toBeCloseTo(124, 0);
    expect(cards[cards.length - 1].text.length).toBeGreaterThan(0);

    // 4) 向上离开底部 → 重新接上堆叠 / 放大动效
    await page.evaluate((y) => window.scrollTo(0, y), bottom.maxScroll - 200);
    await page.waitForTimeout(1000);
    const up = await scrollGeometry(page);
    expect(up.scrollY + up.innerHeight).toBeLessThan(up.scrollHeight - 2);
    await expectStacked(page);

    // 5) 再拉到底 → 再次铺平
    await page.evaluate((y) => window.scrollTo(0, y), up.maxScroll);
    await page.waitForTimeout(700);
    cards = await expectFlatList(page);
    expect(cards).toHaveLength(4);
  });

  test('394×790 多卡：初进与中途停滚 1s 保持堆叠，拉到底才铺平', async ({ page }) => {
    await openMultiCardLowTab(page, { width: 394, height: 790 });
    const top = await scrollGeometry(page);
    expect(top.scrollY).toBe(0);
    expect(top.maxScroll).toBeGreaterThan(100);
    await expectStacked(page);

    await page.evaluate((y) => window.scrollTo(0, y), top.maxScroll - 200);
    await page.waitForTimeout(1000);
    const mid = await scrollGeometry(page);
    expect(mid.scrollY + mid.innerHeight).toBeLessThan(mid.scrollHeight - 2);
    await expectStacked(page);

    await page.evaluate((y) => window.scrollTo(0, y), mid.maxScroll);
    await page.waitForTimeout(700);
    const cards = await expectFlatList(page);
    expect(cards).toHaveLength(4);
    expect(cards[cards.length - 1].bottom).toBeLessThanOrEqual(790 + 0.5);
  });

  test('375×812 多卡：初进/中途停滚保持堆叠，拉到底才铺开，最后卡无交叠', async ({ page }) => {
    await openMultiCardLowTab(page, { width: 375, height: 812 });
    const top = await scrollGeometry(page);
    expect(top.scrollY).toBe(0);
    expect(top.maxScroll).toBeGreaterThan(100);
    await expectStacked(page);

    await page.evaluate((y) => window.scrollTo(0, y), top.maxScroll - 200);
    await page.waitForTimeout(1000);
    await expectStacked(page);

    await page.evaluate((y) => window.scrollTo(0, y), top.maxScroll);
    await page.waitForTimeout(700);
    const cards = await expectFlatList(page);
    expect(cards).toHaveLength(4);
    for (const card of cards) expect(card.height).toBeCloseTo(124, 0);
  });

  test('页面本来就滚不动（高视口，多卡全部可见）时直接平铺，不需要滚动', async ({ page }) => {
    await suppressOverlays(page);
    await page.setViewportSize({ width: 390, height: 1700 });
    await page.goto('/');
    await importFixtures(page, [MANY]);
    await openTab(page, '看板');
    await page.getByTestId('breed-list').waitFor();
    await page.getByTestId('stud-tab-low').click();
    await expect(page.locator('[data-testid="breed-suggestion"]')).toHaveCount(4);
    await page.waitForTimeout(300);
    const geo = await scrollGeometry(page);
    expect(geo.maxScroll).toBeLessThanOrEqual(0);
    const cards = await expectFlatList(page);
    expect(cards.length).toBe(4);
    for (const card of cards) expect(card.height).toBeCloseTo(124, 0);
  });

  test('只有 1 张配窝建议（390×844 / 375×812）：没有可堆叠对象，落地即平铺原高', async ({ page }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 375, height: 812 },
    ]) {
      await suppressOverlays(page);
      await page.setViewportSize(viewport);
      await page.goto('/');
      await importFixtures(page, [SINGLE]);
      await openTab(page, '看板');
      await page.getByTestId('breed-list').waitFor();
      await page.waitForTimeout(700);
      // 落地就是平铺原高（不被 focus 放大/缩小）
      let cards = await expectFlatList(page, false);
      expect(cards).toHaveLength(1);
      expect(cards[0].height).toBeCloseTo(cards[0].offsetHeight, 1);
      // 滚到底也保持平铺
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(700);
      cards = await expectFlatList(page);
      expect(cards).toHaveLength(1);
    }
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
