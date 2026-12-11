import { useEffect, useMemo, useState } from 'react';
import type { SpeciesEntry } from '../../domain/types';
import type { EggParentInfo, EggParentsInfo } from '../../shared/eggMatching';
import { PairingPetCard, type PairCardPet } from '../NestPlanCard';
import { Button } from '../primitives/Button';
import { ModalSurface } from '../primitives/ModalSurface';

/**
 * 选择亲本弹窗（2026-12-10 用户确认口径）。
 *
 * 只做「从已采集的精灵里挑一对父母」：母本限定同物种（`gameId === egg.eggGameId`），
 * 种公只列与所选母本**有共同蛋组**的精灵（图鉴 `eggGroups` 求交集，与 `eggStoreView`
 * 里的 `shareEggGroup` 同一判据，本文件不引用那个模块，避免把展示模型拉进弹窗）。
 * 换母本后若已选种公与新母本不同组，种公清空，避免留下「配不出的组合」。
 *
 * 选项就是家园页那套精灵卡（`PairingPetCard`，2026-12-10 用户口径）：
 * 一张一行、撑满宽度；名字 / 性格 / 分贝 / 身高 / 体重 / 奖牌都在卡上，不再另写一行摘要。
 *
 * 结果只回给调用方，落库由页面决定（详情弹窗里先记内存，点「完成」才写）。
 */
export interface EggParentPickerProps {
  open: boolean;
  /** 待标注蛋的物种：母本只从这里开始选。 */
  eggGameId: number;
  species: readonly SpeciesEntry[];
  /** 已采集到的精灵池（父 / 母都从这里挑）。 */
  pool: readonly ParentPoolPet[];
  onCancel: () => void;
  onConfirm: (parents: EggParentsInfo) => void;
}

/**
 * 「选择亲本」候选池里的一只精灵（2026-12-10 用户口径）。
 *
 * 在 `EggParentInfo` 的基础上补齐家园精灵卡（`PairingPetCard`）要展示的个体字段；
 * 旧调用方（生蛋记录的父母、手工标注）只有基础字段时，这些都按缺省处理。
 */
export interface ParentPoolPet extends EggParentInfo {
  /** 性别：缺省按「未知」展示。 */
  gender?: '公' | '母' | '未知';
  voiceDb?: number | null;
  medalBody?: string | null;
  heightPercent?: number | null;
  weightPercent?: number | null;
}

const eggGroupsOf = (gameId: number, species: readonly SpeciesEntry[]): number[] =>
  species.find((entry) => entry.gameId === gameId)?.eggGroups ?? [];

function shareEggGroup(motherGameId: number, fatherGameId: number, species: readonly SpeciesEntry[]): boolean {
  const mother = eggGroupsOf(motherGameId, species);
  const father = eggGroupsOf(fatherGameId, species);
  return mother.length > 0 && father.length > 0 && mother.some((group) => father.includes(group));
}

/** 拿不到的数据写「未知」，不猜。 */
const knownText = (value: string | undefined): string => {
  if (typeof value !== 'string') return '未知';
  const trimmed = value.trim();
  return trimmed && trimmed !== 'unknown' ? trimmed : '未知';
};

const parentNameOf = (item: EggParentInfo): string => item.name.trim() || `精灵 ${item.id}`;

/** 这个号已收齐哪些蛋组：选择亲本弹窗不参与收集度，固定空集合（模块级，别每次 render 新建）。 */
const NO_COLLECTED_GROUPS: ReadonlySet<number> = new Set();

/** 候选池的一只 → 家园精灵卡的数据（id 当 key，缺省性别「未知」）。 */
const cardOf = (item: ParentPoolPet): PairCardPet => ({
  key: item.id,
  gameId: item.gameId,
  name: parentNameOf(item),
  gender: item.gender ?? '未知',
  nature: knownText(item.nature),
  voiceDb: item.voiceDb ?? null,
  medalBody: item.medalBody ?? null,
  heightPercent: item.heightPercent ?? null,
  weightPercent: item.weightPercent ?? null,
});

export function EggParentPicker({ open, eggGameId, species, pool, onCancel, onConfirm }: EggParentPickerProps) {
  const [motherId, setMotherId] = useState<string | null>(null);
  const [fatherId, setFatherId] = useState<string | null>(null);

  // 每次打开都从「没选」开始：上一次取消的半成品不能带进下一次。
  useEffect(() => {
    if (open) {
      setMotherId(null);
      setFatherId(null);
    }
  }, [open, eggGameId]);

  const mothers = useMemo(
    () => pool.filter((item) => item.gameId === eggGameId && item.gender === '母'),
    [pool, eggGameId],
  );
  const mother = motherId ? mothers.find((item) => item.id === motherId) ?? null : null;
  const fathers = useMemo(
    () => (mother
      ? pool.filter((item) => item.gender === '公' && item.id !== mother.id && shareEggGroup(mother.gameId, item.gameId, species))
      : []),
    [pool, mother, species],
  );
  const father = fatherId ? fathers.find((item) => item.id === fatherId) ?? null : null;

  const selectMother = (item: ParentPoolPet) => {
    setMotherId(item.id);
    // 换母本：已选种公与新母本不同组（或就是同一只 / 已不是公）→ 清空种公。
    if (fatherId) {
      const current = pool.find((candidate) => candidate.id === fatherId);
      if (!current || current.gender !== '公' || current.id === item.id || !shareEggGroup(item.gameId, current.gameId, species)) setFatherId(null);
    }
  };

  /** 一个选项：外层按钮保留 testid / 选中态，里面直接是家园精灵卡（一张一行、撑满）。 */
  const optionOf = (
    item: ParentPoolPet,
    active: boolean,
    testId: 'picker-mother-option' | 'picker-father-option',
    onPick: (item: ParentPoolPet) => void,
  ) => (
    <div
      key={item.id}
      role="button"
      tabIndex={0}
      data-testid={testId}
      data-parent-id={item.id}
      aria-pressed={active}
      onClick={() => onPick(item)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onPick(item);
        }
      }}
      className={`w-full min-w-0 rounded-xl text-left${active ? ' ring-2 ring-emerald-500' : ''}`}
    >
      <PairingPetCard pet={cardOf(item)} collectedGroupIds={NO_COLLECTED_GROUPS} statsWide />
    </div>
  );

  return (
    <ModalSurface
      open={open}
      title="选择亲本"
      size="lg"
      testId="egg-parent-picker"
      onClose={onCancel}
      footer={(
        <div className="flex justify-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={onCancel}>取消</Button>
          <Button
            size="sm"
            data-testid="picker-confirm"
            disabled={!mother || !father}
            onClick={() => {
              if (!mother || !father) return;
              onConfirm({ mother, fathers: [father] });
            }}
          >
            确认这对父母
          </Button>
        </div>
      )}
    >
      <div className="flex flex-col gap-2 p-3 text-sm">
        <div className="grid grid-cols-2 items-stretch gap-2">
          <section data-testid="picker-mother-section" className="flex h-full min-w-0 flex-col gap-1.5">
            <h3 className="text-[10px] font-semibold text-slate-600">母本</h3>
            {mothers.length ? (
              <div className="flex flex-col gap-1.5">
                {mothers.map((item) => optionOf(item, item.id === motherId, 'picker-mother-option', selectMother))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-slate-200 p-2 text-[10px] text-slate-400">
                这个号里没有该物种的母本 · 去「收集」确认公母标注
              </p>
            )}
          </section>
          <section data-testid="picker-father-section" className="flex h-full min-w-0 flex-col gap-1.5 border-l border-slate-400 pl-2">
            <h3 className="text-[10px] font-semibold text-slate-600">种公</h3>
            {mother && fathers.length ? (
              <div className="flex flex-col gap-1.5">
                {fathers.map((item) => optionOf(item, item.id === fatherId, 'picker-father-option', (picked) => setFatherId(picked.id)))}
              </div>
            ) : null}
            {mother && !fathers.length ? (
              <p data-testid="picker-father-empty" className="rounded-lg border border-dashed border-slate-200 p-2 text-[10px] text-slate-400">
                这个号里没有同蛋组的公本 · 去「收集」确认公母标注
              </p>
            ) : null}
          </section>
        </div>
      </div>
    </ModalSurface>
  );
}
