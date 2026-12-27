import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import type { AccountSnapshot } from '../../domain/parseBackup';
import {
  beijingDateTime,
  beijingToIso,
  listWildShinyCandidates,
  mergeRareEvents,
  pickedEntryOf,
  type RareColorKind,
  type RareEvent,
} from '../../domain/rareCalendar';
import { rareShinyChainOf, searchRareShinySpecies } from '../../domain/rareSpeciesSearch';
import { ModalSurface } from '../primitives/ModalSurface';
import { PetAvatar } from '../PetAvatar';
import { accountColor, tintOf } from './accountColors';
import { addManualEntries, newRareEntryId, removeManualEntry, useManualEntries } from './rareManualStore';

const WDS = ['一', '二', '三', '四', '五', '六', '日'];

const KIND_STYLE: Record<RareColorKind, string> = {
  '异色': 'bg-[var(--color-info-soft)] text-[var(--color-info)]',
  '炫彩': 'bg-accent-soft text-accent-strong',
};

const ANIM_CSS = `
@keyframes rare-in-left { from { opacity: .25; transform: translateX(18px); } to { opacity: 1; transform: none; } }
@keyframes rare-in-right { from { opacity: .25; transform: translateX(-18px); } to { opacity: 1; transform: none; } }
.rare-in-left { animation: rare-in-left 180ms ease-out; }
.rare-in-right { animation: rare-in-right 180ms ease-out; }
@media (prefers-reduced-motion: reduce) { .rare-in-left, .rare-in-right { animation: none; } }
`;

const pad2 = (n: number) => String(n).padStart(2, '0');
const keyOf = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`;
const monthKeyOf = (y: number, m: number) => `${y}-${pad2(m)}`;
const parseMonthKey = (key: string): { y: number; m: number } => {
  const [y, m] = key.split('-').map(Number);
  return { y: y || 2026, m: m || 1 };
};
const shiftMonth = (cur: { y: number; m: number }, delta: number) => {
  const t = cur.y * 12 + (cur.m - 1) + delta;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
};
const weekdayOf = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `周${WDS[(d.getUTCDay() + 6) % 7]}`;
};

function KindBadge({ kind }: { kind: RareColorKind }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-px text-[10px] font-bold ${KIND_STYLE[kind]}`}>{kind}</span>;
}

export interface RareCalendarOverlayProps {
  open: boolean;
  onClose: () => void;
  snapshots: readonly AccountSnapshot[];
}

/**
 * 珍稀刷新日历（手机日历式可翻页）：
 * - 月份卡片左右滑动 / ‹ › 翻页；
 * - 「快速浏览」列出所有出现过珍稀精灵的日期，点一下直接跳到那个月并打开当天；
 * - 顶部账号图例按账号着色（可点筛选）；
 * - 「＋ 记录异色」：可从采集记录勾选野外异色，或手动选日期 + 精灵（只从官方五季异色名单选，支持拼音/错字模糊搜索并展示进化链）。
 * - 2026-12-27：日历层挂在 App 顶栏下方（保留「小布助手」/刷新/教程），颜色走主题变量；
 *   进入/退出走 history 标记，系统返回键只收起日历不会退出应用。
 */
export function RareCalendarOverlay({ open, onClose, snapshots }: RareCalendarOverlayProps) {
  const entries = useManualEntries();
  const eventsAll = useMemo(() => mergeRareEvents(snapshots, entries), [snapshots, entries]);
  const candidates = useMemo(() => listWildShinyCandidates(snapshots), [snapshots]);

  const accounts = useMemo(() => {
    const set = new Set<string>();
    for (const snap of snapshots) set.add(snap.accountName);
    for (const ev of eventsAll) set.add(ev.account);
    return [...set];
  }, [snapshots, eventsAll]);

  const today = beijingDateTime(new Date().toISOString())?.date ?? '2026-12-26';
  const [cursor, setCursor] = useState<{ y: number; m: number }>(() => {
    const latest = eventsAll[eventsAll.length - 1];
    if (latest) return parseMonthKey(latest.date.slice(0, 7));
    return parseMonthKey(today.slice(0, 7));
  });
  const [slide, setSlide] = useState<'left' | 'right' | 'none'>('none');
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<'pick' | 'manual'>('pick');
  const [pickQuery, setPickQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [mDate, setMDate] = useState(today);
  const [mAccount, setMAccount] = useState(accounts[0] ?? '');
  const [mPet, setMPet] = useState('');
  const [mSpeciesId, setMSpeciesId] = useState<number | null>(null);
  const [chromeTop, setChromeTop] = useState(0);
  const [mNote, setMNote] = useState('');
  const [formError, setFormError] = useState('');
  const userNavigated = useRef(false);
  const didJump = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // 系统返回键：打开日历 push 一条 history 标记；返回键只关日历（或先关子弹层）而不退出应用
  const historyOpenRef = useRef(false);
  const historyClosingRef = useRef(false);
  const nestedOpenRef = useRef(false);
  nestedOpenRef.current = addOpen || quickOpen || selectedDate !== null;
  useEffect(() => {
    if (open) {
      if (historyOpenRef.current) return;
      const previous = window.history.state && typeof window.history.state === 'object'
        ? window.history.state as Record<string, unknown>
        : {};
      try {
        window.history.pushState({ ...previous, rocoRareCalendar: true }, '');
        historyOpenRef.current = true;
        historyClosingRef.current = false;
      } catch {
        historyOpenRef.current = false;
      }
      return;
    }
    if (!historyOpenRef.current) return;
    historyOpenRef.current = false;
    const current = window.history.state;
    const ours = current && typeof current === 'object' && (current as { rocoRareCalendar?: boolean }).rocoRareCalendar === true;
    if (!ours) return;
    historyClosingRef.current = true;
    try { window.history.back(); } catch { historyClosingRef.current = false; }
  }, [open]);
  useEffect(() => {
    const onPopState = () => {
      if (historyClosingRef.current) { historyClosingRef.current = false; return; }
      if (!historyOpenRef.current) return;
      const state = window.history.state;
      const marker = state && typeof state === 'object' && (state as { rocoRareCalendar?: boolean }).rocoRareCalendar === true;
      if (marker) return;
      if (nestedOpenRef.current) {
        // 先收起子弹层（快速浏览/当天详情/记录异色），再补一条标记继续守住根日历
        setQuickOpen(false);
        setSelectedDate(null);
        setAddOpen(false);
        try {
          window.history.pushState({ ...(state && typeof state === 'object' ? state : {}), rocoRareCalendar: true }, '');
          historyOpenRef.current = true;
        } catch { /* ignore */ }
        return;
      }
      historyOpenRef.current = false;
      onCloseRef.current();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  // Esc 只收根日历（子弹层的 Esc 由 ModalSurface 自己处理）
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || nestedOpenRef.current) return;
      e.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  // 日历层挂在 App 顶栏（小布助手 / 刷新 / 教程 + 页签）下方，保留全局顶栏
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const header = document.querySelector('header[data-mat="appbar"]');
      const host = header?.parentElement ?? header;
      if (!host) return;
      const bottom = host.getBoundingClientRect().bottom;
      if (bottom > 0) setChromeTop(Math.round(bottom));
    };
    measure();
    window.addEventListener('resize', measure);
    const timer = window.setTimeout(measure, 120);
    return () => {
      window.removeEventListener('resize', measure);
      window.clearTimeout(timer);
    };
  }, [open]);

  // 快照异步到达后：第一次拿到事件时自动跳到最近一条，之后不再打扰用户翻页
  useEffect(() => {
    if (didJump.current || userNavigated.current || eventsAll.length === 0) return;
    didJump.current = true;
    const latest = eventsAll[eventsAll.length - 1];
    setCursor(parseMonthKey(latest.date.slice(0, 7)));
  }, [eventsAll]);

  useEffect(() => {
    if (accounts.length > 0 && !mAccount) setMAccount(accounts[0]);
  }, [accounts, mAccount]);

  const visibleEvents = useMemo(() => eventsAll.filter((e) => !hidden.has(e.account)), [eventsAll, hidden]);
  const byDate = useMemo(() => {
    const map = new Map<string, RareEvent[]>();
    for (const ev of visibleEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [visibleEvents]);

  const countsByAccount = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of eventsAll) map.set(ev.account, (map.get(ev.account) ?? 0) + 1);
    return map;
  }, [eventsAll]);

  if (!open) return null;

  const go = (delta: number) => {
    userNavigated.current = true;
    setSlide(delta > 0 ? 'left' : 'right');
    setCursor((cur) => shiftMonth(cur, delta));
  };

  const jumpToMonth = (key: string) => {
    userNavigated.current = true;
    setCursor(parseMonthKey(key));
    setSlide('none');
  };

  const jumpToEvent = (ev: RareEvent, openDay: boolean) => {
    jumpToMonth(ev.date.slice(0, 7));
    setQuickOpen(false);
    if (openDay) setSelectedDate(ev.date);
  };

  const toggleAccount = (name: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    touch.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touch.current;
    touch.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.2) go(dx < 0 ? 1 : -1);
  };

  // ---- 月份卡片 ----
  const monthKey = monthKeyOf(cursor.y, cursor.m);
  const monthEvents = visibleEvents.filter((e) => e.date.startsWith(`${monthKey}-`));
  const first = new Date(cursor.y, cursor.m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const totalDays = new Date(cursor.y, cursor.m, 0).getDate();
  const cells: Array<{ key: string; day: number; date: string } | null> = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let d = 1; d <= totalDays; d += 1) cells.push({ key: `${monthKey}-${pad2(d)}`, day: d, date: keyOf(cursor.y, cursor.m, d) });

  const monthsWithEvents = [...new Set(eventsAll.map((e) => e.date.slice(0, 7)))].sort().reverse();

  // ---- 速览 ----
  const quickList = [...visibleEvents].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  // ---- 添加异色：采集候选 ----
  const addedCaptureKeys = new Set(entries.map((e) => e.linkedCaptureId).filter((x): x is string => Boolean(x)));
  const q = pickQuery.trim().toLowerCase();
  const filteredCandidates = q
    ? candidates.filter((c) => `${c.petName} ${c.account} ${c.nature ?? ''} ${c.location ?? ''} ${c.date}`.toLowerCase().includes(q))
    : candidates;
  const shownCandidates = filteredCandidates.slice(0, 120);

  const togglePick = (key: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const submitPicked = () => {
    const chosen = candidates.filter((c) => picked.has(c.key) && !addedCaptureKeys.has(c.key));
    if (chosen.length === 0) return;
    const newEntries = chosen.map((c) => pickedEntryOf(c, newRareEntryId('picked')));
    addManualEntries(newEntries);
    const latest = [...newEntries].sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))[0];
    setPicked(new Set());
    setPickQuery('');
    setAddOpen(false);
    if (latest) {
      const bj = beijingDateTime(latest.occurredAt);
      if (bj) {
        jumpToMonth(bj.date.slice(0, 7));
        setSelectedDate(bj.date);
      }
    }
  };

  // ---- 手动添加：异色名单模糊搜索（只允许官方五季名单里的进化链形态） ----
  const manualHits = addOpen && addTab === 'manual' && mSpeciesId == null ? searchRareShinySpecies(mPet, 8) : [];
  const selectedChain = mSpeciesId != null ? rareShinyChainOf(mSpeciesId) : null;
  const pickManualSpecies = (name: string, id: number) => {
    setMPet(name);
    setMSpeciesId(id);
    setFormError('');
  };

  const submitManual = () => {
    const petName = mPet.trim();
    if (!petName || mSpeciesId == null) { setFormError('请从匹配结果里选择精灵（只收官方五季异色名单）'); return; }
    // 只保留日期：时间固定 00:00（2026-12-27 用户要求删掉手动时间）
    const iso = beijingToIso(mDate);
    if (!iso) { setFormError('请选择有效日期'); return; }
    addManualEntries([{
      id: newRareEntryId('manual'),
      account: mAccount || accounts[0] || '我的账号',
      petName,
      speciesId: mSpeciesId,
      occurredAt: iso,
      note: mNote.trim() || undefined,
    }]);
    setMPet(''); setMSpeciesId(null); setMNote(''); setFormError('');
    setAddOpen(false);
    jumpToMonth(mDate.slice(0, 7));
    setSelectedDate(mDate);
  };

  const dayEvents = selectedDate ? (eventsAll.filter((e) => e.date === selectedDate)) : [];

  return (
    <>
      <style>{ANIM_CSS}</style>
      {open ? createPortal(
      <div
        className="fixed inset-x-0 bottom-0 z-40 overflow-y-auto bg-page"
        style={{ top: chromeTop }}
        data-testid="rare-calendar-overlay"
        role="region"
        aria-label="珍稀刷新日历"
      >
        <div className="min-h-full bg-page pb-16 text-ink-strong" data-testid="rare-calendar">
          {/* 顶部：标题/收起 + 账号图例 + 记录异色 */}
          <div className="sticky top-0 z-10 border-b border-line bg-page/95 px-3 pb-2.5 pt-2 backdrop-blur">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-ink-strong">珍稀刷新日历</h2>
              <button
                type="button"
                onClick={onClose}
                data-testid="rare-calendar-close"
                aria-label="关闭日历"
                className="inline-flex min-h-8 items-center rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink-soft active:bg-surface-sunken"
              >
                收起 ×
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-testid="rare-legend">
                {accounts.length === 0 ? <span className="text-xs text-ink-muted">导入数据后显示账号</span> : null}
                {accounts.map((name) => {
                  const color = accountColor(name, accounts);
                  const off = hidden.has(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleAccount(name)}
                      className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-xs font-semibold transition-opacity ${off ? 'opacity-35' : ''}`}
                      title="点击显示/隐藏该账号"
                    >
                      <span className="size-2.5 rounded-full" style={{ background: color }} />
                      <span>{name}</span>
                      <span className="font-normal text-ink-muted">{countsByAccount.get(name) ?? 0}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => { setFormError(''); setMAccount((cur) => cur || accounts[0] || ''); setAddOpen(true); }}
                data-testid="rare-add-open"
                className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-ink-strong px-3.5 text-xs font-bold text-surface active:opacity-80"
              >
                ＋ 记录异色
              </button>
            </div>

            {/* 月份切换条 */}
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-1.5 py-1 shadow-card">
              <button type="button" aria-label="上一月" data-testid="rare-prev-month" onClick={() => go(-1)} className="flex size-9 items-center justify-center rounded-xl text-xl text-ink-soft active:bg-surface-sunken">‹</button>
              <div className="text-center leading-tight" data-testid="rare-calendar-month">
                <div className="text-base font-extrabold">{cursor.y}年{cursor.m}月</div>
                <div className="text-[11px] text-ink-muted">{monthEvents.length > 0 ? `${monthEvents.length} 条幸运记录` : '本月暂无记录'}</div>
              </div>
              <button type="button" aria-label="下一月" data-testid="rare-next-month" onClick={() => go(1)} className="flex size-9 items-center justify-center rounded-xl text-xl text-ink-soft active:bg-surface-sunken">›</button>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-muted">左右滑动切换月份 · 点日期看详情</span>
              <button
                type="button"
                onClick={() => setQuickOpen(true)}
                data-testid="rare-quick-open"
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-bold text-accent-strong active:bg-surface-sunken"
              >
                快速浏览
              </button>
            </div>
          </div>

          {/* 月份卡片 */}
          <div className="px-3 pt-3">
            <div className="rounded-2xl border border-line bg-surface p-2.5 shadow-card">
              <div className="grid grid-cols-7">
                {WDS.map((w) => <span key={w} className="pb-1 text-center text-[11px] font-semibold text-ink-faint">{w}</span>)}
              </div>
              <div
                key={monthKey}
                data-testid="rare-month-card"
                className={`grid grid-cols-7 gap-1 ${slide === 'left' ? 'rare-in-left' : slide === 'right' ? 'rare-in-right' : ''}`}
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
              >
                {cells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} className="min-h-[58px]" />;
                  const evs = byDate.get(cell.date) ?? [];
                  const isToday = cell.date === today;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      data-testid={`rare-day-${cell.date}`}
                      aria-label={`${cell.date}${evs.length ? `：${evs.map((e) => `${e.account} ${e.petName}`).join('、')}` : ''}`}
                      onClick={() => { if (evs.length) setSelectedDate(cell.date); }}
                      className={`flex min-h-[58px] flex-col gap-0.5 rounded-xl border px-0.5 pb-1 pt-1 text-left transition-colors ${
                        evs.length
                          ? 'cursor-pointer border-line bg-surface active:bg-surface-sunken'
                          : 'cursor-default border-transparent'
                      } ${isToday ? 'border-accent-line bg-accent-soft' : ''}`}
                    >
                      <span className={`text-center text-[11.5px] tabular-nums ${evs.length ? 'font-bold text-ink-strong' : 'text-ink-faint'}`}>{cell.day}</span>
                      {evs.slice(0, 2).map((ev) => {
                        const color = accountColor(ev.account, accounts);
                        return (
                          <span
                            key={ev.id}
                            className="block w-full truncate rounded-md px-0.5 text-center text-[10px] font-extrabold leading-[1.55]"
                            style={{ background: tintOf(color), color, borderLeft: `2px solid ${color}` }}
                          >
                            {ev.petName}
                          </span>
                        );
                      })}
                      {evs.length > 2 ? <span className="text-center text-[10px] font-semibold text-ink-muted">+{evs.length - 2}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>
      </div>,
        document.body,
      ) : null}

      {/* 快速浏览 */}
      <ModalSurface open={quickOpen} title="快速浏览 · 幸运日期" placement="sheet" size="lg" onClose={() => setQuickOpen(false)} testId="rare-quick-sheet">
        <div className="px-4 pb-5 pt-3">
          {eventsAll.length === 0 ? (
            <div className="py-8 text-center text-sm text-ink-muted">还没有幸运记录</div>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5" data-testid="rare-quick-months">
                {monthsWithEvents.map((mk) => {
                  const { y, m } = parseMonthKey(mk);
                  const n = eventsAll.filter((e) => e.date.startsWith(`${mk}-`)).length;
                  return (
                    <button
                      key={mk}
                      type="button"
                      onClick={() => { jumpToMonth(mk); setQuickOpen(false); }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-bold"
                    >
                      {y}年{m}月<span className="font-normal text-ink-muted">{n}</span>
                    </button>
                  );
                })}
              </div>
              <div className="space-y-1.5">
                {quickList.map((ev) => {
                  const color = accountColor(ev.account, accounts);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => jumpToEvent(ev, true)}
                      className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 text-left active:bg-surface-sunken"
                      data-testid={`rare-quick-item-${ev.date}`}
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                      <PetAvatar gameId={ev.speciesId} name={ev.petName} shiny={ev.kind === '异色'} size={24} />
                      <span className="w-[86px] shrink-0 text-xs font-semibold tabular-nums text-ink-soft">{ev.date.slice(5)} {ev.time.slice(0, 5)}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-bold">{ev.petName}</span>
                      <KindBadge kind={ev.kind} />
                      <span className="w-12 shrink-0 truncate text-right text-[11px] font-semibold" style={{ color }}>{ev.account}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </ModalSurface>

      {/* 某天详情 */}
      <ModalSurface
        open={selectedDate != null && dayEvents.length > 0}
        title={selectedDate ? `${selectedDate}（${weekdayOf(selectedDate)}）幸运记录` : ''}
        placement="sheet"
        size="lg"
        onClose={() => setSelectedDate(null)}
        testId="rare-day-sheet"
      >
        <div className="space-y-2.5 px-4 pb-5 pt-3">
          {dayEvents.map((ev) => {
            const color = accountColor(ev.account, accounts);
            return (
              <div key={ev.id} className="rounded-2xl border border-line bg-surface p-3" data-testid={`rare-event-${ev.id}`} style={{ borderLeft: `4px solid ${color}` }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold" style={{ color }}>
                    <span className="size-2 rounded-full" style={{ background: color }} />{ev.account}
                    {ev.catcher ? <span className="text-[10.5px] font-semibold text-ink-faint">（{ev.catcher}捕捉）</span> : null}
                  </span>
                  <KindBadge kind={ev.kind} />
                </div>
                <div className="mt-1 flex items-center gap-2.5">
                  <PetAvatar gameId={ev.speciesId} name={ev.petName} shiny={ev.kind === '异色'} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-extrabold">{ev.petName}</span>
                    </div>
                    <span className="text-xs tabular-nums text-ink-soft">{ev.date} {ev.time}</span>
                  </div>
                </div>
                {ev.colorfulCardImage ? (
                  <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-line bg-surface-sunken p-2" data-testid={`rare-colorful-card-${ev.id}`}>
                    <img
                      src={ev.colorfulCardImage}
                      alt={`${ev.petName} 炫彩色卡`}
                      loading="lazy"
                      className="h-[52px] w-[90px] shrink-0 rounded-lg object-cover shadow-sm"
                      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                    />
                    <div className="min-w-0 text-[11.5px] leading-5 text-ink-soft">
                      <div className="font-bold text-ink-strong">炫彩色卡{ev.colorfulStyle ? ` · ${ev.colorfulStyle}` : ''}</div>
                      <div className="text-[10.5px] text-ink-faint">
                        {ev.kind === '异色' ? '棱镜球附带炫彩（人为效果，不是自然刷新）' : '非棱镜球野外炫彩（自然刷新）'}
                      </div>
                    </div>
                  </div>
                ) : null}
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-xs text-ink-soft">
                  <div>获得等级：{ev.level != null ? `Lv.${ev.level}` : '—'}</div>
                  <div>性格：{ev.nature || '—'}</div>
                  <div>地点：{ev.location || '—'}</div>
                  <div>咕噜球：{ev.ballLabel || '—'}</div>
                  <div className="col-span-2">来源：{ev.sourceLabel || (ev.origin === 'manual' ? '手动记录' : '—')}</div>
                  {ev.catcher ? (
                    <div className="col-span-2">世界归属：{ev.account}（刷新在 {ev.account} 的世界，{ev.catcher}捕捉）</div>
                  ) : null}
                  {ev.prismColorful ? (
                    <div className="col-span-2 text-accent-strong">备注：用棱镜球捕捉，附带炫彩（炫彩是人为效果，不是自然刷新；只计异色）</div>
                  ) : null}
                </div>
                {ev.note ? <div className="mt-2 rounded-xl bg-surface-sunken px-2.5 py-1.5 text-xs text-ink-soft">{ev.note}</div> : null}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-ink-faint">
                    {ev.origin === 'auto' ? '自动入历：非棱镜球野外炫彩' : ev.origin === 'picked' ? '来自采集记录（玩家勾选）' : '手动添加'}
                  </span>
                  {ev.origin !== 'auto' ? (
                    <button
                      type="button"
                      onClick={() => removeManualEntry(ev.id)}
                      className="min-h-8 rounded-full border border-line px-3 text-xs font-semibold text-danger-strong"
                    >
                      删除
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </ModalSurface>

      {/* 记录异色 */}
      <ModalSurface
        open={addOpen}
        title="记录异色"
        placement="sheet"
        size="lg"
        onClose={() => setAddOpen(false)}
        testId="rare-add-sheet"
        footer={
          addTab === 'pick' ? (
            <button
              type="button"
              disabled={picked.size === 0}
              onClick={submitPicked}
              className="min-h-11 w-full rounded-full bg-ink-strong text-sm font-bold text-surface disabled:opacity-35"
            >
              加入日历（{picked.size}）
            </button>
          ) : (
            <button
              type="button"
              onClick={submitManual}
              className="min-h-11 w-full rounded-full bg-ink-strong text-sm font-bold text-surface"
            >
              添加到日历
            </button>
          )
        }
      >
        <div className="px-4 pb-4 pt-3">
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-surface-sunken p-1">
            <button
              type="button"
              onClick={() => setAddTab('pick')}
              data-testid="rare-add-tab-pick"
              className={`min-h-8 rounded-full text-xs font-bold ${addTab === 'pick' ? 'bg-surface text-ink-strong shadow-sm' : 'text-ink-muted'}`}
            >
              从采集记录选择
            </button>
            <button
              type="button"
              onClick={() => setAddTab('manual')}
              data-testid="rare-add-tab-manual"
              className={`min-h-8 rounded-full text-xs font-bold ${addTab === 'manual' ? 'bg-surface text-ink-strong shadow-sm' : 'text-ink-muted'}`}
            >
              手动选日期添加
            </button>
          </div>

          {addTab === 'pick' ? (
            <>
              <input
                value={pickQuery}
                onChange={(e) => setPickQuery(e.target.value)}
                placeholder="搜索精灵 / 账号 / 性格 / 地点 / 日期"
                className="mb-2 min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-accent"
                data-testid="rare-pick-search"
              />
              {candidates.length === 0 ? (
                <div className="py-6 text-center text-xs leading-5 text-ink-muted">
                  当前导入的数据里没有「野外捕捉的异色」可选。
                </div>
              ) : shownCandidates.length === 0 ? (
                <div className="py-6 text-center text-xs text-ink-muted">没有匹配的精灵</div>
              ) : (
                <div className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-0.5" data-testid="rare-pick-list">
                  {shownCandidates.map((c) => {
                    const color = accountColor(c.account, accounts);
                    const added = addedCaptureKeys.has(c.key);
                    const on = picked.has(c.key);
                    return (
                      <button
                        key={c.key}
                        type="button"
                        disabled={added}
                        onClick={() => togglePick(c.key)}
                        className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                          added ? 'border-line opacity-45' : on ? 'border-ink-strong bg-surface' : 'border-line bg-surface'
                        }`}
                        data-testid={`rare-pick-${c.date}-${c.petName}`}
                      >
                        <span className={`flex size-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${on ? 'border-ink-strong bg-ink-strong text-surface' : 'border-line-strong text-transparent'}`}>{on ? '✓' : ''}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-extrabold">{c.petName}</span>
                            <KindBadge kind={c.kind} />
                            {c.isPrismBall ? <span className="rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-bold text-accent-strong">{c.prismColorful ? '棱镜球·附带炫彩' : '棱镜球'}</span> : null}
                            {added ? <span className="text-[11px] font-semibold text-ink-muted">已记录</span> : null}
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-ink-soft">
                            <span style={{ color }} className="font-bold">{c.account}</span>
                            {c.catcher ? <span className="text-ink-faint">（{c.catcher}捕捉）</span> : null} · {c.date} {c.time.slice(0, 5)} · {c.location || '地点未知'} · {c.ballLabel || '球未知'}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                  {filteredCandidates.length > shownCandidates.length ? (
                    <div className="py-1 text-center text-[11px] text-ink-muted">仅显示前 {shownCandidates.length} 条（共 {filteredCandidates.length}），用搜索缩小范围</div>
                  ) : null}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-ink-soft">
                日期（北京时间）
                <input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} data-testid="rare-manual-date" className="mt-1 min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm font-normal text-ink-strong" />
              </label>
              <label className="block text-xs font-semibold text-ink-soft">
                账号
                <select value={mAccount} onChange={(e) => setMAccount(e.target.value)} data-testid="rare-manual-account" className="mt-1 min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm font-normal text-ink-strong">
                  {(accounts.length ? accounts : [mAccount || '我的账号']).map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-ink-soft">
                精灵（官方五季异色名单，支持拼音 / 错字）
                <input
                  value={mPet}
                  onChange={(e) => { setMPet(e.target.value); setMSpeciesId(null); setFormError(''); }}
                  placeholder="打出精灵名或拼音，如 帽兜 / maodou"
                  autoComplete="off"
                  data-testid="rare-manual-pet"
                  className="mt-1 min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm font-normal text-ink-strong outline-none focus:border-accent"
                />
              </label>
              {mSpeciesId != null && selectedChain ? (
                <div className="rounded-xl border border-line bg-surface-sunken p-2" data-testid="rare-manual-chain">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>{selectedChain.season} {selectedChain.seasonName} · {selectedChain.category} · 进化链</span>
                    <button type="button" onClick={() => { setMSpeciesId(null); setMPet(''); }} data-testid="rare-manual-reselect" className="font-semibold text-accent-strong">重新搜索</button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedChain.members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => pickManualSpecies(m.name, m.id)}
                        data-testid={`rare-manual-member-${m.id}`}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2 text-xs font-bold transition-colors ${
                          m.id === mSpeciesId ? 'border-accent bg-surface text-accent-strong' : 'border-line bg-surface text-ink-soft'
                        }`}
                      >
                        <PetAvatar gameId={m.id} name={m.name} size={24} />
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              ) : mPet.trim() ? (
                <div className="max-h-[34vh] space-y-1.5 overflow-y-auto pr-0.5" data-testid="rare-species-hits">
                  {manualHits.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-ink-muted">
                      没有匹配的异色精灵（只收录官方五季异色名单里的 91 条进化链 / 214 个形态）
                    </p>
                  ) : manualHits.map((hit) => (
                    <div key={hit.chain.chainId} className="rounded-xl border border-line bg-surface p-2" data-testid={`rare-species-chain-${hit.chain.chainId}`}>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span>{hit.chain.season} {hit.chain.seasonName} · {hit.chain.category}</span>
                        <span>匹配：{hit.matched.name}</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {hit.chain.members.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => pickManualSpecies(m.name, m.id)}
                            data-testid={`rare-manual-member-${m.id}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-2 text-xs font-bold text-ink-soft active:bg-surface-sunken"
                          >
                            <PetAvatar gameId={m.id} name={m.name} size={24} />
                            {m.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] leading-5 text-ink-muted">
                  只列你提交的官方五季异色名单（91 条进化链）；输入精灵名或拼音搜索，打错同音字（如「毛豆」→「帽兜」）也能匹配并跳出整条进化链，点选具体形态后才算选中。
                </p>
              )}
              <label className="block text-xs font-semibold text-ink-soft">
                备注（可选）
                <input value={mNote} onChange={(e) => setMNote(e.target.value)} placeholder="可留空，例如：群里报点 / 朋友世界蹭到" data-testid="rare-manual-note" className="mt-1 min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm font-normal text-ink-strong" />
              </label>
              {formError ? <div className="text-xs font-semibold text-danger-strong" data-testid="rare-manual-error">{formError}</div> : null}
              <p className="text-[11px] leading-5 text-ink-muted">只记录你自己确认的大世界异色；手动记录只存在本机，用来记日期，不会影响导入的图鉴数据。</p>
            </div>
          )}
        </div>
      </ModalSurface>
    </>
  );
}
