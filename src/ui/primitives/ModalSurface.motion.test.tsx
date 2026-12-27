import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ModalSurface } from './ModalSurface';

/** 打开中的弹层：关闭时同一事件里把 children/footer 也清空，验证退场期间仍保留最后内容。 */
function ClosingHarness({
  placement,
  onClose,
  fullScreen,
}: {
  placement?: 'dialog' | 'sheet';
  onClose?: () => void;
  fullScreen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState(true);
  const close = () => {
    setOpen(false);
    setContent(false);
    onClose?.();
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        打开弹层
      </button>
      <ModalSurface
        open={open}
        title="设置"
        placement={placement}
        fullScreen={fullScreen}
        onClose={close}
        testId="modal"
        closeTestId="modal-close"
        backdropTestId="modal-backdrop"
        footer={content ? <button type="button">保存</button> : null}
      >
        {content ? <button type="button">内容甲</button> : <span>已清空</span>}
      </ModalSurface>
    </>
  );
}

function openModal() {
  const trigger = screen.getByRole('button', { name: '打开弹层' });
  trigger.focus();
  fireEvent.click(trigger);
  act(() => {
    vi.advanceTimersByTime(0);
  });
  return trigger;
}

function stubReducedMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

const SHEET_PLACEMENT = 'sheet' as const;

describe('ModalSurface 居中与材质', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('data-motion');
    document.documentElement.removeAttribute('data-material');
  });

  test('placement={SHEET_PLACEMENT} 与 dialog 行为一致：居中容器，面板不再底部圆角', () => {
    render(<ClosingHarness placement={SHEET_PLACEMENT} />);
    openModal();
    const root = screen.getByTestId('modal');
    expect(root.className).toContain('items-center');
    expect(root.className).toContain('justify-center');
    expect(root.className).toContain('p-4');
    expect(root.className).not.toContain('items-end');

    const panel = screen.getByRole('dialog', { name: '设置' });
    expect(panel.className).toContain('rounded-2xl');
    expect(panel.className).not.toContain('rounded-t-2xl');
    expect(panel).toHaveAttribute('aria-modal', 'true');
  });

  test('fullScreen 仍铺满且不底部上滑', () => {
    render(<ClosingHarness placement={SHEET_PLACEMENT} fullScreen />);
    openModal();
    const root = screen.getByTestId('modal');
    expect(root.className).toContain('items-stretch');
    expect(root.className).not.toContain('items-end');
    const panel = screen.getByRole('dialog', { name: '设置' });
    expect(panel.className).not.toContain('rounded-t-2xl');
  });

  test('面板始终实底不吃材质；弹窗外背景自带 blur(4px)，液态玻璃同样虚化，只有材质「无」关闭', () => {
    render(<ClosingHarness />);
    openModal();
    const panel = screen.getByRole('dialog', { name: '设置' });
    const styleAttr = panel.getAttribute('style') ?? '';
    expect(styleAttr).toContain('--off-bg');
    expect(styleAttr).toContain('--off-border');
    expect(styleAttr).toContain('--off-shadow');
    expect(styleAttr).toContain('#fff');
    expect(styleAttr).not.toContain('--surface-bg');
    expect(styleAttr).not.toContain('--surface-filter');

    const css = [...document.querySelectorAll('style')].map((node) => node.textContent ?? '').join('\n');
    expect(css).toContain('.roco-modal-scrim {\n  animation: roco-modal-scrim-in 165ms ease-out backwards;\n  -webkit-backdrop-filter: blur(4px);\n  backdrop-filter: blur(4px);\n}');
    expect(css).not.toContain("html[data-material='blur'] .roco-modal-scrim");
    expect(css).not.toContain("html[data-material='glass'] .roco-modal-scrim");
    expect(css).not.toContain("html[data-material='acrylic'] .roco-modal-scrim");
    expect(css).not.toContain("html[data-mat-off~='modal'] .roco-modal-scrim");
    expect(css).toContain("html[data-material='none'] .roco-modal-scrim {\n  -webkit-backdrop-filter: none;\n  backdrop-filter: none;\n}");
    expect(css).toContain('.roco-modal-panel {\n  animation: roco-modal-panel-in 200ms ease-out backwards;\n  -webkit-backdrop-filter: none;\n  backdrop-filter: none;\n}');
    expect(css).not.toContain('backdrop-filter: var(--surface-filter, none)');
  });
});

describe('ModalSurface 对称入场/退场', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('data-motion');
    document.documentElement.removeAttribute('data-material');
  });

  test('open→false 后保留 closing 状态与最后内容，140ms 后才卸载', () => {
    const onClose = vi.fn();
    render(<ClosingHarness onClose={onClose} />);
    openModal();
    const dialog = screen.getByRole('dialog', { name: '设置' });
    expect(screen.getByTestId('modal')).toHaveAttribute('data-state', 'open');

    fireEvent.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);

    // 退场中：portal 仍在，带 closing 状态，内容/底部动作区保留
    expect(screen.getByTestId('modal')).toHaveAttribute('data-state', 'closing');
    expect(screen.getByRole('dialog', { name: '设置' })).toBe(dialog);
    expect(dialog.className).toContain('roco-modal-closing');
    expect(screen.getByTestId('modal-backdrop').className).toContain('roco-modal-closing');
    expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '内容甲' })).toBeInTheDocument();

    // 139ms 仍在，140ms 卸载
    act(() => {
      vi.advanceTimersByTime(139);
    });
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('modal')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('退场期间重复点击遮罩 / Esc 不会重复调用 onClose', () => {
    const onClose = vi.fn();
    render(<ClosingHarness onClose={onClose} />);
    openModal();
    const backdrop = screen.getByTestId('modal-backdrop');
    fireEvent.click(backdrop);
    fireEvent.click(backdrop);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('关闭按钮与 Esc 仍调用 onClose', () => {
    const onClose = vi.fn();
    render(<ClosingHarness onClose={onClose} />);
    openModal();
    fireEvent.click(screen.getByTestId('modal-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(screen.queryByRole('dialog')).toBeNull();

    openModal();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test('焦点与滚动锁保持到退场结束，再恢复触发元素', () => {
    render(<ClosingHarness />);
    const trigger = openModal();
    const dialog = screen.getByRole('dialog', { name: '设置' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(document, { key: 'Escape' });
    // 退场中仍锁滚动、焦点尚未还给触发元素
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).not.toBe(trigger);

    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(trigger);
  });

  test('prefers-reduced-motion: reduce 时立即卸载', () => {
    stubReducedMotion();
    render(<ClosingHarness />);
    openModal();
    fireEvent.click(screen.getByTestId('modal-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('modal')).toBeNull();
  });

  test("html[data-motion='off'] 时立即卸载", () => {
    document.documentElement.setAttribute('data-motion', 'off');
    render(<ClosingHarness />);
    openModal();
    fireEvent.click(screen.getByTestId('modal-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test("html[data-motion='soft'] 时退场 120ms", () => {
    document.documentElement.setAttribute('data-motion', 'soft');
    render(<ClosingHarness />);
    openModal();
    fireEvent.click(screen.getByTestId('modal-backdrop'));
    act(() => {
      vi.advanceTimersByTime(119);
    });
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('Esc 只关最上层弹层', () => {
    function Nested() {
      const [outer, setOuter] = useState(true);
      const [inner, setInner] = useState(true);
      return (
        <>
          <ModalSurface open={outer} title="外层" onClose={() => setOuter(false)} testId="outer">
            外层内容
          </ModalSurface>
          <ModalSurface open={inner} title="内层" onClose={() => setInner(false)} testId="inner">
            内层内容
          </ModalSurface>
        </>
      );
    }
    render(<Nested />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByTestId('inner')).toHaveAttribute('data-state', 'closing');
    expect(screen.getByTestId('outer')).toHaveAttribute('data-state', 'open');
    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(screen.queryByTestId('inner')).toBeNull();
    expect(screen.getByTestId('outer')).toBeInTheDocument();
  });
});

describe('ModalSurface 暗色主题可读性（editorial / doorline）', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('头部/标题/关闭按钮/footer 用主题 token，不再写死浅色 slate 类', () => {
    render(
      <ModalSurface
        open
        title="设置"
        onClose={vi.fn()}
        closeLabel="关闭"
        testId="modal"
        closeTestId="modal-close"
        backdropTestId="modal-backdrop"
        footer={<button type="button">保存</button>}
      >
        内容
      </ModalSurface>,
    );
    const modal = screen.getByTestId('modal');
    const panel = screen.getByRole('dialog');
    const title = screen.getByRole('heading', { name: '设置' });
    const close = screen.getByTestId('modal-close');
    const header = title.parentElement as HTMLElement;
    const footer = screen.getByRole('button', { name: '保存' }).parentElement as HTMLElement;

    // 标题：强文字 token（浅色=slate-900，深色=--p-slate-900 重映射为浅字）
    expect(title.className).toContain('text-[color:var(--color-ink-strong)]');
    // 关闭按钮（带文案）：软文字 + 主题描边 token
    expect(close.className).toContain('text-[color:var(--color-ink-soft)]');
    expect(close.className).toContain('border-[color:var(--color-hero-line)]');
    // 头尾分隔线：主题描边 token
    expect(header.className).toContain('border-b');
    expect(header.className).toContain('border-[color:var(--color-hero-line)]');
    expect(footer.className).toContain('border-t');
    expect(footer.className).toContain('border-[color:var(--color-hero-line)]');

    // 反向断言：面板内不再出现写死的浅色 slate 类
    const html = panel.outerHTML;
    expect(html).not.toContain('text-slate-900');
    expect(html).not.toContain('text-slate-600');
    expect(html).not.toContain('border-slate-100');
    expect(html).not.toContain('border-slate-200');
    // 面板背景始终由实底 --off-bg 覆盖（bg-white 仅兜底），不随材质/主题变透明
    expect(panel.style.background).toContain('--off-bg');
    expect(panel.style.background).not.toContain('--surface-bg');
    expect(modal).toBeInTheDocument();
  });

  test('无 closeLabel 的关闭按钮走主题化的 text-ink-muted 工具类', () => {
    render(
      <ModalSurface open title="设置" onClose={vi.fn()} testId="modal" closeTestId="modal-close">
        内容
      </ModalSurface>,
    );
    const close = screen.getByTestId('modal-close');
    expect(close.className).toContain('text-ink-muted');
    expect(close.className).not.toContain('slate-');
  });
});
