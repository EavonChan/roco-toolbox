import { useEffect, useMemo, useState } from 'react';
import rawChecklist from '../../data/acceptanceChecklist.json';
import './AcceptancePanel.css';

export type AcceptancePage = 'profile' | 'home' | 'dashboard' | 'collection' | 'groups';

export interface AcceptanceNav {
  page: AcceptancePage;
  collectionTab?: 'pokedex' | 'pets';
  groupsView?: 'market' | 'shelf' | 'eggs';
}

export interface AcceptanceChecklistItem {
  id: string;
  group: string;
  title: string;
  lookFor: string;
  nav: AcceptanceNav;
}

interface AcceptanceChecklist {
  version: string;
  items: AcceptanceChecklistItem[];
}

export type AcceptanceStatus = 'pass' | 'issue';

export interface AcceptanceMark {
  status: AcceptanceStatus;
  note?: string;
}

export type AcceptanceMarks = Record<string, AcceptanceMark>;

export interface AcceptancePanelProps {
  onNavigate?: (nav: AcceptanceNav) => void;
}

const checklist = rawChecklist as AcceptanceChecklist;

export function acceptanceStorageKey(version: string = checklist.version): string {
  return `roco.acceptance.${version}`;
}

function readMarks(version: string): AcceptanceMarks {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(acceptanceStorageKey(version));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const source = parsed as Record<string, unknown>;
    const out: AcceptanceMarks = {};
    for (const item of checklist.items) {
      const value = source[item.id];
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const status = (value as { status?: unknown }).status;
      if (status !== 'pass' && status !== 'issue') continue;
      const note = (value as { note?: unknown }).note;
      out[item.id] =
        typeof note === 'string' ? { status, note } : { status };
    }
    return out;
  } catch {
    return {};
  }
}

function countMarks(items: readonly AcceptanceChecklistItem[], marks: AcceptanceMarks) {
  let pass = 0;
  let issue = 0;
  for (const item of items) {
    const status = marks[item.id]?.status;
    if (status === 'pass') pass += 1;
    else if (status === 'issue') issue += 1;
  }
  return { pass, issue, done: pass + issue, total: items.length };
}

export function buildAcceptanceReport(
  items: readonly AcceptanceChecklistItem[],
  marks: AcceptanceMarks,
  version: string = checklist.version,
): string {
  const { pass, issue, total } = countMarks(items, marks);
  const lines: string[] = [
    `# 验收清单 ${version}`,
    '',
    `通过 ${pass} / 问题 ${issue} / 共 ${total}`,
  ];
  const groups = new Map<string, AcceptanceChecklistItem[]>();
  for (const item of items) {
    const list = groups.get(item.group);
    if (list) list.push(item);
    else groups.set(item.group, [item]);
  }
  for (const [group, groupItems] of groups) {
    lines.push('', `## ${group}`);
    for (const item of groupItems) {
      const mark = marks[item.id];
      if (mark?.status === 'pass') {
        lines.push(`- [x] ${item.title}`);
      } else if (mark?.status === 'issue') {
        const note = mark.note?.trim();
        lines.push(`- [ ] ${item.title} — 有问题${note ? `：${note}` : ''}`);
      } else {
        lines.push(`- [ ] ${item.title} — 待验收`);
      }
    }
  }
  return lines.join('\n');
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 权限或非安全上下文：走下面的兜底
  }
  try {
    if (typeof document === 'undefined') return false;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export default function AcceptancePanel({ onNavigate }: AcceptancePanelProps) {
  const [open, setOpen] = useState(false);
  const [marks, setMarks] = useState<AcceptanceMarks>(() => readMarks(checklist.version));
  const [copied, setCopied] = useState(false);
  const stats = useMemo(() => countMarks(checklist.items, marks), [marks]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        acceptanceStorageKey(checklist.version),
        JSON.stringify(marks),
      );
    } catch {
      // 隐私模式 / 配额满：本次照常记录，只是不持久化
    }
  }, [marks]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const groups = useMemo(() => {
    const map = new Map<string, AcceptanceChecklistItem[]>();
    for (const item of checklist.items) {
      const list = map.get(item.group);
      if (list) list.push(item);
      else map.set(item.group, [item]);
    }
    return [...map.entries()];
  }, []);

  const markPass = (id: string) => {
    setMarks((current) => {
      const next = { ...current };
      if (current[id]?.status === 'pass') delete next[id];
      else next[id] = { status: 'pass' };
      return next;
    });
  };

  const markIssue = (id: string) => {
    setMarks((current) => {
      const next = { ...current };
      if (current[id]?.status === 'issue') delete next[id];
      else next[id] = { status: 'issue', note: current[id]?.note ?? '' };
      return next;
    });
  };

  const setNote = (id: string, note: string) => {
    setMarks((current) => {
      if (current[id]?.status !== 'issue') return current;
      return { ...current, [id]: { status: 'issue', note } };
    });
  };

  const handleCopy = async () => {
    const text = buildAcceptanceReport(checklist.items, marks, checklist.version);
    const ok = await copyText(text);
    if (ok) setCopied(true);
  };

  const handleReset = () => {
    setMarks({});
    setCopied(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        className="acceptance-capsule"
        data-testid="acceptance-capsule"
        aria-expanded={false}
        onClick={() => setOpen(true)}
      >
        ✓ 验收 {stats.done}/{stats.total}
      </button>
    );
  }

  return (
    <div
      className="acceptance-panel"
      role="dialog"
      aria-label="验收清单"
      data-testid="acceptance-panel"
    >
      <div className="acceptance-head">
        <div className="acceptance-head-row">
          <strong>验收 {stats.done}/{stats.total}</strong>
          <button
            type="button"
            className="acceptance-collapse"
            data-testid="acceptance-collapse"
            onClick={() => setOpen(false)}
          >
            收起
          </button>
        </div>
        <div
          className="acceptance-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={stats.total}
          aria-valuenow={stats.done}
          data-testid="acceptance-progress"
        >
          <span
            className="acceptance-progress-bar"
            style={{ width: `${stats.total ? (stats.done / stats.total) * 100 : 0}%` }}
          />
        </div>
        <p className="acceptance-stats">
          通过 {stats.pass} / 问题 {stats.issue} / 共 {stats.total}
        </p>
      </div>

      <div className="acceptance-list">
        {groups.map(([group, items]) => (
          <section key={group} className="acceptance-group">
            <h3>{group}</h3>
            {items.map((item) => {
              const mark = marks[item.id];
              return (
                <article
                  key={item.id}
                  className="acceptance-item"
                  data-testid={`acceptance-item-${item.id}`}
                  data-status={mark?.status ?? 'pending'}
                >
                  <p className="acceptance-item-title">{item.title}</p>
                  <p className="acceptance-item-look">{item.lookFor}</p>
                  <div className="acceptance-actions">
                    <button
                      type="button"
                      className="acceptance-btn acceptance-btn-go"
                      data-testid={`acceptance-go-${item.id}`}
                      onClick={() => onNavigate?.(item.nav)}
                    >
                      直达
                    </button>
                    <button
                      type="button"
                      className="acceptance-btn"
                      aria-pressed={mark?.status === 'pass'}
                      data-testid={`acceptance-pass-${item.id}`}
                      onClick={() => markPass(item.id)}
                    >
                      通过
                    </button>
                    <button
                      type="button"
                      className="acceptance-btn"
                      aria-pressed={mark?.status === 'issue'}
                      data-testid={`acceptance-issue-${item.id}`}
                      onClick={() => markIssue(item.id)}
                    >
                      有问题
                    </button>
                  </div>
                  {mark?.status === 'issue' ? (
                    <input
                      type="text"
                      className="acceptance-note"
                      data-testid={`acceptance-note-${item.id}`}
                      aria-label={`${item.title} 备注`}
                      placeholder="备注"
                      value={mark.note ?? ''}
                      onChange={(event) => setNote(item.id, event.target.value)}
                    />
                  ) : null}
                </article>
              );
            })}
          </section>
        ))}
      </div>

      <div className="acceptance-foot">
        <button
          type="button"
          className="acceptance-btn acceptance-btn-primary"
          data-testid="acceptance-copy"
          onClick={() => void handleCopy()}
        >
          {copied ? '已复制' : '复制报告'}
        </button>
        <button
          type="button"
          className="acceptance-btn"
          data-testid="acceptance-reset"
          onClick={handleReset}
        >
          重置
        </button>
      </div>
    </div>
  );
}
