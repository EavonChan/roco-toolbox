import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { API_BASE_KEY } from '../../../api/analytics';
import { ServerAddressEditor } from './ServerAddressEditor';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const renderEditor = () => {
  const apply = vi.fn();
  const onClose = vi.fn();
  render(<ServerAddressEditor open onClose={onClose} apply={apply} />);
  return { apply, onClose };
};

const setAddress = (value: string) =>
  fireEvent.change(screen.getByTestId('server-address-editor-input'), { target: { value } });

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('测试构建：浏览器里改服务器地址', () => {
  test('面板打开时不探活；http 地址直接拒绝，不保存', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { apply } = renderEditor();

    expect(fetchMock).not.toHaveBeenCalled();
    setAddress('http://internal.example.com');
    fireEvent.click(screen.getByTestId('server-address-editor-save'));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(API_BASE_KEY)).toBeNull();
    expect(screen.getByTestId('server-address-editor-notice')).toHaveTextContent('只支持 https');
    expect(apply).not.toHaveBeenCalled();
  });

  test('探活正文没有 ok:true：不保存，并原样显示收到的内容', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ ok: false, error: '不是这个站' }))));
    const { apply } = renderEditor();

    setAddress('https://bad.example.com/');
    fireEvent.click(screen.getByTestId('server-address-editor-save'));

    await waitFor(() =>
      expect(screen.getByTestId('server-address-editor-notice')).toHaveTextContent('地址没有保存'),
    );
    expect(screen.getByTestId('server-address-editor-notice')).toHaveTextContent('不是这个站');
    expect(window.localStorage.getItem(API_BASE_KEY)).toBeNull();
    expect(apply).not.toHaveBeenCalled();
  });

  test('探活通过：去掉末尾斜杠写入 roco.apiBase，并按新地址生效', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(json({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);
    const { apply } = renderEditor();

    setAddress('  https://test.roco-toolbox.pages.dev///  ');
    fireEvent.click(screen.getByTestId('server-address-editor-save'));

    await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      'https://test.roco-toolbox.pages.dev/api/health',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(window.localStorage.getItem(API_BASE_KEY)).toBe('https://test.roco-toolbox.pages.dev');
    expect(screen.getByTestId('server-address-editor-notice')).toHaveTextContent('探活通过');
  });

  test('HTTP 非 2xx：不保存，并显示状态码', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ ok: true }, 502))));
    const { apply } = renderEditor();

    setAddress('https://down.example.com');
    fireEvent.click(screen.getByTestId('server-address-editor-save'));

    await waitFor(() =>
      expect(screen.getByTestId('server-address-editor-notice')).toHaveTextContent('HTTP 502'),
    );
    expect(window.localStorage.getItem(API_BASE_KEY)).toBeNull();
    expect(apply).not.toHaveBeenCalled();
  });

  test('恢复默认：删除 roco.apiBase 并重新加载', () => {
    window.localStorage.setItem(API_BASE_KEY, 'https://custom.example.com');
    const { apply } = renderEditor();

    fireEvent.click(screen.getByTestId('server-address-editor-reset'));

    expect(window.localStorage.getItem(API_BASE_KEY)).toBeNull();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('server-address-editor-notice')).toHaveTextContent('已恢复');
  });
});
