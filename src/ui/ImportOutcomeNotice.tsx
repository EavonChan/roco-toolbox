import { useEffect, useState } from 'react';
import { completeCollectionDemand } from '../api/collectionGroups';
import { useImportOutcome, updateImportOutcome } from './importOutcomeStore';
import { saveLastGroupId } from './collectionGroupStore';
import { setGroupList } from './listViewStore';
import { Button } from './primitives/Button';
import { StateNotice } from './primitives/StateNotice';

export interface ImportOutcomeNoticeProps {
  /** 去小组查看是否需要发布（没有小组入口时只展示文字） */
  onOpenGroups?: () => void;
  /** 去身份卡里开同步 / 处理云端更新（没有登录入口时只展示文字） */
  onOpenSync?: () => void;
}

/**
 * 导入结果的一行提示（2026-11-29 Phase 1.5，原型 `identity-notice`）。
 *
 * 原型是一行 11px 细提示（`.notice`：accent-soft 底 + accent-line 描边 + 6px/8px 内边距），
 * 挂在身份卡里。文案只讲事实 + 给动作，不写「为什么不会更新」这类免责句。
 * 待结单提醒（`import-outcome-claims`）是另一块带操作的内容，保持原样。
 */
type NoticeTone = 'success' | 'warn' | 'error' | 'info';

const TONE_CLASS: Record<NoticeTone, string> = {
  success: 'border border-accent-line bg-accent-soft text-accent-strong',
  warn: 'border border-warn-line bg-warn-soft text-warn',
  error: 'border border-danger-line bg-danger-soft text-danger',
  info: 'border border-line bg-surface-sunken text-ink-soft',
};

const LINE =
  'flex items-center gap-s2 rounded-tile px-s2 py-1.5 text-meta leading-snug';

function NoticeLine({
  tone,
  text,
  action,
  testId,
}: {
  tone: NoticeTone;
  text: string;
  action?: { label: string; onClick: () => void; testId?: string };
  testId?: string;
}) {
  return (
    <div className={`${LINE} ${TONE_CLASS[tone]}`} data-testid={testId}>
      <span className="min-w-0 flex-1">{text}</span>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          data-testid={action.testId}
          className="shrink-0 rounded-sm px-1 py-0.5 text-meta font-semibold underline-offset-2 transition-colors hover:underline active:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

/**
 * 导入的三个阶段分别反馈（2026-10-24）：本机 / 私有云 / 小组。
 *
 * 小组永远是 `unverified`：私有同步不会改小组资源，所以这里只写「小组未更新」这个事实，
 * 并给「去小组查看」的动作；不解释原因（用户明确要求去掉免责腔）。
 */
export function ImportOutcomeNotice({
  onOpenGroups,
  onOpenSync,
}: ImportOutcomeNoticeProps = {}) {
  const outcome = useImportOutcome();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  // 新的一次导入开始后，上一次的结单结果提示不能继续挂着
  useEffect(() => {
    setMessage('');
    setError('');
    setBusy(false);
  }, [outcome.operationId]);
  if (outcome.local === 'idle') return null;

  const local: { tone: NoticeTone; text: string } =
    outcome.local === 'importing'
      ? { tone: 'info', text: '正在保存到本机' }
      : outcome.local === 'failed'
        ? {
            tone: 'error',
            text: `导入失败${outcome.message ? ` · ${outcome.message}` : ''}`,
          }
        : {
            // 成功态只报事实（2026-11-29 用户要求）：不再拼文件名或解析过程说明。
            tone: 'success',
            text: '已保存到本机',
          };
  const cloud = {
    'not-enabled': { tone: 'info' as NoticeTone, text: '未开启私有同步', action: '去开启' },
    syncing: { tone: 'info' as NoticeTone, text: '正在同步私有云', action: null },
    synced: { tone: 'success' as NoticeTone, text: '私有云已同步', action: null },
    failed: { tone: 'warn' as NoticeTone, text: '私有云同步失败', action: '去处理' },
    conflict: { tone: 'warn' as NoticeTone, text: '云端有更新', action: '去处理' },
  }[outcome.cloud];
  const totalClaims = outcome.claims.reduce((sum, claim) => sum + claim.count, 0);
  const claimers = [...new Set(outcome.claims.flatMap((claim) => claim.claimers))];
  const primaryClaim = outcome.claims[0];
  const claimTitle =
    claimers.length > 0
      ? `${claimers.join('、')}接了你 ${totalClaims} 单，可以结单了`
      : `${totalClaims} 单已经有人接了，可以结单了`;
  const openClaimCenter = () => {
    if (!primaryClaim) return;
    saveLastGroupId(primaryClaim.accountId, 'mother', primaryClaim.groupId);
    setGroupList(primaryClaim.accountId, primaryClaim.groupId, {
      view: 'mine',
      query: '',
      memberFilter: '',
    });
    onOpenGroups?.();
  };
  const allItems = outcome.claims.flatMap((claim) =>
    claim.items.map((item) => ({ ...item, groupId: claim.groupId, accountId: claim.accountId })),
  );
  const groupNames = [...new Set(outcome.claims.map((claim) => claim.groupName || '小组'))];
  const visibleItems = allItems.slice(0, 5);
  const completeAll = async () => {
    if (busy || allItems.length === 0) return;
    setBusy(true);
    setMessage('');
    setError('');
    let completed = 0;
    const remaining: typeof outcome.claims = [];
    for (const claim of outcome.claims) {
      const kept: typeof claim.items = [];
      for (const item of claim.items) {
        try {
          await completeCollectionDemand(claim.groupId, {
            demanderAccountId: claim.accountId,
            eggGameId: item.eggGameId,
            nature: item.nature,
            gender: item.gender,
            body: item.body,
            voice: item.voice,
            version: item.version,
          });
          completed += 1;
        } catch {
          kept.push(item);
        }
      }
      if (kept.length > 0) {
        remaining.push({
          ...claim,
          items: kept,
          count: kept.length,
          claimers: [...new Set(kept.map((item) => item.claimerName))],
        });
      }
    }
    updateImportOutcome(outcome.operationId, { claims: remaining });
    if (completed > 0) setMessage(`已结单 ${completed} 单，对方已记上一笔`);
    if (remaining.length > 0) {
      setError(
        `还有 ${remaining.reduce((sum, claim) => sum + claim.count, 0)} 单没结成功，去需求中心再试`,
      );
    }
    setBusy(false);
  };

  return (
    <div className="mt-s2 space-y-s1" data-testid="import-outcome">
      <NoticeLine tone={local.tone} text={local.text} testId="import-outcome-local" />
      <NoticeLine
        tone={cloud.tone}
        text={cloud.text}
        action={
          cloud.action && onOpenSync
            ? { label: cloud.action, onClick: onOpenSync, testId: 'import-outcome-sync' }
            : undefined
        }
      />
      <NoticeLine
        tone={outcome.group === 'updated' ? 'success' : 'info'}
        text={
          outcome.group === 'updated'
            ? `已更新 ${outcome.groupCount} 个小组`
            : '小组未更新'
        }
        testId="import-outcome-group"
        action={
          onOpenGroups && outcome.group !== 'updated'
            ? {
                label: '去小组查看',
                onClick: onOpenGroups,
                testId: 'import-outcome-open-groups',
              }
            : undefined
        }
      />
      {outcome.local === 'saved' && totalClaims > 0 ? (
        <div
          className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-800"
          data-testid="import-outcome-claims"
        >
          <p className="text-sm font-medium">{claimTitle}</p>
          <p className="mt-0.5 text-xs opacity-90">
            {outcome.claims.length === 1
              ? `在「${primaryClaim?.groupName ?? '小组'}」里，`
              : `分别在「${groupNames.join('」「')}」里，`}
            确认完成后对方会多一笔「已结单」，大家都更愿意接着换蛋。
          </p>
          <ul className="mt-1.5 space-y-0.5 text-xs">
            {visibleItems.map((item) => (
              <li
                key={`${item.accountId}:${item.groupId}:${item.claimerAccountId}:${item.eggGameId}:${item.nature}:${item.gender}:${item.body}:${item.voice}`}
                className="flex items-center justify-between gap-2"
              >
                <span className="min-w-0 flex-1 truncate">
                  {item.eggName}
                  {item.nature ? ` · ${item.nature}` : ' · 不挑性格'}
                  {` · ${item.gender || '性别不挑'} · ${item.body || '体型不限'} · ${
                    item.voice || '声音不限'
                  }`}
                </span>
                <span className="shrink-0 opacity-80">{item.claimerName} 接的</span>
              </li>
            ))}
            {allItems.length > visibleItems.length ? (
              <li className="opacity-80">还有 {allItems.length - visibleItems.length} 单…</li>
            ) : null}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              busy={busy}
              onClick={() => void completeAll()}
              data-testid="import-outcome-complete-all"
            >
              一键结单 {totalClaims} 单
            </Button>
            {onOpenGroups ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={openClaimCenter}
                data-testid="import-outcome-open-claims"
              >
                {outcome.claims.length > 1
                  ? `去需求中心（${primaryClaim?.groupName ?? '第 1 个组'}）`
                  : '去需求中心'}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {message ? (
        <StateNotice kind="success" title={message} testId="import-outcome-claims-done" />
      ) : null}
      {error ? (
        <StateNotice kind="error" title={error} testId="import-outcome-claims-error" />
      ) : null}
    </div>
  );
}
