import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BotPointsBindSection } from './BotPointsBindSection';

vi.mock('../../../api/botPoints', () => ({
  fetchBotPointsBinding: vi.fn(),
  createBotPointsBindCode: vi.fn(),
  unbindBotPoints: vi.fn(),
}));

import * as api from '../../../api/botPoints';

const mocked = vi.mocked(api);

beforeEach(() => {
  vi.clearAllMocks();
  mocked.fetchBotPointsBinding.mockResolvedValue({ bound: false });
  mocked.createBotPointsBindCode.mockResolvedValue({ code: 'AB23CD', expiresAt: Date.now() + 600_000 });
  mocked.unbindBotPoints.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('积分卡片 · 绑定小阿布', () => {
  test('未登录不显示绑定区块', () => {
    render(<BotPointsBindSection accountId={null} />);
    expect(screen.queryByTestId('profile-bot-points')).toBeNull();
    expect(mocked.fetchBotPointsBinding).not.toHaveBeenCalled();
  });

  test('未绑定：只展示居中的绑定小阿布按钮，点击直接生成绑定码并展示码、有效期、复制命令', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<BotPointsBindSection accountId="acc-1" />);

    expect(await screen.findByTestId('bot-points-generate')).toHaveTextContent(/^绑定小阿布$/);
    const root = screen.getByTestId('profile-bot-points');
    expect(root).not.toHaveTextContent('QQ 群用积分');
    expect(root).not.toHaveTextContent('生成绑定码');
    expect(root.textContent).toBe('绑定小阿布');
    expect(screen.queryByTestId('bot-points-code-box')).toBeNull();

    fireEvent.click(screen.getByTestId('bot-points-generate'));

    expect(await screen.findByTestId('bot-points-code')).toHaveTextContent('AB23CD');
    expect(screen.getByTestId('bot-points-code-box')).toHaveTextContent('10 分钟内有效');
    expect(screen.getByTestId('bot-points-command')).toHaveTextContent('rc绑定小布 AB23CD');

    fireEvent.click(screen.getByTestId('bot-points-copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('rc绑定小布 AB23CD'));
    expect(await screen.findByTestId('bot-points-copy')).toHaveTextContent('已复制');
  });

  test('已绑定：精简居中显示已绑小阿布与 QQ 号；解绑需二次确认才调用 DELETE', async () => {
    mocked.fetchBotPointsBinding.mockResolvedValue({ bound: true, qqUserId: '10001', boundAt: 1 });
    render(<BotPointsBindSection accountId="acc-1" />);

    expect(await screen.findByTestId('bot-points-bound-qq')).toHaveTextContent(/^已绑小阿布 · QQ 10001$/);
    expect(screen.getByTestId('profile-bot-points')).not.toHaveTextContent('已绑定 QQ：');
    expect(screen.getByTestId('profile-bot-points')).not.toHaveTextContent('QQ 群用积分');

    const unbindButton = screen.getByTestId('bot-points-unbind');
    expect(unbindButton).toHaveTextContent(/^解绑$/);
    fireEvent.click(unbindButton);
    expect(mocked.unbindBotPoints).not.toHaveBeenCalled();
    expect(unbindButton).toHaveTextContent('确认解绑');

    fireEvent.click(unbindButton);
    await waitFor(() => expect(mocked.unbindBotPoints).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('bot-points-generate')).toBeInTheDocument();
    expect(screen.queryByTestId('bot-points-bound')).toBeNull();
  });

  test('已绑定：长 QQ 号只展示尾号四位', async () => {
    mocked.fetchBotPointsBinding.mockResolvedValue({ bound: true, qqUserId: '1234567890' });
    render(<BotPointsBindSection accountId="acc-1" />);

    expect(await screen.findByTestId('bot-points-bound-qq')).toHaveTextContent(
      /^已绑小阿布 · QQ 尾号 7890$/,
    );
  });

  test('已绑定换绑：重新生成绑定码并展示复制命令', async () => {
    mocked.fetchBotPointsBinding.mockResolvedValue({ bound: true, qqUserId: '10001' });
    render(<BotPointsBindSection accountId="acc-1" />);

    fireEvent.click(await screen.findByTestId('bot-points-rebind'));
    expect(await screen.findByTestId('bot-points-code')).toHaveTextContent('AB23CD');
    expect(mocked.createBotPointsBindCode).toHaveBeenCalledTimes(1);
  });

  test('生成失败显示服务端错误', async () => {
    mocked.createBotPointsBindCode.mockRejectedValue(new Error('请求太频繁'));
    render(<BotPointsBindSection accountId="acc-1" />);

    fireEvent.click(await screen.findByTestId('bot-points-generate'));
    expect(await screen.findByTestId('bot-points-error')).toHaveTextContent('请求太频繁');
  });
});
