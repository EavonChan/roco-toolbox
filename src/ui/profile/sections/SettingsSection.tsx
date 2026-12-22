import { useState } from 'react';
import { analyticsEnabled, setAnalyticsEnabled, storedApiBase } from '../../../api/analytics';
import { isDiagnosticExportHost, shareLatestCapture } from '../../../collector/diagnosticCaptureExport';
import { clearLocalData } from '../../clearLocalData';
import { ImportPanel } from '../../ImportPanel';
import { Button } from '../../primitives/Button';
import { ModalSurface } from '../../primitives/ModalSurface';
import { readPageTurnMode, setPageTurnMode, type PageTurnMode } from '../../scrollPageTurnPreference';
import {
  MATERIALS,
  MOTIONS,
  THEMES,
  effectiveMotion,
  getMaterial,
  getMotion,
  getTheme,
  materialName,
  motionName,
  setMaterial,
  setMotion,
  setTheme,
  themeName,
  themeSurface,
  type MaterialId,
  type MotionId,
  type ThemeId,
} from '../../theme/themeStore';
import { useLandscape } from '../../useWideLandscape';
import type { SectionProps } from '../types';
import { ServerAddressEditor } from './ServerAddressEditor';

/** 翻页效果三选一（2026-12-22）：放进「动效」弹窗，位于完整/轻柔/关闭三档下方。 */
const PAGE_TURN_OPTIONS: ReadonlyArray<{ id: PageTurnMode; name: string; desc: string }> = [
  { id: 'scroll', name: '滚动翻页', desc: '左右滑动翻页，卡片逐张翻转' },
  { id: 'blinds', name: '百叶切换', desc: '整页卡片像百叶一样逐条翻面' },
  { id: 'off', name: '关闭', desc: '用底部按钮直接翻页，不播翻页效果' },
];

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
  const [themeOpen, setThemeOpen] = useState(false);
  const [materialOpen, setMaterialOpen] = useState(false);
  const [motionOpen, setMotionOpen] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const landscape = useLandscape();
  const [theme, setThemeId] = useState<ThemeId>(() => getTheme());
  const [material, setMaterialId] = useState<MaterialId>(() => getMaterial());
  const [motion, setMotionId] = useState<MotionId>(() => getMotion());
  // 系统开启「减少动态效果」时，选「完整」会按「轻柔」生效（见 themeStore.effectiveMotion）
  const reduceOn = effectiveMotion('full') === 'soft';
  const [clearing, setClearing] = useState(false);
  const [analyticsOn, setAnalyticsOn] = useState(() => analyticsEnabled());
  const [pageTurnMode, setPageTurnModeState] = useState<PageTurnMode>(() => readPageTurnMode());
  const [exportingCapture, setExportingCapture] = useState(false);
  const [exportMessage, setExportMessage] = useState('');

  // 「服务器地址」只在测试构建（VITE_ANNOTATOR=1）出现：正式构建没有这个入口。
  const showServerAddress = import.meta.env.VITE_ANNOTATOR === '1';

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
        {/* 2026-12-07 真页面标注 4：外观画风移到设置第一行 */}
        <SettingsRow
          testId="profile-settings-theme"
          label="外观画风"
          value={themeName(theme)}
          onClick={() => setThemeOpen(true)}
        />
        {/* 2026-12-22 材质与动效：紧跟外观画风，各开一个弹层选档 */}
        <SettingsRow
          testId="profile-settings-material"
          label="材质"
          value={materialName(material)}
          onClick={() => setMaterialOpen(true)}
        />
        <SettingsRow
          testId="profile-settings-motion"
          label="动效"
          value={motionName(motion)}
          onClick={() => setMotionOpen(true)}
        />
        {showServerAddress ? (
          <SettingsRow
            testId="profile-settings-server"
            label="服务器地址"
            value={storedApiBase() ? '自定义' : '默认'}
            onClick={() => setServerOpen(true)}
          />
        ) : null}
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

      <ModalSurface
        open={themeOpen}
        title="外观画风"
        onClose={() => setThemeOpen(false)}
        testId="theme-dialog"
        closeTestId="theme-close"
      >
        <div className="p-s4" data-testid="theme-options">
          <p className="mb-s3 text-meta text-ink-muted">全站生效，选完立刻可见。</p>
          <div
            data-testid="theme-grid"
            className={`grid gap-2 ${landscape ? 'grid-cols-3' : 'grid-cols-2'}`}
          >
            {THEMES.map((option) => {
              const selected = option.id === theme;
              const surface = themeSurface(option.swatch[0]);
              return (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`theme-option-${option.id}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setTheme(option.id);
                    setThemeId(option.id);
                  }}
                  className={`relative flex aspect-[3/1] min-h-0 flex-col justify-center gap-0.5 overflow-hidden rounded-tile border text-left transition-colors ${
                    landscape ? 'px-[9px] py-1.5' : 'px-2.5 py-2'
                  }`}
                  style={{ backgroundColor: option.swatch[0], borderColor: surface.edge, color: surface.fg }}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 flex-none truncate text-[12.5px] font-semibold leading-tight">
                      {option.name}
                    </span>
                    <span aria-hidden className="flex flex-none gap-0.5">
                      {option.swatch.map((color) => (
                        <span
                          key={color}
                          className={`block rounded-[4px] border ${landscape ? 'h-[11px] w-[11px]' : 'h-[13px] w-[13px]'}`}
                          style={{ backgroundColor: color, borderColor: surface.edge }}
                        />
                      ))}
                    </span>
                  </span>
                  <span
                    className={`block truncate leading-tight ${landscape ? 'text-[9.5px]' : 'text-[10px]'}`}
                    style={{ color: surface.fgMuted }}
                  >
                    {option.desc}
                  </span>
                  {selected ? (
                    <span
                      aria-hidden
                      className="absolute bottom-2 right-2.5 h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: option.swatch[2] }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </ModalSurface>

      <ModalSurface
        open={materialOpen}
        title="材质"
        onClose={() => setMaterialOpen(false)}
        testId="material-dialog"
        closeTestId="material-close"
      >
        <div className="p-s4" data-testid="material-options">
          <p className="mb-s3 text-meta text-ink-muted">全站生效，选完立刻可见。</p>
          <div className="flex flex-col gap-2">
            {MATERIALS.map((option) => {
              const selected = option.id === material;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`material-option-${option.id}`}
                  data-selected={selected ? 'true' : 'false'}
                  aria-pressed={selected}
                  onClick={() => {
                    setMaterial(option.id);
                    setMaterialId(option.id);
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-s2 rounded-tile border px-s3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-accent-line bg-accent-soft text-accent-strong'
                      : 'border-line bg-surface text-ink active:bg-surface-sunken'
                  }`}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-body font-semibold leading-tight">{option.name}</span>
                    <span className="text-meta text-ink-muted">{option.desc}</span>
                  </span>
                  {selected ? (
                    <span aria-hidden className="shrink-0 text-meta font-semibold">
                      已选
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </ModalSurface>

      <ModalSurface
        open={motionOpen}
        title="动效"
        onClose={() => setMotionOpen(false)}
        testId="motion-dialog"
        closeTestId="motion-close"
      >
        <div className="p-s4" data-testid="motion-options">
          <p className="mb-s3 text-meta text-ink-muted">全站生效，选完立刻可见。</p>
          {reduceOn ? (
            <p
              data-testid="motion-reduce-note"
              className="mb-s3 rounded-tile border border-line-soft bg-surface-sunken px-s3 py-s2 text-meta text-ink-muted"
            >
              系统已开启「减少动态效果」：选「完整」时会按「轻柔」生效；选「关闭」保持关闭。
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            {MOTIONS.map((option) => {
              const selected = option.id === motion;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`motion-option-${option.id}`}
                  data-selected={selected ? 'true' : 'false'}
                  aria-pressed={selected}
                  onClick={() => {
                    setMotion(option.id);
                    setMotionId(option.id);
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-s2 rounded-tile border px-s3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-accent-line bg-accent-soft text-accent-strong'
                      : 'border-line bg-surface text-ink active:bg-surface-sunken'
                  }`}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-body font-semibold leading-tight">{option.name}</span>
                    <span className="text-meta text-ink-muted">{option.desc}</span>
                  </span>
                  {selected ? (
                    <span aria-hidden className="shrink-0 text-meta font-semibold">
                      已选
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* 翻页效果三选一（2026-12-22 用户确认）：滚动翻页 / 百叶切换 / 关闭。 */}
          <div className="mt-s4 border-t border-line-soft pt-s3" data-testid="page-turn-options">
            <p className="mb-s2 text-meta font-semibold text-ink">翻页效果</p>
            <div className="flex flex-col gap-2">
              {PAGE_TURN_OPTIONS.map((option) => {
                const selected = option.id === pageTurnMode;
                return (
                  <button
                    key={option.id}
                    type="button"
                    data-testid={`page-turn-option-${option.id}`}
                    data-selected={selected ? 'true' : 'false'}
                    aria-pressed={selected}
                    onClick={() => {
                      setPageTurnMode(option.id);
                      setPageTurnModeState(option.id);
                    }}
                    className={`flex min-h-[44px] w-full items-center gap-s2 rounded-tile border px-s3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-accent-line bg-accent-soft text-accent-strong'
                        : 'border-line bg-surface text-ink active:bg-surface-sunken'
                    }`}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-body font-semibold leading-tight">{option.name}</span>
                      <span className="text-meta text-ink-muted">{option.desc}</span>
                    </span>
                    {selected ? (
                      <span aria-hidden className="shrink-0 text-meta font-semibold">
                        已选
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ModalSurface>

      {showServerAddress && serverOpen ? (
        <ServerAddressEditor open onClose={() => setServerOpen(false)} />
      ) : null}
    </div>
  );
}
