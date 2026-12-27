import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import { species } from '../../data/catalog';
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
import { ModalSurface } from '../primitives/ModalSurface';
import { PetAvatar } from '../PetAvatar';
import { accountColor, tintOf } from './accountColors';
import { addManualEntries, newRareEntryId, removeManualEntry, useManualEntries } from './rareManualStore';

const WDS = ['一', '二', '三', '四', '五', '六', '日'];
const SPECIES_NAMES: string[] = Array.from(new Set(species.map((s) => s.name))).sort((a, b) => a.localeCompare(b, 'zh'));
const SPECIES_ID_BY_NAME = new Map<string, number>();
for (const s of species) if (!SPECIES_ID_BY_NAME.has(s.name)) SPECIES_ID_BY_NAME.set(s.name, s.gameId);

const KIND_STYLE: Record<RareColorKind, string> = {
  '异色': 'bg-[#e7f0ff] text-[#2f5ea8]',
  '炫彩': 'bg-[#fdeaf1] text-[#b34174]',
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
 * - 「＋ 记录异色」：可从采集记录勾选野外异色，或手动选日期 + 精灵（抓包无法区分自然刷新/刷取，候选全列由玩家判断）。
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
  const [mTime, setMTime] = useState('');
  const [mAccount, setMAccount] = useState(accounts[0] ?? '');
  const [mPet, setMPet] = useState('');
  const [mNote, setMNote] = useState('');
  const [formError, setFormError] = useState('');
  const userNavigated = useRef(false);
  const didJump = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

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

  const submitManual = () => {
    const petName = mPet.trim();
    if (!petName) { setFormError('请填写精灵名称'); return; }
    const iso = beijingToIso(mDate, mTime);
    if (!iso) { setFormError('请选择有效日期'); return; }
    addManualEntries([{
      id: newRareEntryId('manual'),
      account: mAccount || accounts[0] || '我的账号',
      petName,
      speciesId: SPECIES_ID_BY_NAME.get(petName),
      occurredAt: iso,
      note: mNote.trim() || undefined,
    }]);
    setMPet(''); setMNote(''); setFormError(''); setMTime('');
    setAddOpen(false);
    jumpToMonth(mDate.slice(0, 7));
    setSelectedDate(mDate);
  };

  const dayEvents = selectedDate ? (eventsAll.filter((e) => e.date === selectedDate)) : [];

  return (
    <>
      <style>{ANIM_CSS}</style>
      <ModalSurface open={open} title="珍稀刷新日历" fullScreen onClose={onClose} testId="rare-calendar-overlay" closeTestId="rare-calendar-close">
        <div className="min-h-full bg-[#f7f3ea] pb-16 text-[#2b2723]" data-testid="rare-calendar">
          {/* 顶部：账号图例 + 记录异色 */}
          <div className="sticky top-0 z-10 border-b border-[#e8e0d2] bg-[#f7f3ea]/95 px-3 pb-2.5 pt-3 backdrop-blur">
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-testid="rare-legend">
                {accounts.length === 0 ? <span className="text-xs text-[#8a8175]">导入数据后显示账号</span> : null}
                {accounts.map((name) => {
                  const color = accountColor(name, accounts);
                  const off = hidden.has(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleAccount(name)}
                      className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[#e8e0d2] bg-[#fffdf8] px-2.5 text-xs font-semibold transition-opacity ${off ? 'opacity-35' : ''}`}
                      title="点击显示/隐藏该账号"
                    >
                      <span className="size-2.5 rounded-full" style={{ background: color }} />
                      <span>{name}</span>
                      <span className="font-normal text-[#8a8175]">{countsByAccount.get(name) ?? 0}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => { setFormError(''); setMAccount((cur) => cur || accounts[0] || ''); setAddOpen(true); }}
                data-testid="rare-add-open"
                className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-[#2b2723] px-3.5 text-xs font-bold text-white active:opacity-80"
              >
                ＋ 记录异色
              </button>
            </div>

            {/* 月份切换条 */}
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-[#e8e0d2] bg-[#fffdf8] px-1.5 py-1 shadow-[0_8px_24px_-16px_rgba(43,39,35,0.35)]">
              <button type="button" aria-label="上一月" data-testid="rare-prev-month" onClick={() => go(-1)} className="flex size-9 items-center justify-center rounded-xl text-xl text-[#6d6559] active:bg-[#f3eee5]">‹</button>
              <div className="text-center leading-tight" data-testid="rare-calendar-month">
                <div className="text-base font-extrabold">{cursor.y}年{cursor.m}月</div>
                <div className="text-[11px] text-[#8a8175]">{monthEvents.length > 0 ? `${monthEvents.length} 条幸运记录` : '本月暂无记录'}</div>
              </div>
              <button type="button" aria-label="下一月" data-testid="rare-next-month" onClick={() => go(1)} className="flex size-9 items-center justify-center rounded-xl text-xl text-[#6d6559] active:bg-[#f3eee5]">›</button>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#8a8175]">左右滑动切换月份 · 点日期看详情</span>
              <button
                type="button"
                onClick={() => setQuickOpen(true)}
                data-testid="rare-quick-open"
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[#e8e0d2] bg-[#fffdf8] px-3 text-xs font-bold text-[#6b4a1f] active:bg-[#f3eee5]"
              >
                快速浏览
              </button>
            </div>
          </div>

          {/* 月份卡片 */}
          <div className="px-3 pt-3">
            <div className="rounded-2xl border border-[#e8e0d2] bg-[#fffdf8] p-2.5 shadow-[0_10px_28px_-18px_rgba(43,39,35,0.35)]">
              <div className="grid grid-cols-7">
                {WDS.map((w) => <span key={w} className="pb-1 text-center text-[11px] font-semibold text-[#a69c8d]">{w}</span>)}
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
                          ? 'cursor-pointer border-[#f0e9dc] bg-[#fffaf1] active:bg-[#f8f0e2]'
                          : 'cursor-default border-transparent'
                      } ${isToday ? 'border-[#f1d9b8] bg-[#fbf1e2]' : ''}`}
                    >
                      <span className={`text-center text-[11.5px] tabular-nums ${evs.length ? 'font-bold text-[#2b2723]' : 'text-[#9d9486]'}`}>{cell.day}</span>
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
                      {evs.length > 2 ? <span className="text-center text-[10px] font-semibold text-[#8a8175]">+{evs.length - 2}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>
      </ModalSurface>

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
                      className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[#e8e0d2] bg-[#fffdf8] px-3 text-xs font-bold"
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
                      className="flex w-full items-center gap-2.5 rounded-xl border border-[#efe8dc] bg-[#fffdf8] px-3 py-2 text-left active:bg-[#f8f2e8]"
                      data-testid={`rare-quick-item-${ev.date}`}
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                      <PetAvatar gameId={ev.speciesId} name={ev.petName} shiny={ev.kind === '异色'} size={24} />
                      <span className="w-[86px] shrink-0 text-xs font-semibold tabular-nums text-[#5b544a]">{ev.date.slice(5)} {ev.time.slice(0, 5)}</span>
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
              <div key={ev.id} className="rounded-2xl border border-[#e8e0d2] bg-[#fffdf8] p-3" data-testid={`rare-event-${ev.id}`} style={{ borderLeft: `4px solid ${color}` }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold" style={{ color }}>
                    <span className="size-2 rounded-full" style={{ background: color }} />{ev.account}
                    {ev.catcher ? <span className="text-[10.5px] font-semibold text-[#9a9081]">（{ev.catcher}捕捉）</span> : null}
                  </span>
                  <KindBadge kind={ev.kind} />
                </div>
                <div className="mt-1 flex items-center gap-2.5">
                  <PetAvatar gameId={ev.speciesId} name={ev.petName} shiny={ev.kind === '异色'} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-extrabold">{ev.petName}</span>
                    </div>
                    <span className="text-xs tabular-nums text-[#6d6559]">{ev.date} {ev.time}</span>
                  </div>
                </div>
                {ev.colorfulCardImage ? (
                  <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-[#f0e9dc] bg-[#fbf7ef] p-2" data-testid={`rare-colorful-card-${ev.id}`}>
                    <img
                      src={ev.colorfulCardImage}
                      alt={`${ev.petName} 炫彩色卡`}
                      loading="lazy"
                      className="h-[52px] w-[90px] shrink-0 rounded-lg object-cover shadow-sm"
                      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                    />
                    <div className="min-w-0 text-[11.5px] leading-5 text-[#6d6559]">
                      <div className="font-bold text-[#2b2723]">炫彩色卡{ev.colorfulStyle ? ` · ${ev.colorfulStyle}` : ''}</div>
                      <div className="text-[10.5px] text-[#9a9081]">
                        {ev.kind === '异色' ? '棱镜球附带炫彩（人为效果，不是自然刷新）' : '非棱镜球野外炫彩（自然刷新）'}
                      </div>
                    </div>
                  </div>
                ) : null}
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-xs text-[#5b544a]">
                  <div>获得等级：{ev.level != null ? `Lv.${ev.level}` : '—'}</div>
                  <div>性格：{ev.nature || '—'}</div>
                  <div>地点：{ev.location || '—'}</div>
                  <div>咕噜球：{ev.ballLabel || '—'}</div>
                  <div className="col-span-2">来源：{ev.sourceLabel || (ev.origin === 'manual' ? '手动记录' : '—')}</div>
                  {ev.catcher ? (
                    <div className="col-span-2">世界归属：{ev.account}（刷新在 {ev.account} 的世界，{ev.catcher}捕捉）</div>
                  ) : null}
                  {ev.prismColorful ? (
                    <div className="col-span-2 text-[#7c3aed]">备注：用棱镜球捕捉，附带炫彩（炫彩是人为效果，不是自然刷新；只计异色）</div>
                  ) : null}
                </div>
                {ev.note ? <div className="mt-2 rounded-xl bg-[#fbf7ef] px-2.5 py-1.5 text-xs text-[#6d6559]">{ev.note}</div> : null}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-[#9a9081]">
                    {ev.origin === 'auto' ? '自动入历：非棱镜球野外炫彩' : ev.origin === 'picked' ? '来自采集记录（玩家勾选）' : '手动添加'}
                  </span>
                  {ev.origin !== 'auto' ? (
                    <button
                      type="button"
                      onClick={() => removeManualEntry(ev.id)}
                      className="min-h-8 rounded-full border border-[#e8d5cf] px-3 text-xs font-semibold text-[#a1493a]"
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
              className="min-h-11 w-full rounded-full bg-[#2b2723] text-sm font-bold text-white disabled:opacity-35"
            >
              加入日历（{picked.size}）
            </button>
          ) : (
            <button
              type="button"
              onClick={submitManual}
              className="min-h-11 w-full rounded-full bg-[#2b2723] text-sm font-bold text-white"
            >
              添加到日历
            </button>
          )
        }
      >
        <div className="px-4 pb-4 pt-3">
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-[#f1ece2] p-1">
            <button
              type="button"
              onClick={() => setAddTab('pick')}
              data-testid="rare-add-tab-pick"
              className={`min-h-8 rounded-full text-xs font-bold ${addTab === 'pick' ? 'bg-white text-[#2b2723] shadow-sm' : 'text-[#8a8175]'}`}
            >
              从采集记录选择
            </button>
            <button
              type="button"
              onClick={() => setAddTab('manual')}
              data-testid="rare-add-tab-manual"
              className={`min-h-8 rounded-full text-xs font-bold ${addTab === 'manual' ? 'bg-white text-[#2b2723] shadow-sm' : 'text-[#8a8175]'}`}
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
                className="mb-2 min-h-10 w-full rounded-xl border border-[#e8e0d2] bg-[#fffdf8] px-3 text-sm outline-none focus:border-[#c9b892]"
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
                          added ? 'border-[#efe8dc] opacity-45' : on ? 'border-[#2b2723] bg-[#fffdf8]' : 'border-[#efe8dc] bg-[#fffdf8]'
                        }`}
                        data-testid={`rare-pick-${c.date}-${c.petName}`}
                      >
                        <span className={`flex size-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${on ? 'border-[#2b2723] bg-[#2b2723] text-white' : 'border-[#cfc4b0] text-transparent'}`}>{on ? '✓' : ''}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-extrabold">{c.petName}</span>
                            <KindBadge kind={c.kind} />
                            {c.isPrismBall ? <span className="rounded-full bg-[#f3e8ff] px-1.5 py-px text-[10px] font-bold text-[#7c3aed]">{c.prismColorful ? '棱镜球·附带炫彩' : '棱镜球'}</span> : null}
                            {added ? <span className="text-[11px] font-semibold text-[#8a8175]">已记录</span> : null}
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-[#6d6559]">
                            <span style={{ color }} className="font-bold">{c.account}</span>
                            {c.catcher ? <span className="text-[#9a9081]">（{c.catcher}捕捉）</span> : null} · {c.date} {c.time.slice(0, 5)} · {c.location || '地点未知'} · {c.ballLabel || '球未知'}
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
              <label className="block text-xs font-semibold text-[#6d6559]">
                日期（北京时间）
                <input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} data-testid="rare-manual-date" className="mt-1 min-h-10 w-full rounded-xl border border-[#e8e0d2] bg-[#fffdf8] px-3 text-sm font-normal text-[#2b2723]" />
              </label>
              <label className="block text-xs font-semibold text-[#6d6559]">
                时间（可选，默认 00:00）
                <input type="time" value={mTime} onChange={(e) => setMTime(e.target.value)} data-testid="rare-manual-time" className="mt-1 min-h-10 w-full rounded-xl border border-[#e8e0d2] bg-[#fffdf8] px-3 text-sm font-normal text-[#2b2723]" />
              </label>
              <label className="block text-xs font-semibold text-[#6d6559]">
                账号
                <select value={mAccount} onChange={(e) => setMAccount(e.target.value)} data-testid="rare-manual-account" className="mt-1 min-h-10 w-full rounded-xl border border-[#e8e0d2] bg-[#fffdf8] px-3 text-sm font-normal text-[#2b2723]">
                  {(accounts.length ? accounts : [mAccount || '我的账号']).map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#6d6559]">
                精灵
                <input
                  value={mPet}
                  onChange={(e) => { setMPet(e.target.value); setFormError(''); }}
                  list="rare-species-list"
                  placeholder="输入精灵名，例如 幽影树"
                  data-testid="rare-manual-pet"
                  className="mt-1 min-h-10 w-full rounded-xl border border-[#e8e0d2] bg-[#fffdf8] px-3 text-sm font-normal text-[#2b2723] outline-none focus:border-[#c9b892]"
                />
                <datalist id="rare-species-list">
                  {SPECIES_NAMES.map((name) => <option key={name} value={name} />)}
                </datalist>
              </label>
              <label className="block text-xs font-semibold text-[#6d6559]">
                备注（可选）
                <input value={mNote} onChange={(e) => setMNote(e.target.value)} placeholder="可留空，例如：群里报点 / 朋友世界蹭到" data-testid="rare-manual-note" className="mt-1 min-h-10 w-full rounded-xl border border-[#e8e0d2] bg-[#fffdf8] px-3 text-sm font-normal text-[#2b2723]" />
              </label>
              {formError ? <div className="text-xs font-semibold text-[#a1493a]" data-testid="rare-manual-error">{formError}</div> : null}
              <p className="text-[11px] leading-5 text-ink-muted">只记录你自己确认的大世界异色；手动记录只存在本机，用来记日期，不会影响导入的图鉴数据。</p>
            </div>
          )}
        </div>
      </ModalSurface>
    </>
  );
}
