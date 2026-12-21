import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * 收集页精灵背包 · 手机横屏窄卡（容器内容宽 < 88px）几何回归（2026-12-19，COLLFIX1；
 * 2026-12-21 T-17 修：朋友的窄卡块在重放时被去掉了配套的 footer 26px / 字号回收，
 * 留下 16px footer 装 20px 两行字、12px 名字行盒压到 details 槽位的重叠与裁切，
 * 这里按「现行 ≥10px 字号不缩」重算槽位并锁死数值）。
 *
 * 背景：用户标注「身高，账号名被裁字头了，而且二者的间距不够」。
 * 窄卡吃不到横屏 @container (min-width: 88px) 内的几何，只落到基础定位，导致：
 *   - h3 top 44px（姓名与身高行挤在一起）
 *   - 详情行 top 56px 但高度沿用 Tailwind h-2（7.5px），包不住 8px/10px 的「高… · 重…」
 *   - footer 26px 里两行各 12px 垂直居中，账号名与上方身高行重叠
 * 修法（brief 已用真实浏览器逐像素验证）：在 src/index.css 末尾、横屏 1199px 规则之后，
 * 给 @media (orientation: landscape) and (min-aspect-ratio: 16/10) + @container (max-width: 87.999px)
 * 单独补一套窄卡几何。这里直接读源码断言关键声明存在、顺序正确，不依赖 jsdom 的布局能力。
 */

const cssPath = resolve(process.cwd(), 'src', 'index.css');
const rawCss = readFileSync(cssPath, 'utf8');
/** 去注释后做结构匹配，避免注释里的示例/旧说明干扰。 */
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

interface Block {
  /** 块头（`{` 所在段之前）在 css 中的起点 */
  start: number;
  /** `{` 的位置 */
  openIndex: number;
  /** 花括号内部文本 */
  body: string;
  /** 闭合 `}` 的位置 */
  end: number;
}

/** 从 `{` 位置开始做花括号配对，返回整块。 */
function readBalancedBlock(source: string, openIndex: number): Block {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return { start: openIndex, openIndex, body: source.slice(openIndex + 1, i), end: i };
      }
    }
  }
  throw new Error(`index.css 花括号不配对（openIndex=${openIndex}）`);
}

/** 找出所有以 header 开头的 at-rule 块（header 之后第一个 `{` 起始的整块）。 */
function findBlocks(header: string): Block[] {
  const blocks: Block[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(header, from);
    if (at < 0) break;
    const openIndex = css.indexOf('{', at + header.length);
    if (openIndex < 0) break;
    const block = readBalancedBlock(css, openIndex);
    blocks.push({ ...block, start: at });
    from = openIndex + 1;
  }
  return blocks;
}

/** 2026-12-21 T-17：横屏几何不再只挂 16:10——4:3 宽横屏（1180×820）同样要命中，否则卡内 10px 字会挤在 104 基础几何里。 */
const LANDSCAPE_WIDE_MEDIA = '@media (orientation: landscape)';
const SIXTEEN_TEN_MEDIA = '@media (orientation: landscape) and (min-aspect-ratio: 16/10)';

/** 旧规则：横屏手机（max-width:1199px）把 footer 内两行设成 8px/12px。 */
const oldPhoneRule = findBlocks(LANDSCAPE_PHONE_MEDIA).find(
  (block) => block.body.includes('pet-card-footer') && block.body.includes('line-height: 12px'),
);
/** 新增窄卡规则：横屏 @media 内嵌 @container (max-width: 87.999px)（16:10 的 1.25 倍放大后才落到这个容器宽）。 */
const narrowContainer = findBlocks(LANDSCAPE_WIDE_MEDIA)
  .flatMap((mediaBlock) => {
    const containerAt = mediaBlock.body.indexOf('@container (max-width: 87.999px)');
    if (containerAt < 0) return [];
    const openIndex = mediaBlock.openIndex + 1 + mediaBlock.body.indexOf('{', containerAt);
    const container = readBalancedBlock(css, openIndex);
    return [{ mediaStart: mediaBlock.start, mediaOpen: mediaBlock.openIndex, ...container }];
  })[0];

const compact = (text: string) => text.replace(/\s+/g, ' ').trim();

describe('收集页精灵背包窄卡几何（src/index.css）', () => {
  test('前置事实：旧规则仍在（1199px 横屏把 footer > span 设为 12px 行高），窄卡必须排在它之后', () => {
    expect(oldPhoneRule).toBeDefined();
    expect(compact(oldPhoneRule!.body)).toContain(
      'main[data-testid="collection-inventory"] .pet-card-inventory [data-testid="pet-card-footer"] > span { font-size: 8px; line-height: 12px; }',
    );
  });

  test('窄卡规则位于横屏 ≥16:10 媒体查询内的 @container (max-width: 87.999px) 块', () => {
    expect(narrowContainer).toBeDefined();
    expect(narrowContainer!.body).toContain('pet-card-inventory');
  });

  test('窄卡块出现在横屏 max-width: 1199px 的 footer 规则之后（同特异性时后写生效）', () => {
    expect(oldPhoneRule).toBeDefined();
    expect(narrowContainer).toBeDefined();
    expect(narrowContainer!.mediaStart).toBeGreaterThan(oldPhoneRule!.start);
    expect(narrowContainer!.mediaStart).toBeGreaterThan(oldPhoneRule!.end);
  });

  test('@container (max-width: 87.999px) 与既有 @container (min-width: 88px) 互补，窄卡块在既有宽卡块之后', () => {
    const wideContainerAt = css.indexOf('@container (min-width: 88px)');
    expect(wideContainerAt).toBeGreaterThan(-1);
    expect(narrowContainer).toBeDefined();
    expect(narrowContainer!.mediaStart).toBeGreaterThan(wideContainerAt);
  });

  test('块内包含名字槽 top 39px / height 12px / line-height 12px、详情行 top 51px / height 12px、footer align-items flex-end / height 20px、footer > span line-height 10px', () => {
    expect(narrowContainer).toBeDefined();
    const body = compact(narrowContainer!.body);

    // 名字：top: 39px + 行盒 12px（10px 字不缩；顶上不与头部的 38.9px 相撞）
    expect(body).toMatch(
      /\.pet-card-inventory h3\s*\{\s*top:\s*39px;\s*height:\s*12px;\s*line-height:\s*12px;?\s*\}/,
    );
    // 详情行：top: 51px + height: 12px（10px 字 / 12px 行高整行放得下，不再用固定 11px 裁字）
    expect(body).toMatch(
      /\.pet-card-inventory \[data-testid="pet-card-details-row"\]\s*\{\s*top:\s*51px;\s*height:\s*12px;?\s*\}/,
    );
    // footer：底部对齐 + 20px 高（账号名 + 盒位两行各 10px 行高，正好 20px，不再被 16px 裁掉字头）
    expect(body).toMatch(
      /\.pet-card-inventory \[data-testid="pet-card-footer"\]\s*\{\s*align-items:\s*flex-end;\s*height:\s*20px;\s*left:\s*-1px;\s*right:\s*-1px;?\s*\}/,
    );
    // 账号名 + 盒位两行各 10px 行高，与 1199px 规则的 main[data-testid="collection-inventory"] 选择器同特异性且后写
    expect(body).toMatch(
      /main\[data-testid="collection-inventory"\] \.pet-card-inventory \[data-testid="pet-card-footer"\] > span\s*\{\s*line-height:\s*10px;?\s*\}/,
    );
  });

  test('窄卡块内不写死新的字号 / 卡高 / footer 高度（数值口径只在既有规则里维护）', () => {
    expect(narrowContainer).toBeDefined();
    const body = compact(narrowContainer!.body);
    expect(body).not.toMatch(/font-size\s*:/);
    expect(body).not.toMatch(/(^|[^-])height\s*:\s*26px/);
    expect(body).not.toMatch(/(^|[^-])height\s*:\s*86px/);
  });

  test('几何数值自洽：名字槽不与详情行重叠、详情行不压 footer、两行 10px 底注放得进 20px footer', () => {
    expect(narrowContainer).toBeDefined();
    const body = compact(narrowContainer!.body);
    const h3 = body.match(/\.pet-card-inventory h3\s*\{\s*top:\s*([\d.]+)px;\s*height:\s*([\d.]+)px;\s*line-height:\s*([\d.]+)px;?\s*\}/);
    const details = body.match(/\[data-testid="pet-card-details-row"\]\s*\{\s*top:\s*([\d.]+)px;\s*height:\s*([\d.]+)px;?\s*\}/);
    const footer = body.match(/\[data-testid="pet-card-footer"\]\s*\{\s*align-items:\s*flex-end;\s*height:\s*([\d.]+)px;\s*left:\s*-1px;\s*right:\s*-1px;?\s*\}/);
    expect(h3).not.toBeNull();
    expect(details).not.toBeNull();
    expect(footer).not.toBeNull();
    const [h3Top, h3Height, h3Line] = [Number(h3![1]), Number(h3![2]), Number(h3![3])];
    const [detailsTop, detailsHeight] = [Number(details![1]), Number(details![2])];
    const footerHeight = Number(footer![1]);
    // 名字行盒 12px 能装下 10px 字；名字槽底 <= 详情行顶（不重叠）
    expect(h3Height).toBeGreaterThanOrEqual(h3Line);
    expect(h3Top + h3Height).toBeLessThanOrEqual(detailsTop);
    // 详情行 12px 槽位能装下 10px / 12px 行高；底边不压 footer（86 卡高 - footer 高）
    expect(detailsHeight).toBeGreaterThanOrEqual(12);
    expect(detailsTop + detailsHeight).toBeLessThanOrEqual(86 - footerHeight);
    // 账号名 + 盒位两行各 10px（line-height:10px）要放得进 footer
    expect(2 * 10).toBeLessThanOrEqual(footerHeight);
  });

  test('4:3 宽横屏（1180×820，不命中 16:10）也走横屏几何：卡高 86 / 名字槽在纯 landscape 的块里，16:10 只剩 1.25 倍放大', () => {
    const wideGeometry = findBlocks(LANDSCAPE_WIDE_MEDIA).find((block) =>
      /\.pet-card-inventory\s*\{\s*height:\s*86px;?\s*\}/.test(block.body),
    );
    expect(wideGeometry).toBeDefined();
    expect(wideGeometry!.body).toMatch(/\.pet-card-inventory h3\s*\{[^}]*top:\s*44px/);
    expect(wideGeometry!.body).toMatch(/\[data-testid="pet-card-details-row"\]\s*\{[^}]*top:\s*57px/);
    // 16:10 专属块里不再有精灵背包卡的几何覆盖（只剩 scale(1.25) 放大）
    const stillGatedGeometry = findBlocks(SIXTEEN_TEN_MEDIA).filter((block) =>
      /\.pet-card-inventory h3\s*\{/.test(block.body),
    );
    expect(stillGatedGeometry).toEqual([]);
  });

  test('4:3 宽横屏单独补 96px 卡高 / 名字 top 49 / 详情 top 62（给更高的 header 让位，不缩字号）', () => {
    const fourThree = findBlocks('@media (orientation: landscape) and (max-aspect-ratio: 1599/1000)')[0];
    expect(fourThree).toBeDefined();
    const body = compact(fourThree!.body);
    expect(body).toMatch(/main\[data-testid="collection-inventory"\] \.pet-card-inventory\s*\{\s*height:\s*96px;?\s*\}/);
    expect(body).toMatch(/main\[data-testid="collection-inventory"\] \.pet-card-inventory h3\s*\{\s*top:\s*49px;\s*height:\s*13px;\s*line-height:\s*13px;?\s*\}/);
    expect(body).toMatch(/\[data-testid="pet-card-details-row"\]\s*\{\s*top:\s*62px;\s*height:\s*13px;?\s*\}/);
    // 名字槽 49..62、详情槽 62..75、footer 从 96-2-16=78 起 —— 不重叠
    expect(49 + 13).toBeLessThanOrEqual(62);
    expect(62 + 13).toBeLessThanOrEqual(96 - 2 - 16);
    // 无字号声明，不靠缩字修
    expect(body).not.toMatch(/font-size\s*:/);
  });
});
