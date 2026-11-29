import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SettingsSection } from './SettingsSection';
import { makeCtx } from '../testContext';
import { clearLocalData } from '../../clearLocalData';

vi.mock('../../clearLocalData', () => ({
  clearLocalData: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
  cleanup();
  delete window.RocoCapture;
  vi.mocked(clearLocalData).mockClear();
});

describe('更多与设置区块', () => {
  test('设置行收敛成 4 条：新手引导 / 导出·数据来源 / 使用统计 / 清空本机数据', () => {
    const onStartTour = vi.fn();
    render(<SettingsSection ctx={makeCtx({ onStartTour })} />);

    fireEvent.click(screen.getByTestId('profile-guide'));
    expect(onStartTour).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('profile-settings-more')).toHaveTextContent('导出 / 数据来源');
    expect(screen.getByTestId('settings-analytics')).toHaveTextContent('使用统计');
    expect(screen.getByTestId('profile-settings-clear')).toHaveTextContent('清空本机数据');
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
});
