import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { allNatureNames } from '../../data/catalog';
import {
  deleteBlessing,
  fetchBlessings,
  updateBlessingNature,
} from '../../api/blessings';
import {
  blessingCostOf,
  blessingHasNoSpeciality,
  blessingNatureOptions,
  blessingSpecialityOptions,
  blessingSpeciesFilterLabel,
  blessingSpeciesOptions,
  filterBlessings,
  formatBlessingBonuses,
  NO_SPECIALITY,
  type BlessingFilter,
  type BlessingItem,
} from '../../domain/blessing';
import type { AccountSnapshot } from '../../domain/parseBackup';
import { ModalSurface } from '../primitives/ModalSurface';
import { PetAvatar } from '../PetAvatar';
import { BlessingPublishSheet } from './BlessingPublishSheet';

export interface BlessingPaneProps {
  /** 当前登录的小布账号 id（切换账号时重新拉列表） */
  me: string;
  snapshots: readonly AccountSnapshot[];
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : '操作失败，请稍后再试';

const formatDate = (ts: number): string => {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * 精灵赐福（换蛋页子页，2026-12-28）。
 *
 * - 浏览云端公共池：所有登录账号手动发布的「可赐福精灵」互相可见；
 * - 筛选：性格 / 特长 / 精灵——精灵筛选项带对应头像（异色用异色头像、原色用原色头像）；
 * - 发布：自己从本机采集里挑精灵并发布；发布时才可见，可下架；
 * - 手动改性格：抓包分辨不出是否用道具改过，发布者手动改后自动标「使用道具修改」。
 */
export function BlessingPane({ me, snapshots }: BlessingPaneProps) {
  const [items, setItems] = useState<BlessingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filterNature, setFilterNature] = useState('');
  const [filterSpeciality, setFilterSpeciality] = useState('');
  const [filterSpecies, setFilterSpecies] = useState('');
  const [speciesOpen, setSpeciesOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [editing, setEditing] = useState<BlessingItem | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState('');
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError('');
    try {
      const list = await fetchBlessings();
      if (seq === seqRef.current) setItems(list);
    } catch (err) {
      if (seq === seqRef.current) setError(messageOf(err));
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, me]);

  const natureOptions = useMemo(() => blessingNatureOptions(items), [items]);
  const specialityOptions = useMemo(() => blessingSpecialityOptions(items), [items]);
  const speciesOptions = useMemo(() => blessingSpeciesOptions(items), [items]);
  const hasNoSpeciality = useMemo(() => blessingHasNoSpeciality(items), [items]);
  const mineItems = useMemo(() => items.filter((item) => item.mine), [items]);
  const existingKeys = useMemo(() => new Set(mineItems.map((item) => item.petKey)), [mineItems]);
  const filter: BlessingFilter = {
    nature: filterNature,
    speciality: filterSpeciality,
    species: filterSpecies,
  };
  const visibleItems = useMemo(() => filterBlessings(items, filter), [items, filterNature, filterSpeciality, filterSpecies]);
  const hasFilter = Boolean(filterNature || filterSpeciality || filterSpecies);
  const clearFilters = () => {
    setFilterNature('');
    setFilterSpeciality('');
    setFilterSpecies('');
  };

  const onPublished = (published: BlessingItem[]) => {
    setItems((prev) => {
      const map = new Map(prev.map((item) => [item.id, item]));
      for (const item of published) map.set(item.id, item);
      return [...map.values()].sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    });
    setPublishOpen(false);
    setNotice(`已发布 ${published.length} 只可赐福精灵，其他人现在能看到了`);
  };

  const openEdit = (item: BlessingItem) => {
    setEditing(item);
    setEditDraft(item.nature || allNatureNames[0] || '大胆');
    setNotice('');
  };

  const saveEdit = async () => {
    if (!editing || !editDraft || editBusy) return;
    setEditBusy(true);
    setError('');
    try {
      const updated = await updateBlessingNature(editing.id, editDraft);
      setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setNotice(`已把「${updated.speciesName}」的性格改为 ${updated.nature}，并标注「使用道具修改」`);
      setEditing(null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setEditBusy(false);
    }
  };

  const remove = async (item: BlessingItem) => {
    if (rowBusy) return;
    setRowBusy(item.id);
    setError('');
    try {
      await deleteBlessing(item.id);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      setNotice(`已下架「${item.speciesName}」`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setRowBusy('');
    }
  };

  return (
    <section className="space-y-2.5" data-testid="blessing-pane">
      <div className="rounded-2xl border border-line bg-surface p-3 shadow-card" data-testid="blessing-rules">
        <h3 className="text-sm font-extrabold text-ink-strong">精灵赐福 · 公共池</h3>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11.5px] leading-5 text-ink-soft">
          <li>赐福会复制精灵的<b className="text-ink-strong">性格、三维（个体资质种类）、特长</b>。</li>
          <li>
            <b className="text-ink-strong">异色精灵</b>可赐福异色蛋，每次消耗 <b className="text-ink-strong">3 个祝福项坠</b>；
            <b className="text-ink-strong">普通精灵</b>只能赐福普通蛋，每次 <b className="text-ink-strong">1 个</b>，不能赐福异色蛋。
          </li>
          <li>传说精灵、通行证精灵不能赐福，已自动排除。</li>
          <li>可赐福精灵需要自己手动发布后别人才看得见；性格用道具改过的，改性格后自动标注「使用道具修改」。</li>
        </ul>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { setNotice(''); setPublishOpen(true); }}
          data-testid="blessing-publish-open"
          className="min-h-10 flex-1 rounded-full bg-ink-strong px-3 text-xs font-bold text-surface active:opacity-80"
        >
          ＋ 发布可赐福精灵
        </button>
        <button
          type="button"
          onClick={() => void load()}
          data-testid="blessing-refresh"
          className="min-h-10 shrink-0 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink-soft active:bg-surface-sunken"
        >
          刷新
        </button>
      </div>

      {!me ? (
        <div className="rounded-xl bg-surface-sunken px-3 py-2 text-[11.5px] leading-5 text-ink-soft" data-testid="blessing-login-hint">
          未登录：可以先浏览公共池；登录小布账号后才能发布、改性格与下架。
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800" data-testid="blessing-error">
          <span>{error}</span>
          <button type="button" onClick={() => { setError(''); void load(); }} className="min-h-7 shrink-0 font-semibold underline">重试</button>
        </div>
      ) : null}
      {notice ? (
        <div role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-strong" data-testid="blessing-notice">
          {notice}
        </div>
      ) : null}

      <div className="rounded-2xl border border-line bg-surface p-2.5 shadow-card" data-testid="blessing-filters">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-ink-strong">筛选</span>
          <span className="text-[11px] text-ink-muted" data-testid="blessing-count">
            共 {items.length} 只 · 我的发布 {mineItems.length} 只
          </span>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSpeciesOpen(true)}
            data-testid="blessing-filter-species"
            className={`col-span-2 flex min-h-10 items-center justify-between gap-2 rounded-xl border px-2.5 text-left text-xs font-semibold ${filterSpecies ? 'border-accent-line bg-accent-soft text-accent-strong' : 'border-line bg-surface text-ink-strong'}`}
          >
            <span className="truncate">精灵：{blessingSpeciesFilterLabel(speciesOptions, filterSpecies)}</span>
            <span aria-hidden className="text-ink-muted">▾</span>
          </button>
          <select
            value={filterNature}
            onChange={(e) => setFilterNature(e.target.value)}
            aria-label="筛选性格"
            data-testid="blessing-filter-nature"
            className={`min-h-10 w-full rounded-xl border px-2 text-xs font-semibold ${filterNature ? 'border-accent-line bg-accent-soft text-accent-strong' : 'border-line bg-surface text-ink-strong'}`}
          >
            <option value="">全部性格</option>
            {natureOptions.map((nature) => <option key={nature} value={nature}>{nature}</option>)}
          </select>
          <select
            value={filterSpeciality}
            onChange={(e) => setFilterSpeciality(e.target.value)}
            aria-label="筛选特长"
            data-testid="blessing-filter-speciality"
            className={`min-h-10 w-full rounded-xl border px-2 text-xs font-semibold ${filterSpeciality ? 'border-accent-line bg-accent-soft text-accent-strong' : 'border-line bg-surface text-ink-strong'}`}
          >
            <option value="">全部特长</option>
            {specialityOptions.map((speciality) => <option key={speciality} value={speciality}>{speciality}</option>)}
            {hasNoSpeciality ? <option value={NO_SPECIALITY}>无特长</option> : null}
          </select>
        </div>
        {hasFilter ? (
          <button
            type="button"
            onClick={clearFilters}
            data-testid="blessing-filter-clear"
            className="mt-2 min-h-8 rounded-full border border-line bg-surface px-3 text-[11px] font-bold text-ink-soft active:bg-surface-sunken"
          >
            清除筛选
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center text-xs text-ink-muted" data-testid="blessing-loading">
          正在读取可赐福精灵…
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-6 text-center text-xs leading-5 text-ink-muted" data-testid="blessing-empty">
          还没有人发布可赐福精灵。点「＋ 发布可赐福精灵」从你采集到的精灵里选几只发出来，其他玩家就能看到并找你赐福。
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-6 text-center text-xs leading-5 text-ink-muted" data-testid="blessing-no-match">
          没有符合筛选条件的可赐福精灵。
          <button type="button" onClick={clearFilters} className="ml-1 font-semibold text-accent-strong underline">清除筛选</button>
        </div>
      ) : (
        <div className="space-y-2" data-testid="blessing-list">
          {visibleItems.map((item) => {
            const cost = blessingCostOf(item.isShiny);
            return (
              <article
                key={item.id}
                data-testid={`blessing-item-${item.id}`}
                className="rounded-2xl border border-line bg-surface p-2.5 shadow-card"
              >
                <div className="flex items-start gap-2.5">
                  <PetAvatar gameId={item.speciesId} name={item.speciesName} shiny={item.isShiny} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-extrabold text-ink-strong">{item.speciesName}</span>
                      <span className={`rounded-full px-1.5 py-px text-[10px] font-bold ${item.isShiny ? 'bg-accent-soft text-accent-strong' : 'bg-surface-sunken text-ink-muted'}`}>
                        {item.isShiny ? '异色' : '原色'}
                      </span>
                      <span className={`rounded-full px-1.5 py-px text-[10px] font-bold ${item.isShiny ? 'bg-[var(--color-info-soft)] text-[var(--color-info)]' : 'bg-surface-sunken text-ink-soft'}`} data-testid={`blessing-cost-${item.id}`}>
                        {cost.label}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                      <span>
                        性格：<b className="text-ink-strong" data-testid={`blessing-nature-${item.id}`}>{item.nature}</b>
                      </span>
                      {item.natureByItem ? (
                        <span className="rounded-full bg-[var(--color-info-soft)] px-1.5 py-px text-[10px] font-bold text-[var(--color-info)]" data-testid={`blessing-nature-by-item-${item.id}`}>
                          使用道具修改
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-1 rounded-xl bg-surface-sunken px-2.5 py-1.5 text-[11.5px] leading-5 text-ink-soft sm:grid-cols-2">
                  <div>特长：<b className="font-semibold text-ink-strong">{item.speciality || '无'}</b></div>
                  <div>三维：<b className="font-semibold text-ink-strong">{formatBlessingBonuses(item.bonuses)}</b></div>
                </div>
                {item.note ? (
                  <div className="mt-1.5 rounded-xl border border-line px-2.5 py-1.5 text-[11.5px] text-ink-soft">{item.note}</div>
                ) : null}
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-faint">
                  <span data-testid={`blessing-owner-${item.id}`}>
                    发布者：{item.ownerName}{item.gameAccount ? ` · ${item.gameAccount}` : ''} · {formatDate(item.createdAt)}
                  </span>
                  {item.mine ? (
                    <span className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        data-testid={`blessing-edit-${item.id}`}
                        className="min-h-8 rounded-full border border-line bg-surface px-3 text-[11px] font-bold text-accent-strong active:bg-surface-sunken"
                      >
                        改性格
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy === item.id}
                        onClick={() => void remove(item)}
                        data-testid={`blessing-remove-${item.id}`}
                        className="min-h-8 rounded-full border border-line bg-surface px-3 text-[11px] font-bold text-danger-strong active:bg-surface-sunken disabled:opacity-40"
                      >
                        {rowBusy === item.id ? '下架中…' : '下架'}
                      </button>
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 筛选精灵：每一项带上对应外观头像（异色 / 原色） */}
      <ModalSurface
        open={speciesOpen}
        title="筛选精灵"
        placement="sheet"
        size="lg"
        onClose={() => setSpeciesOpen(false)}
        testId="blessing-species-sheet"
      >
        <div className="space-y-1.5 px-4 pb-5 pt-3" data-testid="blessing-species-options">
          <button
            type="button"
            onClick={() => { setFilterSpecies(''); setSpeciesOpen(false); }}
            data-testid="blessing-species-option-all"
            className={`flex min-h-11 w-full items-center justify-between rounded-xl border px-3 text-left text-sm font-bold ${filterSpecies === '' ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line bg-surface text-ink-strong'}`}
          >
            全部精灵
            <span className="text-xs font-normal text-ink-muted">{items.length} 条</span>
          </button>
          {speciesOptions.map((option) => {
            const on = filterSpecies === option.key;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => { setFilterSpecies(option.key); setSpeciesOpen(false); }}
                data-testid={`blessing-species-option-${option.key}`}
                className={`flex min-h-12 w-full items-center gap-2.5 rounded-xl border px-2.5 text-left ${on ? 'border-accent bg-accent-soft' : 'border-line bg-surface'} active:bg-surface-sunken`}
              >
                <PetAvatar gameId={option.speciesId} name={option.speciesName} shiny={option.isShiny} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold text-ink-strong">{option.speciesName}</span>
                  <span className="block text-[11px] text-ink-muted">{option.isShiny ? '异色头像 · 异色' : '原色头像 · 原色'}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-soft">{option.count} 条</span>
              </button>
            );
          })}
        </div>
      </ModalSurface>

      {/* 手动改性格（仅自己发布的）：改完自动标「使用道具修改」 */}
      <ModalSurface
        open={editing != null}
        title="手动改性格"
        placement="sheet"
        size="md"
        onClose={() => setEditing(null)}
        testId="blessing-edit-sheet"
        footer={(
          <button
            type="button"
            disabled={!editDraft || editBusy}
            onClick={() => void saveEdit()}
            data-testid="blessing-edit-save"
            className="min-h-11 w-full rounded-full bg-ink-strong text-sm font-bold text-surface disabled:opacity-35"
          >
            {editBusy ? '保存中…' : '保存并标注「使用道具修改」'}
          </button>
        )}
      >
        {editing ? (
          <div className="space-y-2.5 px-4 pb-4 pt-3">
            <div className="flex items-center gap-2.5">
              <PetAvatar gameId={editing.speciesId} name={editing.speciesName} shiny={editing.isShiny} size={44} />
              <div>
                <div className="text-sm font-extrabold text-ink-strong">{editing.speciesName}</div>
                <div className="text-[11.5px] text-ink-muted">当前展示性格：{editing.nature}</div>
              </div>
            </div>
            <label className="block text-xs font-semibold text-ink-soft">
              实际性格（抓包分辨不出是否用道具改过，请按游戏里显示的选择）
              <select
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                data-testid="blessing-edit-select"
                className="mt-1 min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm font-normal text-ink-strong"
              >
                {allNatureNames.map((nature) => <option key={nature} value={nature}>{nature}</option>)}
              </select>
            </label>
            <p className="text-[11px] leading-5 text-ink-muted">
              保存后列表和筛选都会按新性格显示，并自动备注「使用道具修改」。
            </p>
          </div>
        ) : null}
      </ModalSurface>

      <BlessingPublishSheet
        open={publishOpen}
        snapshots={snapshots}
        existingKeys={existingKeys}
        onClose={() => setPublishOpen(false)}
        onPublished={onPublished}
      />
    </section>
  );
}
