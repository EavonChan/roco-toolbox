import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SettingsSection } from './SettingsSection';
import { makeCtx } from '../testContext';
import { clearLocalData } from '../../clearLocalData';
import {
  MATERIAL_CONTENT_SCOPE_IDS,
  MATERIAL_SCOPE,
  applyMaterial,
  applyMaterialScope,
  applyMotion,
  getMaterialScope,
  readMaterialScope,
  THEMES,
} from '../../theme/themeStore';

vi.mock('../../clearLocalData', () => ({
  clearLocalData: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
  cleanup();
  delete window.RocoCapture;
  vi.mocked(clearLocalData).mockClear();
  vi.unstubAllEnvs();
});

describe('更多与设置区块', () => {
  test('设置行收敛成 5 条，外观画风在第一行', () => {
    const onStartTour = vi.fn();
    render(<SettingsSection ctx={makeCtx({ onStartTour })} />);

    const list = screen.getByTestId('profile-settings-list');
    expect(list.firstElementChild).toHaveAttribute('data-testid', 'profile-settings-theme');
    expect(screen.getByTestId('profile-settings-theme')).toHaveTextContent('外观画风');

    fireEvent.click(screen.getByTestId('profile-guide'));
    expect(onStartTour).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('profile-settings-more')).toHaveTextContent('导出 / 数据来源');
    expect(screen.getByTestId('settings-analytics')).toHaveTextContent('使用统计');
    expect(screen.getByTestId('profile-settings-clear')).toHaveTextContent('清空本机数据');
  });

  test('「服务器地址」入口只在测试构建（VITE_ANNOTATOR=1）出现，点了打开地址面板', () => {
    vi.stubEnv('VITE_ANNOTATOR', '0');
    render(<SettingsSection ctx={makeCtx()} />);
    expect(screen.queryByTestId('profile-settings-server')).toBeNull();
    cleanup();

    vi.stubEnv('VITE_ANNOTATOR', '1');
    render(<SettingsSection ctx={makeCtx()} />);
    expect(screen.getByTestId('profile-settings-server')).toHaveTextContent('服务器地址');
    fireEvent.click(screen.getByTestId('profile-settings-server'));
    expect(screen.getByTestId('server-address-editor')).toBeInTheDocument();
  });

  test('「我的身份」「附近精灵」两行已从设置里删掉（入口在卡片 / 身份卡上）', () => {
    render(<SettingsSection ctx={makeCtx()} />);
    expect(screen.queryByTestId('profile-section-identity')).toBeNull();
    expect(screen.queryByTestId('data-view-nearby')).toBeNull();
  });

  test('使用统计在设置分组里可直接关闭（隐私开关不藏进弹层）', () => {
    window.localStorage.removeItem('roco.analyticsOff');
    render(<SettingsSection ctx={makeCtx()} />);

    const toggle = screen.getByTestId('analytics-toggle');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(window.localStorage.getItem('roco.analyticsOff')).toBe('1');
  });

  test('清空本机数据：二次确认写清「云端还在 / 不可撤销」，确认后关闭弹层', async () => {
    render(<SettingsSection ctx={makeCtx()} />);

    fireEvent.click(screen.getByTestId('profile-settings-clear'));
    expect(screen.getByTestId('clear-local-dialog')).toBeInTheDocument();
    const body = screen.getByTestId('clear-local-body');
    expect(body).toHaveTextContent('云端那份还在');
    expect(body).toHaveTextContent('此操作不可撤销');
    expect(body).toHaveTextContent('先同步一次');

    fireEvent.click(screen.getByTestId('clear-local-confirm'));
    await waitFor(() => expect(clearLocalData).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('clear-local-dialog')).toBeNull());
  });

  test('诊断导出原包只在测试站出现，正式站不渲染', () => {
    render(<SettingsSection ctx={makeCtx()} hostname="test.roco-toolbox.pages.dev" />);
    expect(screen.getByTestId('diagnostic-capture-export')).toBeInTheDocument();
    cleanup();
    render(<SettingsSection ctx={makeCtx()} hostname="roco-toolbox.pages.dev" />);
    expect(screen.queryByTestId('diagnostic-capture-export')).toBeNull();
  });

  test('点导出调用 shareCapture(最新文件) 并回显结果', async () => {
    const file = { id: 'capture-123.pcap', name: 'capture-123.pcap', size: 1234, createdAt: 123, valid: true };
    const shareCapture = vi.fn(() => '');
    window.RocoCapture = {
      getState: () => JSON.stringify({
        version: 1, supported: true, phase: 'idle', message: '', packets: 0, bytes: 0, files: [file],
      }),
      shareCapture,
    };
    render(<SettingsSection ctx={makeCtx()} hostname="test.roco-toolbox.pages.dev" />);
    fireEvent.click(screen.getByTestId('diagnostic-export-capture'));
    await waitFor(() => expect(shareCapture).toHaveBeenCalledWith(file.id));
    await waitFor(() => expect(screen.getByTestId('diagnostic-export-message')).toHaveTextContent(file.name));
  });

  test('没有采集文件时给出明确提示', async () => {
    window.RocoCapture = {
      getState: () => JSON.stringify({
        version: 1, supported: true, phase: 'idle', message: '', packets: 0, bytes: 0, files: [],
      }),
      shareCapture: vi.fn(() => ''),
    };
    render(<SettingsSection ctx={makeCtx()} hostname="test.roco-toolbox.pages.dev" />);
    fireEvent.click(screen.getByTestId('diagnostic-export-capture'));
    await waitFor(() => expect(screen.getByTestId('diagnostic-export-message')).toHaveTextContent('还没有本机采集文件'));
  });

  test('外观画风：3:1 卡片网格，10 档各自带本档底色，点一下就切档', () => {
    render(<SettingsSection ctx={makeCtx()} />);
    fireEvent.click(screen.getByTestId('profile-settings-theme'));

    const cards = screen.getAllByTestId(/^theme-option-/);
    expect(cards).toHaveLength(THEMES.length);
    expect(screen.getByTestId('theme-grid')).toHaveClass('grid-cols-2');
    for (const card of cards) expect(card.className).toContain('aspect-[3/1]');

    // 卡底直接用该档的页底色，深色档自动转白字
    expect(cards[0]).toHaveStyle({ backgroundColor: 'rgb(248, 250, 252)' });
    const dark = screen.getByTestId('theme-option-editorial');
    expect(dark).toHaveStyle({ backgroundColor: 'rgb(20, 18, 15)' });
    expect(dark).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(dark);
    expect(screen.getByTestId('theme-option-editorial')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('profile-settings-theme')).toHaveTextContent('暗黑刊物');

    // 收尾切回默认，避免污染其它用例
    fireEvent.click(screen.getByTestId('theme-option-native'));
  });

  test('横屏时外观卡一行最多三个', () => {
    const backup = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('landscape'),
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<SettingsSection ctx={makeCtx()} />);
      fireEvent.click(screen.getByTestId('profile-settings-theme'));
      expect(screen.getByTestId('theme-grid')).toHaveClass('grid-cols-3');
    } finally {
      window.matchMedia = backup;
    }
  });

  test('离线自持包（VITE_EAVON_OFFLINE=1）：不渲染「新手引导」行；清空弹层只说本机，不提云端 / 重新登录同步', () => {
    vi.stubEnv('VITE_EAVON_OFFLINE', '1');
    render(<SettingsSection ctx={makeCtx()} />);

    expect(screen.queryByTestId('profile-guide')).toBeNull();
    expect(screen.queryByText('新手引导')).toBeNull();
    // 其余行照常：外观画风 / 导出 / 使用统计 / 清空本机数据
    expect(screen.getByTestId('profile-settings-theme')).toBeTruthy();
    expect(screen.getByTestId('profile-settings-more')).toBeTruthy();
    expect(screen.getByTestId('settings-analytics')).toBeTruthy();
    expect(screen.getByTestId('profile-settings-clear')).toBeTruthy();

    fireEvent.click(screen.getByTestId('profile-settings-clear'));
    const body = screen.getByTestId('clear-local-body');
    expect(body).toHaveTextContent('此操作不可撤销');
    expect(body).toHaveTextContent('导出备份');
    expect(body).not.toHaveTextContent('云端');
    expect(body).not.toHaveTextContent('重新登录');
    expect(body).not.toHaveTextContent('同步一次');
  });
});

describe('材质与动效设置（2026-12-22）', () => {
  const resetMaterialMotion = () => {
    window.localStorage.removeItem('roco.material');
    window.localStorage.removeItem('roco.material.scope');
    window.localStorage.removeItem('roco.motion');
    applyMaterialScope(readMaterialScope());
    applyMaterial('glass');
    applyMotion('full');
  };

  afterEach(() => {
    resetMaterialMotion();
  });

  test('两行入口紧挨外观画风：材质默认液态玻璃、动效默认完整', () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);
    const list = screen.getByTestId('profile-settings-list');
    const rows = Array.from(list.children).map((el) => el.getAttribute('data-testid'));
    expect(rows.slice(0, 3)).toEqual(['profile-settings-theme', 'profile-settings-material', 'profile-settings-motion']);
    expect(screen.getByTestId('profile-settings-material')).toHaveTextContent('材质');
    expect(screen.getByTestId('profile-settings-material')).toHaveTextContent('液态玻璃');
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('动效');
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('完整');
  });

  test('材质弹层：三档选项、当前档 aria-pressed；点毛玻璃立刻写 html 属性与存储，再点关闭', async () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);
    fireEvent.click(screen.getByTestId('profile-settings-material'));

    expect(screen.getByTestId('material-dialog')).toBeInTheDocument();
    const options = screen.getAllByTestId(/^material-option-/);
    expect(options.map((el) => el.getAttribute('data-testid'))).toEqual([
      'material-option-none',
      'material-option-blur',
      'material-option-glass',
    ]);
    expect(options.map((el) => el.textContent)).toEqual([
      expect.stringContaining('无'),
      expect.stringContaining('毛玻璃'),
      expect.stringContaining('液态玻璃'),
    ]);
    expect(screen.getByTestId('material-option-glass')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('material-option-blur')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('material-option-blur'));
    expect(document.documentElement.getAttribute('data-material')).toBe('blur');
    expect(window.localStorage.getItem('roco.material')).toBe('blur');
    expect(screen.getByTestId('material-option-blur')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('material-option-glass')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('profile-settings-material')).toHaveTextContent('毛玻璃');

    fireEvent.click(screen.getByTestId('material-close'));
    // 弹层退场播完（完整档 140ms）才卸载 portal
    await waitFor(() => expect(screen.queryByTestId('material-dialog')).toBeNull());
  });

  test('材质应用范围：毛玻璃/液态玻璃不作用于内容层，文案不写“加入材质”；弹窗不在范围里，自带背景虚化', async () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);

    // 内容层不参与毛玻璃 / 液态玻璃：设置列表不再出现精灵卡片材质快捷行
    expect(screen.queryByTestId('profile-settings-pet-material')).toBeNull();

    fireEvent.click(screen.getByTestId('profile-settings-material'));
    const contentIds = new Set<string>(MATERIAL_CONTENT_SCOPE_IDS);
    const shellItems = MATERIAL_SCOPE.filter((item) => !contentIds.has(item.id));
    const ids = (items: typeof MATERIAL_SCOPE) => items.map((item) => `material-scope-${item.id}`);

    // 液态玻璃只列外壳与控件 10 类；内容层 8 类与弹窗都不展示，也不显示“加入/不加入”的旧文案
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(shellItems));
    for (const id of [...MATERIAL_CONTENT_SCOPE_IDS, 'modal']) {
      expect(screen.queryByTestId(`material-scope-${id}`)).toBeNull();
    }
    expect(screen.getByTestId('material-options')).not.toHaveTextContent('加入');
    expect(screen.getByTestId('material-scope-appbar')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('10 / 10 类已应用');
    expect(screen.getByTestId('material-scope')).toHaveTextContent('弹窗自带背景虚化，仅材质「无」时关闭。');

    // 关掉标签徽章：即时写 data-mat-off 并更新计数；内容层保持不应用
    fireEvent.click(screen.getByTestId('material-scope-tag'));
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.getAttribute('data-mat-off')).toContain('tag');
    expect(document.documentElement.getAttribute('data-mat-off')).toContain('egg');
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('9 / 10 类已应用');

    // 切到毛玻璃：弹窗仍不在范围清单里，外壳与控件仍 10 类，内容层不展示；已关的标签徽章保持关闭
    fireEvent.click(screen.getByTestId('material-option-blur'));
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(shellItems));
    for (const id of MATERIAL_CONTENT_SCOPE_IDS) {
      expect(screen.queryByTestId(`material-scope-${id}`)).toBeNull();
    }
    expect(screen.queryByTestId('material-scope-modal')).toBeNull();
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('9 / 10 类已应用');
    expect(document.documentElement.getAttribute('data-mat-off')).not.toContain('modal');

    // 切回液态玻璃：清单与计数不变；弹窗仍不进范围
    fireEvent.click(screen.getByTestId('material-option-glass'));
    expect(screen.queryByTestId('material-scope-modal')).toBeNull();
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(shellItems));
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('9 / 10 类已应用');
    expect(document.documentElement.getAttribute('data-mat-off')).not.toContain('modal');

    // 切到「无」：没有材质效果，恢复完整 18 类清单；保留原偏好（pet 默认不应用、tag 刚才被关）
    fireEvent.click(screen.getByTestId('material-option-none'));
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(MATERIAL_SCOPE));
    expect(screen.getByTestId('material-scope-pet')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('material-scope-egg')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('material-scope-modal')).toBeNull();
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('16 / 18 类已应用');
    expect(document.documentElement.getAttribute('data-mat-off')).not.toContain('egg');
    expect(getMaterialScope().pet).toBe(false);

    fireEvent.click(screen.getByTestId('material-close'));
    await waitFor(() => expect(screen.queryByTestId('material-dialog')).toBeNull());
  });

  test('动效弹层：三档选项；点关闭立刻写 html[data-motion=off] 与存储，入口显示「关闭」', async () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);
    fireEvent.click(screen.getByTestId('profile-settings-motion'));

    expect(screen.getByTestId('motion-dialog')).toBeInTheDocument();
    const options = screen.getAllByTestId(/^motion-option-/);
    expect(options.map((el) => el.getAttribute('data-testid'))).toEqual([
      'motion-option-full',
      'motion-option-custom',
      'motion-option-off',
    ]);
    expect(screen.getByTestId('motion-option-full')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('motion-option-custom')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('motion-reduce-note')).toBeNull();

    fireEvent.click(screen.getByTestId('motion-option-off'));
    expect(document.documentElement.getAttribute('data-motion')).toBe('off');
    expect(window.localStorage.getItem('roco.motion')).toBe('off');
    expect(screen.getByTestId('motion-option-off')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('motion-option-full')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('关闭');

    fireEvent.click(screen.getByTestId('motion-close'));
    // 选「关闭」后退出时长 0：立即卸载
    await waitFor(() => expect(screen.queryByTestId('motion-dialog')).toBeNull());
  });

  test('系统减少动态效果时：弹层说明「完整」会按「轻柔」生效；选完整写入有效档 soft，选关闭保持 off', () => {
    const backup = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      resetMaterialMotion();
      render(<SettingsSection ctx={makeCtx()} />);
      fireEvent.click(screen.getByTestId('profile-settings-motion'));
      expect(screen.getByTestId('motion-reduce-note')).toHaveTextContent('减少动态效果');
      expect(screen.getByTestId('motion-reduce-note')).toHaveTextContent('轻柔');

      fireEvent.click(screen.getByTestId('motion-option-full'));
      expect(document.documentElement.getAttribute('data-motion')).toBe('soft');
      expect(window.localStorage.getItem('roco.motion')).toBe('full');
      expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('完整');

      fireEvent.click(screen.getByTestId('motion-option-off'));
      expect(document.documentElement.getAttribute('data-motion')).toBe('off');
      expect(window.localStorage.getItem('roco.motion')).toBe('off');
    } finally {
      window.matchMedia = backup;
    }
  });
});

describe('材质与动效设置（2026-12-22）', () => {
  const resetMaterialMotion = () => {
    window.localStorage.removeItem('roco.material');
    window.localStorage.removeItem('roco.material.scope');
    window.localStorage.removeItem('roco.motion');
    applyMaterialScope(readMaterialScope());
    applyMaterial('glass');
    applyMotion('full');
  };

  afterEach(() => {
    resetMaterialMotion();
  });

  test('两行入口紧挨外观画风：材质默认液态玻璃、动效默认完整', () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);
    const list = screen.getByTestId('profile-settings-list');
    const rows = Array.from(list.children).map((el) => el.getAttribute('data-testid'));
    expect(rows.slice(0, 3)).toEqual(['profile-settings-theme', 'profile-settings-material', 'profile-settings-motion']);
    expect(screen.getByTestId('profile-settings-material')).toHaveTextContent('材质');
    expect(screen.getByTestId('profile-settings-material')).toHaveTextContent('液态玻璃');
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('动效');
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('完整');
  });

  test('材质弹层：三档选项、当前档 aria-pressed；点毛玻璃立刻写 html 属性与存储，再点关闭', async () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);
    fireEvent.click(screen.getByTestId('profile-settings-material'));

    expect(screen.getByTestId('material-dialog')).toBeInTheDocument();
    const options = screen.getAllByTestId(/^material-option-/);
    expect(options.map((el) => el.getAttribute('data-testid'))).toEqual([
      'material-option-none',
      'material-option-blur',
      'material-option-glass',
    ]);
    expect(options.map((el) => el.textContent)).toEqual([
      expect.stringContaining('无'),
      expect.stringContaining('毛玻璃'),
      expect.stringContaining('液态玻璃'),
    ]);
    expect(screen.getByTestId('material-option-glass')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('material-option-blur')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('material-option-blur'));
    expect(document.documentElement.getAttribute('data-material')).toBe('blur');
    expect(window.localStorage.getItem('roco.material')).toBe('blur');
    expect(screen.getByTestId('material-option-blur')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('material-option-glass')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('profile-settings-material')).toHaveTextContent('毛玻璃');

    fireEvent.click(screen.getByTestId('material-close'));
    // 弹层退场播完（完整档 140ms）才卸载 portal
    await waitFor(() => expect(screen.queryByTestId('material-dialog')).toBeNull());
  });

  test('材质应用范围：毛玻璃/液态玻璃不作用于内容层，文案不写“加入材质”；弹窗不在范围里，自带背景虚化', async () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);

    // 内容层不参与毛玻璃 / 液态玻璃：设置列表不再出现精灵卡片材质快捷行
    expect(screen.queryByTestId('profile-settings-pet-material')).toBeNull();

    fireEvent.click(screen.getByTestId('profile-settings-material'));
    const contentIds = new Set<string>(MATERIAL_CONTENT_SCOPE_IDS);
    const shellItems = MATERIAL_SCOPE.filter((item) => !contentIds.has(item.id));
    const ids = (items: typeof MATERIAL_SCOPE) => items.map((item) => `material-scope-${item.id}`);

    // 液态玻璃只列外壳与控件 10 类；内容层 8 类与弹窗都不展示，也不显示“加入/不加入”的旧文案
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(shellItems));
    for (const id of [...MATERIAL_CONTENT_SCOPE_IDS, 'modal']) {
      expect(screen.queryByTestId(`material-scope-${id}`)).toBeNull();
    }
    expect(screen.getByTestId('material-options')).not.toHaveTextContent('加入');
    expect(screen.getByTestId('material-scope-appbar')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('10 / 10 类已应用');
    expect(screen.getByTestId('material-scope')).toHaveTextContent('弹窗自带背景虚化，仅材质「无」时关闭。');

    // 关掉标签徽章：即时写 data-mat-off 并更新计数；内容层保持不应用
    fireEvent.click(screen.getByTestId('material-scope-tag'));
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.getAttribute('data-mat-off')).toContain('tag');
    expect(document.documentElement.getAttribute('data-mat-off')).toContain('egg');
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('9 / 10 类已应用');

    // 切到毛玻璃：弹窗仍不在范围清单里，外壳与控件仍 10 类，内容层不展示；已关的标签徽章保持关闭
    fireEvent.click(screen.getByTestId('material-option-blur'));
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(shellItems));
    for (const id of MATERIAL_CONTENT_SCOPE_IDS) {
      expect(screen.queryByTestId(`material-scope-${id}`)).toBeNull();
    }
    expect(screen.queryByTestId('material-scope-modal')).toBeNull();
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('9 / 10 类已应用');
    expect(document.documentElement.getAttribute('data-mat-off')).not.toContain('modal');

    // 切回液态玻璃：清单与计数不变；弹窗仍不进范围
    fireEvent.click(screen.getByTestId('material-option-glass'));
    expect(screen.queryByTestId('material-scope-modal')).toBeNull();
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(shellItems));
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('9 / 10 类已应用');
    expect(document.documentElement.getAttribute('data-mat-off')).not.toContain('modal');

    // 切到「无」：没有材质效果，恢复完整 18 类清单；保留原偏好（pet 默认不应用、tag 刚才被关）
    fireEvent.click(screen.getByTestId('material-option-none'));
    expect(screen.getAllByTestId(/^material-scope-/).map((el) => el.getAttribute('data-testid'))).toEqual(ids(MATERIAL_SCOPE));
    expect(screen.getByTestId('material-scope-pet')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('material-scope-egg')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('material-scope-tag')).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByTestId('material-scope-modal')).toBeNull();
    expect(screen.getByTestId('material-joined-summary')).toHaveTextContent('16 / 18 类已应用');
    expect(document.documentElement.getAttribute('data-mat-off')).not.toContain('egg');
    expect(getMaterialScope().pet).toBe(false);

    fireEvent.click(screen.getByTestId('material-close'));
    await waitFor(() => expect(screen.queryByTestId('material-dialog')).toBeNull());
  });

  test('动效弹层：三档选项；点关闭立刻写 html[data-motion=off] 与存储，入口显示「关闭」', async () => {
    resetMaterialMotion();
    render(<SettingsSection ctx={makeCtx()} />);
    fireEvent.click(screen.getByTestId('profile-settings-motion'));

    expect(screen.getByTestId('motion-dialog')).toBeInTheDocument();
    const options = screen.getAllByTestId(/^motion-option-/);
    expect(options.map((el) => el.getAttribute('data-testid'))).toEqual([
      'motion-option-full',
      'motion-option-custom',
      'motion-option-off',
    ]);
    expect(screen.getByTestId('motion-option-full')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('motion-option-custom')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('motion-reduce-note')).toBeNull();

    fireEvent.click(screen.getByTestId('motion-option-off'));
    expect(document.documentElement.getAttribute('data-motion')).toBe('off');
    expect(window.localStorage.getItem('roco.motion')).toBe('off');
    expect(screen.getByTestId('motion-option-off')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('motion-option-full')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('关闭');

    fireEvent.click(screen.getByTestId('motion-close'));
    // 选「关闭」后退出时长 0：立即卸载
    await waitFor(() => expect(screen.queryByTestId('motion-dialog')).toBeNull());
  });

  test('系统减少动态效果时：弹层说明「完整」会按「轻柔」生效；选完整写入有效档 soft，选关闭保持 off', () => {
    const backup = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      resetMaterialMotion();
      render(<SettingsSection ctx={makeCtx()} />);
      fireEvent.click(screen.getByTestId('profile-settings-motion'));
      expect(screen.getByTestId('motion-reduce-note')).toHaveTextContent('减少动态效果');
      expect(screen.getByTestId('motion-reduce-note')).toHaveTextContent('轻柔');

      fireEvent.click(screen.getByTestId('motion-option-full'));
      expect(document.documentElement.getAttribute('data-motion')).toBe('soft');
      expect(window.localStorage.getItem('roco.motion')).toBe('full');
      expect(screen.getByTestId('profile-settings-motion')).toHaveTextContent('完整');

      fireEvent.click(screen.getByTestId('motion-option-off'));
      expect(document.documentElement.getAttribute('data-motion')).toBe('off');
      expect(window.localStorage.getItem('roco.motion')).toBe('off');
    } finally {
      window.matchMedia = backup;
    }
  });
});
