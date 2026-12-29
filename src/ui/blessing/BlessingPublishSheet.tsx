import { useEffect, useMemo, useState } from 'react';
import { allNatureNames } from '../../data/catalog';
import { publishBlessings } from '../../api/blessings';
import type { AccountSnapshot } from '../../domain/parseBackup';
import {
  BLESSING_SPECIALITY_ORDER,
  blessablePetsOf,
  blessingCostOf,
  formatBlessingBonuses,
  speciesHasShiny,
  toBlessingPublishInput,
  type BlessablePet,
  type BlessingItem,
} from '../../domain/blessing';
import { ModalSurface } from '../primitives/ModalSurface';
import { PetAvatar } from '../PetAvatar';

export interface BlessingPublishSheetProps {
  open: boolean;
  snapshots: readonly AccountSnapshot[];
  /** 当前账号已经发布过的 petKey（发布过的从可选列表剔除，避免重复） */
  existingKeys: ReadonlySet<string>;
  onClose: () => void;
  onPublished: (items: BlessingItem[]) => void;
}

interface NatureOverride {
  nature: string;
  natureByItem: boolean;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : '操作失败，请稍后再试';

const MAX_SHOWN = 100;
/** 单次请求上限（与后端 MAX_ITEMS_PER_PUBLISH 一致），全选时按此分批提交 */
const PUBLISH_CHUNK = 100;

/**
 * 「发布可赐福精灵」弹层（2026-12-28）。
 *
 * - 来源：本机已导入的采集快照，自动排除传说 / 通行证 / 典藏等不能生蛋的特殊精灵；
 * - 选一只精灵后可手动「改性格」（抓包分辨不出是否用道具改过），改完自动标「使用道具修改」；
 * - 列表上方显示「当前筛选 X 只 / 已选 Y 只」，并提供「全选全部」「只选带特长」两种全选（范围 = 当前筛选结果）；
 * - 发布后所有登录用户都能看到；同一只重复发布 = 更新原条目。
 */
export function BlessingPublishSheet({
  open,
  snapshots,
  existingKeys,
  onClose,
  onPublished,
}: BlessingPublishSheetProps) {
  const [query, setQuery] = useState('');
  const [appearance, setAppearance] = useState<'all' | 'shiny' | 'normal'>('all');
  const [specialityFilter, setSpecialityFilter] = useState('');
  const [natureFilter, setNatureFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [overrides, setOverrides] = useState<Map<string, NatureOverride>>(() => new Map());
  const [editKey, setEditKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setAppearance('all');
    setSpecialityFilter('');
    setNatureFilter('');
    setSelected(new Set());
    setOverrides(new Map());
    setEditKey(null);
    setEditDraft('');
    setSaving(false);
    setProgress('');
    setError('');
  }, [open]);

  const eligible = useMemo(
    () => blessablePetsOf(snapshots).filter((pet) => !existingKeys.has(pet.petKey)),
    [snapshots, existingKeys],
  );

  const shinyCount = useMemo(() => eligible.filter((pet) => pet.isShiny).length, [eligible]);
  const specialityOptions = useMemo(() => {
    const present = new Set(eligible.map((pet) => pet.speciality).filter(Boolean));
    const ordered = BLESSING_SPECIALITY_ORDER.filter((name) => present.has(name));
    const extra = [...present].filter((name) => !BLESSING_SPECIALITY_ORDER.includes(name)).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
    return [...ordered, ...extra];
  }, [eligible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return eligible
      .filter((pet) => {
        if (appearance === 'shiny' && !pet.isShiny) return false;
        if (appearance === 'normal' && pet.isShiny) return false;
        if (specialityFilter && pet.speciality !== specialityFilter) return false;
        if (natureFilter && pet.nature !== natureFilter) return false;
        if (!q) return true;
        return `${pet.name} ${pet.account} ${pet.nature} ${pet.speciality}`.toLowerCase().includes(q);
      })
      .sort((a, b) => (
        Number(Boolean(b.speciality)) - Number(Boolean(a.speciality))
        || a.name.localeCompare(b.name, 'zh-Hans-CN')
        || a.account.localeCompare(b.account, 'zh-Hans-CN')
        || a.petKey.localeCompare(b.petKey)
      ));
  }, [eligible, query, appearance, specialityFilter, natureFilter]);

  const shown = filtered.slice(0, MAX_SHOWN);
  const filteredWithSpeciality = useMemo(
    () => filtered.filter((pet) => Boolean(pet.speciality)).length,
    [filtered],
  );

  const selectMany = (pets: readonly BlessablePet[]) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const pet of pets) next.add(pet.petKey);
      return next;
    });
  };
  const selectAllFiltered = () => selectMany(filtered);
  const selectSpecialityFiltered = () => selectMany(filtered.filter((pet) => Boolean(pet.speciality)));
  const clearSelected = () => setSelected(new Set());

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const effectiveNature = (pet: BlessablePet): NatureOverride => {
    const override = overrides.get(pet.petKey);
    return override ?? { nature: pet.nature, natureByItem: false };
  };

  const startEdit = (pet: BlessablePet) => {
    const current = effectiveNature(pet);
    setEditKey(pet.petKey);
    setEditDraft(current.nature || allNatureNames[0] || '大胆');
  };

  const saveEdit = (pet: BlessablePet) => {
    if (!editDraft) return;
    setOverrides((prev) => {
      const next = new Map(prev);
      if (editDraft === pet.originalNature) next.delete(pet.petKey);
      else next.set(pet.petKey, { nature: editDraft, natureByItem: true });
      return next;
    });
    setEditKey(null);
    setEditDraft('');
  };

  const submit = async () => {
    const chosen = eligible.filter((pet) => selected.has(pet.petKey));
    if (chosen.length === 0 || saving) return;
    setSaving(true);
    setError('');
    const payload = chosen.map((pet) => {
      const override = overrides.get(pet.petKey);
      return toBlessingPublishInput(override ? { ...pet, nature: override.nature, natureByItem: override.natureByItem } : pet);
    });
    const published: BlessingItem[] = [];
    setProgress(`0/${payload.length}`);
    try {
      for (let i = 0; i < payload.length; i += PUBLISH_CHUNK) {
        const part = await publishBlessings(payload.slice(i, i + PUBLISH_CHUNK));
        published.push(...part);
        setProgress(`${published.length}/${payload.length}`);
      }
      onPublished(published);
    } catch (err) {
      // 分批发布中途失败：已成功的先并入列表，避免重复发布；剩余未成功的保留可重试
      if (published.length > 0) {
        setSelected((prev) => {
          const next = new Set(prev);
          for (const item of published) next.delete(item.petKey);
          return next;
        });
        onPublished(published);
      } else {
        setError(messageOf(err));
      }
    } finally {
      setSaving(false);
      setProgress('');
    }
  };

  return (
    <ModalSurface
      open={open}
      title="发布可赐福精灵"
      placement="sheet"
      size="lg"
      onClose={onClose}
      testId="blessing-publish-sheet"
      footer={(
        <button
          type="button"
          disabled={selected.size === 0 || saving}
          onClick={() => void submit()}
          data-testid="blessing-publish-submit"
          className="min-h-11 w-full rounded-full bg-ink-strong text-sm font-bold text-surface disabled:opacity-35"
        >
          {saving ? (progress ? `发布中 ${progress}` : '发布中…') : `发布所选（${selected.size}）`}
        </button>
      )}
    >
      <div className="px-4 pb-4 pt-3">
        <p className="text-[11.5px] leading-5 text-ink-soft">
          只列本机采集到的可赐福精灵（已排除传说、通行证、典藏等不能生蛋的特殊精灵）。<b>发布后所有登录用户可见</b>，可随时在列表里改性格或下架。
          性格用道具改过的，点「改性格」手动改好，会自动标注「使用道具修改」。
        </p>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索精灵 / 账号 / 性格 / 特长"
          data-testid="blessing-publish-search"
          className="mt-2.5 min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong outline-none focus:border-accent"
        />

        <div className="mt-2 grid grid-cols-3 gap-1 rounded-full bg-surface-sunken p-1" data-testid="blessing-publish-tabs">
          {([
            ['all', `全部 ${eligible.length}`],
            ['shiny', `异色 ${shinyCount}`],
            ['normal', `普通 ${eligible.length - shinyCount}`],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setAppearance(value)}
              data-testid={`blessing-publish-tab-${value}`}
              className={`min-h-8 rounded-full text-xs font-bold ${appearance === value ? 'bg-surface text-ink-strong shadow-sm' : 'text-ink-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <select
            value={specialityFilter}
            onChange={(e) => setSpecialityFilter(e.target.value)}
            aria-label="筛选特长"
            data-testid="blessing-publish-filter-speciality"
            className={`min-h-10 w-full rounded-xl border px-2 text-xs font-semibold ${specialityFilter ? 'border-accent-line bg-accent-soft text-accent-strong' : 'border-line bg-surface text-ink-strong'}`}
          >
            <option value="">全部特长</option>
            {specialityOptions.map((speciality) => <option key={speciality} value={speciality}>{speciality}</option>)}
          </select>
          <select
            value={natureFilter}
            onChange={(e) => setNatureFilter(e.target.value)}
            aria-label="筛选性格"
            data-testid="blessing-publish-filter-nature"
            className={`min-h-10 w-full rounded-xl border px-2 text-xs font-semibold ${natureFilter ? 'border-accent-line bg-accent-soft text-accent-strong' : 'border-line bg-surface text-ink-strong'}`}
          >
            <option value="">全部性格</option>
            {allNatureNames.map((nature) => <option key={nature} value={nature}>{nature}</option>)}
          </select>
        </div>

        {eligible.length > 0 ? (
          <div className="mt-2 rounded-xl border border-line bg-surface px-2.5 py-2" data-testid="blessing-publish-selectbar">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11.5px] text-ink-soft">
              <span data-testid="blessing-publish-count">
                当前筛选 <b className="text-ink-strong" data-testid="blessing-publish-filtered-count">{filtered.length}</b> 只
                {filtered.length !== eligible.length ? <span className="text-ink-muted">（可选共 {eligible.length} 只）</span> : null}
              </span>
              <span>
                已选 <b className="text-ink-strong" data-testid="blessing-publish-selected-count">{selected.size}</b> 只
                {selected.size > 0 ? (
                  <button
                    type="button"
                    onClick={clearSelected}
                    data-testid="blessing-publish-select-clear"
                    className="ml-1.5 min-h-6 font-bold text-accent-strong"
                  >
                    清空
                  </button>
                ) : null}
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={filtered.length === 0}
                onClick={selectAllFiltered}
                data-testid="blessing-publish-select-all"
                className="min-h-9 rounded-lg border border-line bg-surface px-2 text-xs font-bold text-ink-strong active:bg-surface-sunken disabled:opacity-35"
              >
                全选全部（{filtered.length}）
              </button>
              <button
                type="button"
                disabled={filteredWithSpeciality === 0}
                onClick={selectSpecialityFiltered}
                data-testid="blessing-publish-select-speciality"
                className="min-h-9 rounded-lg border border-line bg-surface px-2 text-xs font-bold text-ink-strong active:bg-surface-sunken disabled:opacity-35"
              >
                只选带特长（{filteredWithSpeciality}）
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="mt-2 text-xs font-semibold text-danger-strong" data-testid="blessing-publish-error">{error}</div>
        ) : null}

        {eligible.length === 0 ? (
          <div className="py-8 text-center text-xs leading-5 text-ink-muted" data-testid="blessing-publish-empty">
            没有可发布的精灵：已导入的账号里没有可赐福精灵（传说 / 通行证 / 典藏等不能生蛋的特殊精灵已排除），或者都已经发布过了。
          </div>
        ) : shown.length === 0 ? (
          <div className="py-8 text-center text-xs text-ink-muted" data-testid="blessing-publish-no-match">没有匹配的精灵，换个词或切换筛选试试</div>
        ) : (
          <div className="mt-2 max-h-[46vh] space-y-1.5 overflow-y-auto pr-0.5" data-testid="blessing-publish-list">
            {shown.map((pet) => {
              const effective = effectiveNature(pet);
              const on = selected.has(pet.petKey);
              const cost = blessingCostOf(pet.isShiny);
              const editing = editKey === pet.petKey;
              return (
                <div
                  key={pet.petKey}
                  data-testid={`blessing-publish-pet-${pet.petKey}`}
                  className={`rounded-xl border p-2 transition-colors ${on ? 'border-ink-strong bg-surface' : 'border-line bg-surface'}`}
                >
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={`选择 ${pet.name}`}
                      onClick={() => toggle(pet.petKey)}
                      data-testid={`blessing-publish-check-${pet.petKey}`}
                      className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${on ? 'border-ink-strong bg-ink-strong text-surface' : 'border-line-strong text-transparent'}`}
                    >
                      {on ? '✓' : ''}
                    </button>
                    <PetAvatar gameId={pet.speciesId} name={pet.name} shiny={pet.isShiny} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-ink-strong">{pet.name}</span>
                        {pet.isShiny ? (
                          <span className="rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-bold text-accent-strong">异色</span>
                        ) : speciesHasShiny(pet.speciesId) ? (
                          <span className="rounded-full bg-surface-sunken px-1.5 py-px text-[10px] font-bold text-ink-muted">原色</span>
                        ) : null}
                        <span className="text-[10px] font-semibold text-ink-faint">{cost.label}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-ink-soft">
                        <span>
                          性格：<b className="text-ink-strong" data-testid={`blessing-publish-nature-${pet.petKey}`}>{effective.nature || '—'}</b>
                        </span>
                        {effective.natureByItem ? (
                          <span className="rounded-full bg-[var(--color-info-soft)] px-1.5 py-px text-[10px] font-bold text-[var(--color-info)]" data-testid={`blessing-publish-by-item-${pet.petKey}`}>
                            使用道具修改
                          </span>
                        ) : null}
                        {effective.natureByItem && pet.originalNature && effective.nature !== pet.originalNature ? (
                          <span className="text-[10px] text-ink-faint">抓包：{pet.originalNature}</span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-muted">
                        <span>特长：<b className="font-semibold text-ink-soft">{pet.speciality || '无'}</b></span>
                        <span>三维：<b className="font-semibold text-ink-soft">{formatBlessingBonuses(pet.bonuses)}</b></span>
                        <span>{pet.account}</span>
                      </div>
                    </div>
                    {!editing ? (
                      <button
                        type="button"
                        onClick={() => startEdit(pet)}
                        data-testid={`blessing-publish-edit-${pet.petKey}`}
                        className="min-h-8 shrink-0 rounded-full border border-line px-2.5 text-[11px] font-bold text-accent-strong active:bg-surface-sunken"
                      >
                        改性格
                      </button>
                    ) : null}
                  </div>
                  {editing ? (
                    <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-surface-sunken p-1.5">
                      <select
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        data-testid="blessing-publish-nature-select"
                        className="min-h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-xs text-ink-strong"
                      >
                        {allNatureNames.map((nature) => <option key={nature} value={nature}>{nature}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={() => saveEdit(pet)}
                        data-testid="blessing-publish-nature-save"
                        className="min-h-9 rounded-lg bg-ink-strong px-2.5 text-xs font-bold text-surface"
                      >
                        确定
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEditKey(null); setEditDraft(''); }}
                        data-testid="blessing-publish-nature-cancel"
                        className="min-h-9 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink-soft"
                      >
                        取消
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
            {filtered.length > shown.length ? (
              <div className="py-1 text-center text-[11px] text-ink-muted">
                仅显示前 {shown.length} 只（共 {filtered.length} 只），用搜索或筛选缩小范围
              </div>
            ) : null}
          </div>
        )}
      </div>
    </ModalSurface>
  );
}
