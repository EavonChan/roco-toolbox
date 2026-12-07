import { useState } from 'react';
import {
  clearStoredApiBase,
  envApiBase,
  normalizeApiBase,
  setStoredApiBase,
  storedApiBase,
} from '../../../api/analytics';
import { Button } from '../../primitives/Button';
import { ModalSurface } from '../../primitives/ModalSurface';

const HEALTH_TIMEOUT_MS = 5_000;
const BODY_PREVIEW_CHARS = 80;

type Notice = { kind: 'ok' | 'error'; text: string };

export interface HealthResult {
  ok: boolean;
  message: string;
}

/** 探活回执只展示一小段，避免把整页 HTML 塞进弹层。 */
export function previewBody(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (!compact) return '（空）';
  return compact.length > BODY_PREVIEW_CHARS ? `${compact.slice(0, BODY_PREVIEW_CHARS)}…` : compact;
}

/**
 * 浏览器里的探活（测试构建设置行用）：`GET {base}/api/health`，正文必须是 `{"ok":true}`。
 *
 * 与壳内 `ServerAddressPanel` 的严谨做法一致：只有探活通过才保存，失败把原因原样交给用户，
 * 避免把客户端指到一个白屏 / 错误 API 的站点上。
 */
export async function probeApiHealth(
  base: string,
  timeoutMs = HEALTH_TIMEOUT_MS,
): Promise<HealthResult> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;
  try {
    const response = await fetch(`${base}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    const text = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        message: `探活失败：${base}/api/health 返回 HTTP ${response.status}（收到：${previewBody(text)}），地址没有保存。`,
      };
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    if (!body || typeof body !== 'object' || (body as { ok?: unknown }).ok !== true) {
      return {
        ok: false,
        message: `探活失败：${base}/api/health 返回的不是 {"ok":true}（收到：${previewBody(text)}），地址没有保存。`,
      };
    }
    return { ok: true, message: `探活通过，已保存 ${base}，正在重新加载。` };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === 'AbortError'
        ? '请求超时'
        : error instanceof Error
          ? error.message
          : String(error);
    return {
      ok: false,
      message: `探活失败：${base}/api/health 请求出错（${reason}），地址没有保存。`,
    };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export interface ServerAddressEditorProps {
  open: boolean;
  onClose: () => void;
  /** 保存 / 恢复默认后如何让新地址生效；默认重载页面，测试可注入。 */
  apply?: () => void;
}

/**
 * 测试构建里的「服务器地址」编辑器（2026-12-07）。
 *
 * 只在 `VITE_ANNOTATOR === '1'` 的构建里由设置行打开；入口本身在 `SettingsSection` 门控。
 * 打开时只读当前值，不探活；点「保存并重载」才 `GET /api/health`，通过后写 `roco.apiBase`。
 */
export function ServerAddressEditor({ open, onClose, apply = () => window.location.reload() }: ServerAddressEditorProps) {
  const [value, setValue] = useState(() => storedApiBase() || envApiBase());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const defaultBase = envApiBase();
  const currentBase = storedApiBase() || defaultBase || '同源（相对路径 /api）';

  const save = async () => {
    const normalized = normalizeApiBase(value);
    if (!normalized) {
      setNotice({ kind: 'error', text: '地址不能为空。' });
      return;
    }
    if (!/^https:\/\//i.test(normalized)) {
      setNotice({ kind: 'error', text: '只支持 https 地址（http 和 IP 直连都不收）。' });
      return;
    }
    setBusy(true);
    setNotice(null);
    const result = await probeApiHealth(normalized);
    setBusy(false);
    setNotice({ kind: result.ok ? 'ok' : 'error', text: result.message });
    if (!result.ok) return;
    setStoredApiBase(normalized);
    apply();
  };

  const reset = () => {
    clearStoredApiBase();
    setNotice({
      kind: 'ok',
      text: defaultBase
        ? `已恢复默认地址 ${defaultBase}，正在重新加载。`
        : '已恢复同源地址（/api），正在重新加载。',
    });
    apply();
  };

  return (
    <ModalSurface
      open={open}
      title="服务器地址"
      onClose={onClose}
      testId="server-address-editor"
      closeTestId="server-address-editor-close"
      footer={
        <div className="flex justify-end gap-s2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={reset}
            data-testid="server-address-editor-reset"
          >
            恢复默认
          </Button>
          <Button busy={busy} onClick={() => void save()} data-testid="server-address-editor-save">
            保存并重载
          </Button>
        </div>
      }
    >
      <div className="space-y-s3 p-s4 text-body text-ink" data-testid="server-address-editor-body">
        <p className="text-meta text-ink-muted">仅限测试构建：填错等于把接口请求发到该站点。</p>
        <p className="text-meta text-ink-muted">
          换站等于换身份：账号和采集数据按站点分别保存，切换后要在新站点重新登录。
        </p>

        <dl className="space-y-s1 text-meta">
          <div className="flex gap-s2">
            <dt className="shrink-0 text-ink-faint">当前：</dt>
            <dd className="break-all text-ink" data-testid="server-address-editor-current">
              {currentBase}
            </dd>
          </div>
          <div className="flex gap-s2">
            <dt className="shrink-0 text-ink-faint">构建默认：</dt>
            <dd className="break-all text-ink-muted" data-testid="server-address-editor-default">
              {defaultBase || '同源（相对路径 /api）'}
            </dd>
          </div>
        </dl>

        <label className="block text-meta text-ink-muted" htmlFor="server-address-editor-input">
          API 地址
        </label>
        <input
          id="server-address-editor-input"
          className="w-full rounded-lg border border-line px-s3 py-s2 text-body text-ink"
          data-testid="server-address-editor-input"
          value={value}
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="https://test.roco-toolbox.pages.dev"
          onChange={(event) => setValue(event.target.value)}
        />

        {notice ? (
          <p
            className={`break-all text-meta ${
              notice.kind === 'ok' ? 'text-emerald-700' : 'text-danger'
            }`}
            data-testid="server-address-editor-notice"
          >
            {notice.text}
          </p>
        ) : null}
      </div>
    </ModalSurface>
  );
}
