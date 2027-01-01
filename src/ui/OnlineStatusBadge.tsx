import { useEffect, useState } from 'react';
import {
  extractGameUid,
  ONLINE_STATUS_COST,
  OnlineStatusApiError,
  queryOnlineStatus,
  readLocalOnlineStatus,
  type OnlineStatusView,
} from '../api/onlineStatus';

export interface OnlineStatusBadgeProps {
  /** 目标游戏账号的数字 UID（或 `uid:<digits>`）；无有效数字 UID 时不渲染。 */
  uid?: string | null;
  /** 紧凑样式（用于卡片底部等空间较紧处）。 */
  compact?: boolean;
  className?: string;
  testId?: string;
}

function formatCheckedAgo(checkedAt: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - checkedAt) / 1000));
  if (diffSec < 60) return '刚刚';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}分钟前`;
  const hours = Math.floor(mins / 60);
  return `${hours}小时前`;
}

/**
 * 付费查游戏在线状态通用组件（2027-01-01）。
 *
 * - 绝不自动发请求；只有用户主动点击「查在线 · 5 积分」才调用后端；
 * - 命中本地/全站 10 分钟共享缓存时直接展示状态且免费；
 * - 实时查成功展示「● 在线 · N 分钟前」/「● 离线 · N 分钟前」，并轻提示「已扣 5 积分」；
 * - 上游失败、余额不足或未登录均给清晰提示（0 扣分）。
 */
export function OnlineStatusBadge({
  uid,
  compact = false,
  className = '',
  testId = 'online-status-badge',
}: OnlineStatusBadgeProps) {
  const normalizedUid = extractGameUid(uid);
  const [status, setStatus] = useState<OnlineStatusView | null>(() =>
    normalizedUid ? readLocalOnlineStatus(normalizedUid) : null,
  );
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setStatus(normalizedUid ? readLocalOnlineStatus(normalizedUid) : null);
    setLoading(false);
    setNotice('');
    setError('');
  }, [normalizedUid]);

  if (!normalizedUid) return null;

  const handleQuery = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const result = await queryOnlineStatus(normalizedUid);
      setStatus(result.status);
      if (result.cached) {
        setNotice('命中缓存，本次免费');
      } else if (result.charged > 0) {
        setNotice(`已扣 ${result.charged} 积分`);
      } else {
        setNotice('已刷新在线状态');
      }
    } catch (err) {
      if (err instanceof OnlineStatusApiError) {
        if (err.code === 'UNAUTHENTICATED') {
          setError('请先登录后查询');
        } else if (err.code === 'insufficient_points') {
          setError(`积分不足，需要 ${err.required ?? ONLINE_STATUS_COST} 积分`);
        } else {
          setError(err.message || '查询失败，未扣积分');
        }
      } else {
        setError('查询失败，未扣积分');
      }
    } finally {
      setLoading(false);
    }
  };

  // 2027-01-01：不再只靠一个小灰点，按钮与结果都带完整文字，紧凑位也保证可读。
  const sizeClass = compact
    ? 'min-h-7 px-2.5 py-1 text-[11px]'
    : 'min-h-8 px-3 py-1 text-[12px]';

  return (
    <span
      className={`inline-flex flex-wrap items-center gap-x-2 gap-y-1 align-middle ${className}`.trim()}
      data-testid={testId}
      data-uid={normalizedUid}
    >
      {status ? (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${sizeClass} ${
            status.online
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-slate-200 bg-slate-100 text-slate-600'
          }`}
          data-testid={`${testId}-result`}
        >
          <span
            aria-hidden="true"
            className={`text-[13px] leading-none ${status.online ? 'text-emerald-500' : 'text-slate-400'}`}
          >
            ●
          </span>
          {' '}
          <span>
            {status.online ? (status.statusText || '在线') : '离线'}
            {' · '}
            {formatCheckedAgo(status.checkedAt)}
          </span>
        </span>
      ) : (
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleQuery()}
          data-testid={`${testId}-btn`}
          className={`inline-flex items-center justify-center gap-1 rounded-full border border-emerald-600 bg-emerald-600 font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 ${sizeClass}`}
        >
          {loading ? '查询中…' : `查在线 · ${ONLINE_STATUS_COST} 积分`}
        </button>
      )}
      {notice ? (
        <span
          className="text-[11px] font-medium text-emerald-700"
          role="status"
          data-testid={`${testId}-notice`}
        >
          {notice}
        </span>
      ) : null}
      {error ? (
        <span
          className="text-[11px] font-medium text-rose-600"
          role="alert"
          data-testid={`${testId}-error`}
        >
          {error}
        </span>
      ) : null}
    </span>
  );
}
