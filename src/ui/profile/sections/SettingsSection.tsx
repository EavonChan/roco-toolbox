import { useState } from 'react';
import { analyticsEnabled, setAnalyticsEnabled } from '../../../api/analytics';
import { isDiagnosticExportHost, shareLatestCapture } from '../../../collector/diagnosticCaptureExport';
import { clearLocalData } from '../../clearLocalData';
import { ImportPanel } from '../../ImportPanel';
import { Button } from '../../primitives/Button';
import { ModalSurface } from '../../primitives/ModalSurface';
import type { SectionProps } from '../types';

/**
 * 更多与设置（2026-11-28 重排；2026-11-29 Phase 1.5 按原型对齐）。
 *
 * 原型 `我的页-仿真v2` 的 `rows` 是**一张无标题的列表卡**、4 行单行条目：
 *   新手引导 / 重看一遍 ›；导出 / 数据来源 · 设置 ›；使用统计 · 已开启；清空本机数据 · 不可撤销 ›（红字）。
 * 所以这里不再画分组标题，也不再给「使用统计」加一行说明（原型没有）；
 * 导出与来源仍收进同一行的弹层，「使用统计」是隐私开关，直接在行内关。
 *
 * Phase 1 删掉「我的身份」与「附近精灵」两行：身份在首屏身份卡、附近在采集/附近卡片上。
 */
function SettingsRow({
  testId,
  label,
  value,
  onClick,
  danger = false,
}: {
  testId: string;
  label: string;
  value?: string;
  onClick?: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      data-testid={testId}
      className={`flex min-h-[44px] w-full items-center gap-s2 border-t border-line-soft text-left text-body transition-colors first:border-t-0 active:bg-surface-sunken disabled:active:bg-transparent ${
        danger ? 'text-danger' : 'text-ink'
      }`}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value ? <span className="shrink-0 text-meta text-ink-muted">{value}</span> : null}
      <span aria-hidden className="shrink-0 text-ink-faint">
        ›
      </span>
    </button>
  );
}

export function SettingsSection({ ctx, hostname }: SectionProps & { hostname?: string }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [analyticsOn, setAnalyticsOn] = useState(() => analyticsEnabled());
  const [exportingCapture, setExportingCapture] = useState(false);
  const [exportMessage, setExportMessage] = useState('');

  // 诊断出口只在测试站出现（正式站 / 桌面壳 hostname 不含 test.）；hostname 可注入，方便单测两种站点。
  const showCaptureExport = isDiagnosticExportHost(
    hostname ?? (typeof window === 'undefined' ? '' : window.location.hostname),
  );

  const exportLatestCapture = async () => {
    setExportingCapture(true);
    setExportMessage('');
    try {
      const result = await shareLatestCapture();
      setExportMessage(result.message);
    } finally {
      setExportingCapture(false);
    }
  };

  const confirmClear = async () => {
    setClearing(true);
    try {
      await clearLocalData();
    } finally {
      setClearing(false);
      setClearOpen(false);
    }
  };

  return (
    <div data-section="settings" className="space-y-s3">
      <div
        data-testid="profile-settings-list"
        data-tour="profile-settings-list"
        className="rounded-card border border-line bg-surface px-s3 shadow-card"
      >
        <SettingsRow testId="profile-guide" label="新手引导" value="重看一遍" onClick={ctx.onStartTour} />
        <SettingsRow
          testId="profile-settings-more"
          label="导出 / 数据来源"
          value="设置"
          onClick={() => setSettingsOpen(true)}
        />
        {/* 匿名统计（2026-11-28 CLEAN2）：从导入面板移进设置，保留随时关闭的入口。
            原型里这一行只有「使用统计 · 已开启」一个事实，所以开关按条目右侧的文字做。 */}
        <div
          className="flex min-h-[44px] items-center gap-s2 border-t border-line-soft"
          data-testid="settings-analytics"
        >
          <span className="min-w-0 flex-1 truncate text-body text-ink">使用统计</span>
          <button
            type="button"
            role="switch"
            aria-checked={analyticsOn}
            aria-label="使用统计"
            data-testid="analytics-toggle"
            onClick={() => {
              const next = !analyticsOn;
              setAnalyticsEnabled(next);
              setAnalyticsOn(next);
            }}
            className="shrink-0 rounded-sm text-meta text-ink-muted transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {analyticsOn ? '已开启' : '已关闭'}
          </button>
        </div>
        <SettingsRow
          testId="profile-settings-clear"
          label="清空本机数据"
          value="不可撤销"
          danger
          onClick={() => setClearOpen(true)}
        />
      </div>

      {showCaptureExport ? (
        <div
          data-testid="diagnostic-capture-export"
          className="rounded-card border border-dashed border-line bg-surface px-s3 py-s2 shadow-card"
        >
          <div className="flex items-center justify-between gap-s2">
            <div className="min-w-0">
              <p className="text-body text-ink">导出最近一次采集原包</p>
              <p className="text-meta text-ink-muted">诊断 · 仅测试站</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              busy={exportingCapture}
              onClick={() => void exportLatestCapture()}
              data-testid="diagnostic-export-capture"
            >
              导出
            </Button>
          </div>
          {exportMessage ? (
            <p className="mt-s1 break-all text-meta text-ink-muted" data-testid="diagnostic-export-message">{exportMessage}</p>
          ) : null}
        </div>
      ) : null}

      <ModalSurface
        open={settingsOpen}
        title="导出与数据来源"
        onClose={() => setSettingsOpen(false)}
        testId="profile-settings-dialog"
        closeTestId="profile-settings-close"
      >
        <div className="p-s4">
          <ImportPanel />
        </div>
      </ModalSurface>

      <ModalSurface
        open={clearOpen}
        title="清空本机数据"
        onClose={() => {
          if (!clearing) setClearOpen(false);
        }}
        testId="clear-local-dialog"
        closeTestId="clear-local-close"
        footer={
          <div className="flex justify-end gap-s2">
            <Button
              variant="secondary"
              disabled={clearing}
              onClick={() => setClearOpen(false)}
              data-testid="clear-local-cancel"
            >
              取消
            </Button>
            <Button
              variant="danger"
              busy={clearing}
              onClick={() => void confirmClear()}
              data-testid="clear-local-confirm"
            >
              确认清空
            </Button>
          </div>
        }
      >
        <div className="space-y-s3 p-s4 text-body text-ink" data-testid="clear-local-body">
          <p>
            清空本机的账号快照，以及由它派生的筛选、计划、「已换到」、本次新增等缓存。
          </p>
          <p>
            云端那份还在：重新登录同一账号，点身份卡上的「同步 · 立即同步」就能拉回来。
            <strong className="font-semibold"> 不想丢数据，请先同步一次。</strong>
          </p>
          <p className="rounded-tile border border-rose-200 bg-rose-50 px-s3 py-s2 text-rose-700">
            此操作不可撤销。
          </p>
        </div>
      </ModalSurface>
    </div>
  );
}
