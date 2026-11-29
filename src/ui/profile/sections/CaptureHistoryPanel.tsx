import { useState } from 'react';
import type { AccountSnapshot } from '../../../domain/parseBackup';
import { Button } from '../../primitives/Button';
import { Card } from '../../kit';
import { captureResultText, captureSizeText, formatCaptureStamp, type CaptureHistoryEntry } from '../../../collector/captureHistoryStore';
import { PanelCollapseButton } from './PanelCollapseButton';

/**
 * 采集历史（2026-11-29，「我的」页 Phase 1）。
 *
 * 挂在「采集 / 附近」这一行下方，整宽；顶部只写「只保留最近 10 条」这一句事实
 * （自动清理是内部规则，不写给用户看），每条一行，
 * 点开看这次采集的详情与三个操作。重新导入这次只做占位（页面给回调就跳过去，
 * 没给就留一句提示），不在这里真导入。
 */
export interface CaptureHistoryPanelProps {
  entries: readonly CaptureHistoryEntry[];
  /** 当前本机快照：补详情里的「角色 / 背包·蛋仓」 */
  snapshot: AccountSnapshot | null;
  onDelete: (id: string) => void;
  /** 标题行右侧的「收起」；不传就不画（组件单测直接渲染时用） */
  onCollapse?: () => void;
  /** 重新导入占位；页面传了才执行 */
  onReimport?: () => void;
  /** 看看板（跳到看板页） */
  onGoDashboard?: () => void;
  testId?: string;
}

const DetailRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex min-h-[26px] items-start gap-s2">
    <dt className="shrink-0 text-caption text-ink-muted">{label}</dt>
    <dd className="min-w-0 flex-1 truncate text-right text-caption text-ink-soft">{value}</dd>
  </div>
);

export function CaptureHistoryPanel({
  entries,
  snapshot,
  onDelete,
  onCollapse,
  onReimport,
  onGoDashboard,
  testId = 'profile-collection-history',
}: CaptureHistoryPanelProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const roleText = snapshot?.accountName || '—';
  const bagEggText = snapshot ? `${snapshot.pets.length} 只 / ${snapshot.eggs.length} 颗` : '—';

  return (
    <Card testId={testId}>
      <div className="flex items-center justify-between gap-s2">
        <h3 className="text-body font-semibold text-ink-strong">采集历史</h3>
        {onCollapse ? <PanelCollapseButton onClick={onCollapse} /> : null}
      </div>

      <p className="mt-s2 text-caption text-ink-muted">只保留最近 10 条</p>

      {entries.length === 0 ? (
        <p className="mt-s2 text-caption text-ink-muted">还没有记录</p>
      ) : (
        <ul className="mt-s2 divide-y divide-line">
          {entries.map((entry, index) => {
            const open = openId === entry.id;
            const fileText = `${entry.kind} · ${captureSizeText(entry.sizeMiB)}`;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  data-testid={`profile-history-row-${index}`}
                  aria-expanded={open}
                  onClick={() => {
                    setNotice(null);
                    setOpenId(open ? null : entry.id);
                  }}
                  className="flex min-h-10 w-full items-center gap-s2 py-s1 text-left transition-colors active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="shrink-0 text-caption tabular-nums text-ink-muted">
                    {formatCaptureStamp(entry.at)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-caption text-ink">
                    {captureResultText(entry)}
                  </span>
                  <span className="shrink-0 text-caption text-ink-muted">{fileText}</span>
                  <span aria-hidden className="shrink-0 text-caption text-ink-faint">
                    {open ? '⌄' : '›'}
                  </span>
                </button>

                {open ? (
                  <div
                    data-testid={`profile-history-detail-${index}`}
                    className="mb-s1 rounded-tile bg-surface-sunken p-s2"
                  >
                    <dl className="space-y-1">
                      <DetailRow label="角色" value={roleText} />
                      <DetailRow label="背包 · 蛋仓" value={bagEggText} />
                      <DetailRow label="文件" value={fileText} />
                      <DetailRow label="结果" value={captureResultText(entry)} />
                    </dl>
                    <div className="mt-s2 flex gap-s1">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        data-testid={`profile-history-reimport-${index}`}
                        onClick={() => {
                          if (onReimport) {
                            onReimport();
                            return;
                          }
                          setNotice('重新导入：这次采集的原包已不在本机，重新采集一次即可');
                        }}
                      >
                        重新导入
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        data-testid={`profile-history-board-${index}`}
                        onClick={() => {
                          if (onGoDashboard) {
                            onGoDashboard();
                            return;
                          }
                          setNotice('看板在底部页签里');
                        }}
                      >
                        看看板
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        className="flex-1"
                        data-testid={`profile-history-delete-${index}`}
                        onClick={() => {
                          setNotice(null);
                          setOpenId(null);
                          onDelete(entry.id);
                        }}
                      >
                        删除
                      </Button>
                    </div>
                    {notice ? (
                      <p role="status" className="mt-s1 text-caption text-ink-muted">
                        {notice}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
