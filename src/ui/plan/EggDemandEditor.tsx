import { useState } from 'react';
import type { ReactNode } from 'react';
import { DEMAND_ALERT_DAILY_LIMIT, DEMAND_BUDGET_MAX, type EggDemand } from '../../shared/eggMatching';
import { DEMAND_BODIES, DEMAND_VOICES, DEMAND_NATURE_MAX, type DemandBody, type DemandVoice } from '../../shared/collectionGroups';
import { ModalSurface } from '../primitives/ModalSurface';
import { Button } from '../primitives/Button';
import { NatureChips } from '../primitives/NatureChips';
import { BODY_LABELS, VOICE_LABELS } from '../DemandPublishSheet';
import { bodyMedalIconByLabel, voiceMedalIconByLabel } from '../../domain/petIcons';
import { newUuid } from '../../shared/uuid';

export type EggDemandDraft = Pick<
  EggDemand,
  'id' | 'eggGameId' | 'natures' | 'body' | 'voice' | 'quantity' | 'greenNest'
> & {
  /** null = 不限预算（新客户端清空预算时显式传 null；旧客户端不带字段保留旧值）。 */
  budgetPoints?: number | null;
  notifyEnabled?: boolean;
};

export interface EggDemandSpeciesOption {
  gameId: number;
  name: string;
}

export function EggDemandEditor({ demand, busy, onSave, onClose, inline = false, extraActions, leadingActions, initialEggGameId, initialNatures, speciesOptions }: {
  /** 2026-12-08：嵌在需求详情里直接展示，不再弹第二个悬浮窗 */
  inline?: boolean;
  /** 内联模式下排在「保存调整」后面的动作（去集市筛选） */
  extraActions?: ReactNode;
  /** 内联模式下排在最左侧的动作（撤回） */
  leadingActions?: ReactNode;
  demand: EggDemand | null; busy: boolean;
  onSave: (drafts: EggDemandDraft[]) => Promise<void>; onClose: () => void;
  /** 2026-12-23 M3：「发布想收」预填物种（新建需求时用）。 */
  initialEggGameId?: number | null;
  initialNatures?: readonly string[];
  /** 新建需求时可选物种（来自换蛋页现有图鉴 species）。 */
  speciesOptions?: readonly EggDemandSpeciesOption[];
}) {
  const [drafts,setDrafts]=useState<Record<number,{id:string;natures:string[];quantity:number}>>(() => {
    if (demand) return { [demand.eggGameId]: { id: demand.id, natures: [...demand.natures], quantity: demand.quantity } };
    if (typeof initialEggGameId === 'number' && Number.isSafeInteger(initialEggGameId) && initialEggGameId > 0) {
      return {
        [initialEggGameId]: {
          id: newUuid(),
          natures: [...new Set((initialNatures ?? []).filter((n) => typeof n === 'string' && n.trim()))],
          quantity: 1,
        },
      };
    }
    return {};
  });
  const [newEggId, setNewEggId] = useState<number | null>(() =>
    demand ? demand.eggGameId
      : typeof initialEggGameId === 'number' && Number.isSafeInteger(initialEggGameId) && initialEggGameId > 0
        ? initialEggGameId
        : null,
  );
  const [body, setBody] = useState<DemandBody>(demand?.body ?? '大块头');
  const [voice, setVoice] = useState<DemandVoice>(demand?.voice ?? '婉转声');
  const [green,setGreen]=useState(demand?.greenNest??false);
  const [budget, setBudget] = useState(demand?.budgetPoints != null ? String(demand.budgetPoints) : '');
  const [notify, setNotify] = useState(demand?.notifyEnabled === true);
  const [error, setError] = useState('');
  const activeEggId = demand ? demand.eggGameId : newEggId;
  const budgetRaw = budget.trim();
  const budgetValue = budgetRaw === '' ? null : /^\d{1,3}$/.test(budgetRaw) ? Number(budgetRaw) : Number.NaN;
  const budgetInvalid = budgetValue !== null && (!Number.isFinite(budgetValue) || budgetValue < 0 || budgetValue > DEMAND_BUDGET_MAX);
  /** 只有进行中的需求可开启到货提醒；已有已满/已撤回需求不给开关（服务端同样拒绝）。 */
  const canNotify = demand ? demand.status === 'open' : true;
  const notifyValue = canNotify && notify;
  const selected=Object.entries(drafts).filter(([id,d])=>d.natures.length>0 || Number(id)===demand?.eggGameId);
  const toggle=(id:number,nature:string)=>setDrafts(current=>{const old=current[id]??{id:newUuid(),natures:[],quantity:1};return {...current,[id]:{...old,natures:old.natures.includes(nature)?old.natures.filter(n=>n!==nature):old.natures.length<DEMAND_NATURE_MAX?[...old.natures,nature]:old.natures}};});
  const activeDraft = activeEggId != null ? drafts[activeEggId] : undefined;
  const changeSpecies = (nextId: number) => {
    if (demand || !Number.isSafeInteger(nextId) || nextId <= 0) return;
    setDrafts((current) => {
      const previous = activeEggId != null ? current[activeEggId] : undefined;
      return {
        [nextId]: {
          id: previous?.id ?? newUuid(),
          natures: previous?.natures ?? [],
          quantity: previous?.quantity ?? 1,
        },
      };
    });
    setNewEggId(nextId);
  };
  const saveDrafts = (items: EggDemandDraft[]) =>
    onSave(items.map((item) => ({
      ...item,
      budgetPoints: budgetInvalid ? null : budgetValue,
      notifyEnabled: notifyValue,
    })));
  const canSave = selected.length>0 && selected.length<=50 && !budgetInvalid && !selected.some(([,d])=>!Number.isInteger(d.quantity)||d.quantity<1||d.quantity>99);
  const footerNode = (
    <div className={inline ? 'flex gap-2 -ml-[103px]' : 'flex gap-2'}>{leadingActions}<Button variant="secondary" onClick={onClose}>取消</Button>{extraActions}<Button className="!min-h-[28px] !whitespace-nowrap !px-2 !text-[11px]" busy={busy} disabled={!canSave}
      onClick={() => { setError(''); void Promise.resolve(saveDrafts(selected.map(([egg,d])=>({...d,eggGameId:Number(egg),body,voice,greenNest:green})))).catch(e => setError(e instanceof Error ? e.message : '发布失败')); }}>
      {demand ? '保存调整' : '发布需求'+(selected.length?' · '+selected.length:'')}</Button>{demand ? <Button
      variant="secondary"
      data-testid="demand-quantity-plus"
      className="ml-auto !px-2 !whitespace-nowrap"
      onClick={() => {
        if (!demand) return;
        const picked = drafts[demand.eggGameId]?.natures ?? [];
        if (!picked.length) return;
        setError('');
        void Promise.resolve(saveDrafts(
          picked.map((nature) => ({
            id: newUuid(),
            eggGameId: demand.eggGameId,
            natures: [nature],
            body,
            voice,
            quantity: 1,
            greenNest: green,
          })),
        )).catch((e) => setError(e instanceof Error ? e.message : '新增需求失败'));
      }}
      disabled={!activeDraft?.natures.length || budgetInvalid}
    >{`+${activeDraft?.natures.length ?? 0}条需求`}</Button> : null}</div>);
  const medalButton = (key: string, label: string, icon: string | null, active: boolean, onPick: () => void) => (
    <button
      key={key}
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onPick}
      className={`flex size-7 items-center justify-center rounded border ${active ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 bg-white'}`}
    >
      {icon ? <img src={icon} alt={label} className="size-4 object-contain" /> : <span className="text-[9px] text-slate-500">{label}</span>}
    </button>
  );
  const contentNode = (
    <div className={inline ? 'flex flex-col gap-2 pt-0 px-3 pb-3' : 'flex flex-col gap-2 p-3'} data-testid="demand-editor-content">
      {demand ? null : (
        <label className="flex items-center gap-1 text-[11px] text-slate-700" data-testid="demand-editor-species-row">
          <span>想收物种</span>
          {speciesOptions && speciesOptions.length > 0 ? (
            <select
              data-testid="demand-species-select"
              className="min-h-[28px] min-w-0 flex-1 rounded border border-slate-200 bg-white px-1 text-[11px]"
              value={activeEggId != null ? String(activeEggId) : ''}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isSafeInteger(value) && value > 0) changeSpecies(value);
              }}
            >
              <option value="" disabled>选择想收的精灵</option>
              {speciesOptions.map((entry) => (
                <option key={entry.gameId} value={entry.gameId}>{entry.name}</option>
              ))}
              {activeEggId != null && !speciesOptions.some((entry) => entry.gameId === activeEggId) ? (
                <option value={activeEggId}>{`物种 #${activeEggId}`}</option>
              ) : null}
            </select>
          ) : (
            <span data-testid="demand-editor-species">
              {activeEggId != null ? `物种 #${activeEggId}` : '未选择物种'}
            </span>
          )}
        </label>
      )}
      {/* 2026-12-08 标注：八大性格常显，其余默认折叠；2026-12-12 抽成共用 NatureChips */}
      <NatureChips
        testIdPrefix="demand-nature"
        value={activeDraft?.natures ?? []}
        onToggle={(nature) => { if (activeEggId != null) toggle(activeEggId, nature); }}
        greenNest={{ value: green, onChange: setGreen }}
      />
      {/* 2026-12-08 标注：体型 / 声音改成奖牌选择 */}
      <div className="flex flex-wrap items-center gap-1">
        {DEMAND_BODIES.filter((value) => value !== '').map((value) =>
          medalButton(value, BODY_LABELS[value], bodyMedalIconByLabel(BODY_LABELS[value]), body === value, () => setBody(value)),
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {DEMAND_VOICES.filter((value) => value !== '').map((value) =>
          medalButton(value, VOICE_LABELS[value], voiceMedalIconByLabel(VOICE_LABELS[value]), voice === value, () => setVoice(value)),
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="demand-alert-controls">
        <label className="flex items-center gap-1 text-[11px] text-slate-700" htmlFor="demand-budget-input">
          <span>预算上限（分，选填）</span>
          <input
            id="demand-budget-input"
            data-testid="demand-budget-input"
            type="number"
            inputMode="numeric"
            min={0}
            max={DEMAND_BUDGET_MAX}
            step={1}
            value={budget}
            placeholder="不限"
            className="w-16 rounded border border-slate-200 bg-white px-1 py-0.5 text-[11px]"
            onChange={(event) => {
              setBudget(event.target.value);
              setError('');
            }}
          />
        </label>
        {budgetRaw === '0' ? <span className="text-[10px] text-emerald-700" data-testid="demand-budget-zero-hint">0 = 只接受免费赠送</span> : null}
        <label className="flex items-center gap-1 text-[11px] text-slate-700">
          <input
            type="checkbox"
            data-testid="demand-notify-toggle"
            checked={notifyValue}
            disabled={!canNotify}
            onChange={(event) => { setNotify(event.target.checked); setError(''); }}
          />
          到货/降价提醒
        </label>
      </div>
      {canNotify ? (
        <p className="text-[10px] leading-4 text-slate-600" data-testid="demand-notify-hint">
          开启后，新上架或降价到预算内的匹配挂单会提醒你；同一挂单同一价位只提醒一次，每日最多 {DEMAND_ALERT_DAILY_LIMIT} 条。
        </p>
      ) : null}
      {budgetInvalid ? <p role="alert" className="text-xs text-rose-600" data-testid="demand-budget-error">预算需为 0–999 的整数</p> : null}
      {error ? <p role="alert" className="text-xs text-rose-600">{error}</p> : null}
    </div>
  );
  if (inline) {
    return (
      <div className="flex flex-col gap-2" data-testid="demand-editor-inline">
        {contentNode}
        {footerNode}
      </div>
    );
  }
  return (
    <ModalSurface open title={demand ? '调整需求' : '添加想收'} onClose={onClose} size="lg" footer={footerNode}>
      {contentNode}
    </ModalSurface>
  );
}
