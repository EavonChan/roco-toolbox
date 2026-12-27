import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 2026-12-22 材质口径修订：三档材质 + 18 类材质应用范围；内容层与弹窗不参与材质，弹窗自带背景虚化。
 * 仓库惯例：jsdom 不算真实样式，样式契约按源码核对（见 themeStore.test.ts）。
 */
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rawThemesCss = readFileSync(resolve(process.cwd(), 'src/ui/theme/themes.css'), 'utf8');
const themesCss = stripComments(rawThemesCss);
const indexCss = stripComments(readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8'));
const mainTsx = readFileSync(resolve(process.cwd(), 'src/main.tsx'), 'utf8');

const LAYER_MARKER = '材质消费层';
const layerAt = rawThemesCss.indexOf(LAYER_MARKER);
const layerCss = layerAt >= 0 ? stripComments(rawThemesCss.slice(layerAt)) : '';

const NON_NONE = ['blur', 'glass'] as const;

/** 取选择器精确等于 selector 的第一个规则体（允许选择器在逗号列表里）。 */
function blockOf(css: string, selector: string): string {
  let from = 0;
  for (;;) {
    const idx = css.indexOf(selector, from);
    if (idx < 0) return '';
    const before = css.slice(0, idx).trimEnd();
    const after = css.slice(idx + selector.length).trimStart();
    const boundaryBefore = before === '' || [',', '}', '{'].includes(before[before.length - 1]);
    const boundaryAfter = after.startsWith('{') || after.startsWith(',');
    if (boundaryBefore && boundaryAfter) {
      const open = css.indexOf('{', idx + selector.length);
      let depth = 0;
      for (let i = open; i < css.length; i += 1) {
        if (css[i] === '{') depth += 1;
        else if (css[i] === '}') {
          depth -= 1;
          if (depth === 0) return css.slice(open + 1, i);
        }
      }
      return '';
    }
    from = idx + selector.length;
  }
}

describe('三档材质 token（themes.css）', () => {
  test('旧五档口径已清理：不存在 acrylic / matte / 高斯模糊 / 亚克力 / 哑光 / 噪点 token', () => {
    expect(themesCss).not.toMatch(/data-material=['"]?(acrylic|matte)/);
    expect(themesCss).not.toContain('--surface-noise');
    for (const oldWord of ['高斯模糊', '亚克力', '哑光纸感', '哑光']) {
      expect(rawThemesCss).not.toContain(oldWord);
    }
    expect(indexCss).not.toMatch(/data-material=['"]?(acrylic|matte)/);
  });

  test('毛玻璃 = linear-gradient(#fff2, transparent) + 1px rgba(255,255,255,.1) + blur(16px)，材质阴影已去掉', () => {
    const blur = blockOf(themesCss, "html[data-material='blur']");
    expect(blur).toContain('--surface-bg: linear-gradient(#fff2, transparent)');
    expect(blur).toContain('--surface-filter: blur(16px)');
    expect(blur).toContain('--surface-border: rgba(27, 39, 51, 0.12)');
    expect(blur).toContain('--surface-control-border: rgba(27, 39, 51, 0.14)');
    expect(blur).toContain('--surface-shadow: none');
    expect(blur).toContain('--surface-card-shadow: none');
    expect(blur).not.toContain('25px 25px');
  });

  test('液态玻璃 = 25% 白 tint + 内外高光 + 折射层 blur(3px)；去掉外阴影，表面自身不设 backdrop-filter', () => {
    const glass = blockOf(themesCss, "html[data-material='glass']");
    expect(glass).toContain('--surface-bg: rgba(255, 255, 255, 0.25)');
    expect(glass).toContain('--surface-filter: none');
    expect(glass).toContain('--surface-refract: blur(3px)');
    expect(glass).toMatch(/--surface-highlight:[^;]*inset 2px 2px 1px 0 rgba\(255, 255, 255, 0\.5\)/);
    expect(glass).toMatch(/--surface-highlight:[^;]*inset -1px -1px 1px 1px rgba\(255, 255, 255, 0\.5\)/);
    expect(glass).toMatch(/--surface-shadow:\s*inset 2px 2px 1px 0 rgba\(255, 255, 255, 0\.5\)/);
    expect(glass).toMatch(/--surface-card-shadow:\s*inset 2px 2px 1px 0 rgba\(255, 255, 255, 0\.5\)/);
    expect(glass).not.toMatch(/--surface-(?:card-)?shadow:[^;]*rgba\(0, 0, 0/);
  });

  test('无档纯色实底、无模糊；深色 none 为 #1c232b；不支持 backdrop-filter 时降级', () => {
    const none = blockOf(themesCss, "html[data-material='none']");
    expect(none).toContain('--surface-bg: #ffffff');
    expect(none).toContain('--surface-filter: none');
    expect(themesCss).toMatch(/data-theme='(editorial|doorline)'\][^{]*data-material='none'[^{]*\{[^}]*--surface-bg: #1c232b/);
    expect(themesCss).toContain('@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))');
    expect(themesCss).not.toMatch(/data-material='glass'\][^{]*\{[^}]*--surface-filter: blur/);
  });
});

describe('材质消费层（themes.css 末尾）', () => {
  test('消费层在 token 之后；通过 var(--surface-*) 消费，不写死材质颜色', () => {
    expect(layerAt).toBeGreaterThan(0);
    expect(layerAt).toBeGreaterThan(rawThemesCss.indexOf("html[data-material='glass']"));
    for (const material of NON_NONE) {
      expect(layerCss).toContain(`html[data-material='${material}']`);
    }
    expect(layerCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(layerCss).not.toMatch(/\brgba?\(/);
    expect(layerCss).toContain('var(--surface-bg)');
    expect(layerCss).toContain('var(--surface-filter)');
    expect(layerCss).toContain('var(--surface-border)');
    expect(layerCss).toContain('var(--surface-shadow)');
    expect(layerCss).toContain('var(--surface-refract)');
  });

  test('非 none 只作用外壳与中性控件；内容层（row / pet / egg / hero / nest / profile / settings / about）不写材质消费规则', () => {
    const nonNoneRules = layerCss.slice(0, layerCss.indexOf("html[data-material='none']"));
    for (const selector of [
      'button', 'input', 'select', 'textarea', '[data-kit="chip"]', '[data-mat="appbar"]',
      'nav[data-tour="tab-nav"]', '[role="tablist"]',
    ]) {
      expect(nonNoneRules).toContain(selector);
    }
    for (const forbidden of [
      '[data-kit="row"]', '.pet-card-portrait', '.pet-card-inventory', '.pet-card-egg', '.egg-card',
      '.hero-card', '.nest-card', '.profile-card', '.about-card', '[data-testid="home-pair-card"]',
      '.sc-glass > li', '[data-testid="mother-pairing"]',
    ]) {
      expect(nonNoneRules, `内容层不应出现材质规则 ${forbidden}`).not.toContain(forbidden);
    }
    for (const material of NON_NONE) {
      for (const prefix of [
        `html[data-material='${material}'] :is([data-kit="card"]`,
        `html[data-material='${material}'] :is(.rounded-card`,
        `html[data-material='${material}'] :is(.rounded-2xl`,
        `html[data-material='${material}'] :is(.rounded-xl`,
      ]) {
        expect(nonNoneRules.split('\n').some((line) => line.startsWith(prefix)), `${material} 仍有泛化卡片规则 ${prefix}`).toBe(false);
      }
    }
  });

  test('应用范围只复位外壳与控件；内容层不参与；弹窗不在范围里也不写 data-mat-off', () => {
    const CONTROL_SCOPE_IDS = ['appbar', 'tabbar', 'seg', 'search', 'select', 'input', 'btn', 'fab', 'float', 'tag'];
    for (const id of CONTROL_SCOPE_IDS) {
      expect(layerCss, `缺少 ${id} 的范围门控`).toContain(`data-mat-off~='${id}'`);
    }
    const CONTENT_SCOPE_IDS = ['pet', 'egg', 'hero', 'nest', 'row', 'profile', 'settings', 'about'];
    for (const id of CONTENT_SCOPE_IDS) {
      expect(layerCss, `内容层 ${id} 不应有复位规则`).not.toContain(`data-mat-off~='${id}'`);
    }
    expect(layerCss, '弹窗自带背景虚化，不应有 modal 范围复位').not.toContain("data-mat-off~='modal'");
    const store = readFileSync(resolve(process.cwd(), 'src/ui/theme/themeStore.ts'), 'utf8');
    expect(store).toContain('!MATERIAL_CONTENT_SCOPE.has(item.id)');
    expect(store).not.toContain("material === 'glass' && item.id === 'modal'");
    const scopeBlock = store.slice(store.indexOf('export const MATERIAL_SCOPE'), store.indexOf('/** 内容层'));
    expect(scopeBlock).not.toContain("id: 'modal'");
    const settings = readFileSync(resolve(process.cwd(), 'src/ui/profile/sections/SettingsSection.tsx'), 'utf8');
    expect(settings).toContain('内容层不参与毛玻璃 / 液态玻璃，保持实心原样；弹窗自带背景虚化，仅材质「无」时关闭。');
  });

  test('材质选择器不再泛化命中任意嵌套 header；真实顶栏用 data-mat="appbar"', () => {
    expect(layerCss).not.toMatch(/(^|[\s,(])header([\s,):]|$)/);
    expect(layerCss).toContain('[data-mat="appbar"]');
    expect(readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8')).toContain('<header data-mat="appbar"');
  });

  test('整卡材质不再带外阴影：液态玻璃只保留内高光，毛玻璃为 none', () => {
    const glass = blockOf(themesCss, "html[data-material='glass']");
    expect(glass).toMatch(/--surface-card-shadow:\s*inset 2px 2px 1px 0 rgba\(255, 255, 255, 0\.5\)/);
    expect(glass).not.toMatch(/--surface-card-shadow:[^;]*rgba\(0, 0, 0/);
    const blur = blockOf(themesCss, "html[data-material='blur']");
    expect(blur).toContain('--surface-card-shadow: none;');
    expect(blur).toContain('--surface-shadow: none;');
    for (const dark of ['editorial', 'doorline']) {
      const darkBlur = blockOf(themesCss, `html[data-theme='${dark}'][data-material='blur']`);
      expect(darkBlur).toContain('--surface-shadow: none;');
      expect(darkBlur).toContain('--surface-card-shadow: none;');
      const darkGlass = blockOf(themesCss, `html[data-theme='${dark}'][data-material='glass']`);
      expect(darkGlass).not.toMatch(/--surface-(?:card-)?shadow:[^;]*rgba\(0, 0, 0/);
      expect(darkGlass).toMatch(/--surface-shadow:\s*inset 2px 2px 1px 0 rgba\(255, 255, 255, 0\.22\)/);
    }
    expect(layerCss).not.toContain('box-shadow: var(--surface-shadow) !important;');
  });

  test('结构 / 按钮 / 标签规则都不命中弹窗面板与遮罩；中性按钮只命中真实 button 或 data-mat="btn"', () => {
    for (const material of NON_NONE) {
      const structural = layerCss.split('\n').find((line) => line.startsWith(`html[data-material='${material}'] :is([data-mat="appbar"]`)) ?? '';
      expect(structural).toContain('nav[data-tour="tab-nav"]');
      expect(structural).toContain('[role="tablist"]');
      for (const forbidden of ['.roco-modal-panel', '.roco-modal-scrim', '[role="dialog"]', '[data-kit="row"]', '[data-kit="modal"]']) {
        expect(structural, `结构规则不应命中 ${forbidden}`).not.toContain(forbidden);
      }
      const btn = layerCss.split('\n').find((entry) => entry.startsWith(`html[data-material='${material}'] :is(button, [data-mat="btn"])`)) ?? '';
      expect(btn).toContain(':not(.roco-modal-scrim)');
      expect(btn).toContain(':not([data-kit="chip"])');
      expect(btn).not.toContain('[role="button"]');
      expect(btn).toContain('[class~="bg-white"]');
      expect(btn).toContain(':not([class*="bg-emerald"])');
      const tagLine = layerCss.split('\n').find((entry) => entry.startsWith(`html[data-material='${material}'] :is([data-kit="chip"], [data-mat="tag"])`)) ?? '';
      expect(tagLine).toContain(':not([data-selected="true"])');
      expect(tagLine).toContain(':not([data-tone="warn"])');
      expect(tagLine).not.toContain('.rounded-chip');
    }
    expect(layerCss).not.toContain("data-mat-off~='modal'");
    const tabbarReset = layerCss.split('\n').find((line) => line.startsWith("html[data-mat-off~='tabbar']")) ?? '';
    expect(tabbarReset).toContain('nav[data-tour="tab-nav"]');
    expect(tabbarReset).not.toMatch(/(^|[^-\w])nav,|\[role="navigation"\]/);
    for (const file of ['src/ui/GapFillDialog.tsx', 'src/ui/HomeMotherDetailDialog.tsx']) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8');
      expect(source).toContain('className="roco-modal-scrim absolute inset-0 bg-[var(--color-scrim)]"');
    }
    const btnOffLines = layerCss.split('\n').filter((line) => line.startsWith("html[data-mat-off~='btn'] :is(button, [data-mat=\"btn\"])"));
    expect(btnOffLines).toHaveLength(1);
    for (const line of btnOffLines) {
      expect(line).toContain(':not(.roco-modal-scrim)');
      expect(line).toContain('[class~="bg-white"]');
      expect(line).toContain(':not([class*="bg-emerald"])');
    }
  });

  test('复位只回到原样：中性按钮回白底、不重染语义按钮；不误伤悬浮关闭按钮、toast、选中/语义标签', () => {
    const ruleFrom = (prefix: string): string => {
      const at = layerCss.indexOf(prefix);
      if (at < 0) return '';
      return layerCss.slice(at, layerCss.indexOf('}', at) + 1);
    };
    const btnOff = ruleFrom("html[data-mat-off~='btn'] :is(button, [data-mat=\"btn\"])");
    expect(btnOff).toContain('background: var(--off-bg) !important;');
    expect(btnOff).toContain('background-image: none !important;');
    expect(btnOff).toContain('-webkit-backdrop-filter: none !important;');
    expect(btnOff).toContain('backdrop-filter: none !important;');
    expect(btnOff).not.toContain('linear-gradient');
    expect(btnOff).not.toMatch(/(^|[;{\s])color:/);
    expect(layerCss).not.toContain('background: linear-gradient(180deg, var(--btn-off-from), var(--btn-off-to)) !important;');
    expect(layerCss).not.toContain('background: transparent !important;');
    expect(layerCss).not.toContain('border-color: var(--line) !important;');
    const fabOff = ruleFrom("html[data-mat-off~='fab'] :is(.fab, [data-mat=\"fab\"])");
    expect(fabOff).toContain('background: linear-gradient(135deg, var(--fab-off-from), var(--fab-off-to)) !important;');
    expect(layerCss).not.toContain('[aria-label*="悬浮"]');
    const inputOff = ruleFrom("html[data-mat-off~='input']");
    expect(inputOff).toContain('background: var(--off-bg) !important;');
    expect(inputOff).toContain('backdrop-filter: none !important;');
    const tagOff = ruleFrom("html[data-mat-off~='tag']");
    expect(tagOff).toContain('background: var(--color-surface) !important;');
    expect(tagOff).toContain('border-color: var(--color-line) !important;');
    expect(tagOff).toContain('color: var(--color-ink-soft) !important;');
    expect(tagOff).toContain(':not([data-selected="true"])');
    expect(tagOff).not.toContain('--accent-soft');
    expect(layerCss).not.toContain('.toast');
    expect(layerCss).not.toContain('--toast-off-bg');
    expect(layerCss).not.toContain('--toast-off-fg');
  });

  test('玻璃折射层：默认隐藏，仅 glass 显示并带 SVG 位移滤镜；输入框永不参与折射', () => {
    expect(layerCss).toContain('.lg-refract');
    expect(layerCss).toMatch(/\.lg-refract\s*\{[^}]*display:\s*none/);
    expect(layerCss).toMatch(/html\[data-material='glass'\] \.lg-refract\s*\{[^}]*display:\s*block[^}]*backdrop-filter:\s*var\(--surface-refract\)[^}]*filter:\s*url\(#glass-distortion\)/);
    expect(layerCss).not.toMatch(/input[^{]*\.lg-refract[^{]*\{[^}]*display:\s*block/);
    expect(mainTsx).toContain('glass-distortion');
    expect(mainTsx).toContain('feTurbulence');
    expect(mainTsx).toContain('feDisplacementMap');
    expect(mainTsx).toContain('baseFrequency="0.01 0.01"');
    expect(mainTsx).toContain('seed="5"');
    expect(mainTsx).toContain('scale="150"');
  });

  test('旧 sc-glass 五档特例已从 index.css 清除，不再用旧 blur 变量覆盖范围复位', () => {
    expect(indexCss).not.toContain('--sc-glass-blur');
    expect(indexCss).not.toContain('html[data-material="glass"] .sc-glass > li');
    expect(indexCss).not.toContain('--sc-pet-top');
  });
});
