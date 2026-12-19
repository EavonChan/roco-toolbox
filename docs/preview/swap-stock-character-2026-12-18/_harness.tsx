import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/ui/kit/tokens.css';
import '../../../src/ui/theme/themes.css';
import '../../../src/index.css';
import type { SpeciesEntry } from '../../../src/domain/types';
import type { EggCharacter } from '../../../src/ui/plan/eggCharacter';
import type { EggParentInfo } from '../../../src/shared/eggMatching';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../../src/shared/eggWorkflow';
import { EggCharacterSelect } from '../../../src/ui/plan/EggCharacterSelect';
import { EggStorePage } from '../../../src/ui/plan/EggStorePage';
import { useLandscape } from '../../../src/ui/useWideLandscape';
import { RailAside, RailLayout, RailNav, RailNavItem } from '../../../src/ui/primitives/RailLayout';

const species: SpeciesEntry[] = [
  { key: 'sword', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  { key: 'monkey', gameId: 3002, name: '可爱猿', number: '2', eggGroups: [2] },
  { key: 'lazy', gameId: 3003, name: '白发懒人', number: '3', eggGroups: [4] },
  { key: 'stone', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
];
const parent = (id: string, gameId: number): EggParentInfo => ({
  id, gameId, name: species.find((item) => item.gameId === gameId)?.name ?? '未知',
  nature: '平和', body: '大块头', voice: '婉转声',
});
const egg = (id: string, gameAccountKey: string, accountName: string, eggGameId: number, overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey, accountName, eggGameId,
  nature: '平和', body: '大块头', voice: '婉转声',
  provenance: 'self-bred', confidence: 'manual', kind: 'ordinary',
  status: 'available', listed: false, location: 'bag', labelSource: 'manual',
  greenNest: true, heightCm: 31, weightGrams: 18800,
  parents: { mother: parent(`${id}-m`, eggGameId), fathers: [parent(`${id}-f`, 3004)] },
  ...overrides,
});
const initial: EggWorkflowState = {
  ...emptyEggWorkflow(),
  eggs: [
    egg('shilan-1', 'uid:1', '石岚', 3001),
    egg('shilan-2', 'uid:1', '石岚', 3004),
    egg('zhaoxu-1', 'uid:2', '昭序', 3002),
  ],
};
const characters: EggCharacter[] = [
  { key: 'uid:1', name: '石岚', count: 2 },
  { key: 'uid:2', name: '昭序', count: 1 },
];

function App() {
  const [state, setState] = useState(initial);
  const [page, setPage] = useState<'mine' | 'stock'>('mine');
  const [character, setCharacter] = useState('uid:1');
  const landscape = useLandscape();
  const count = characters.find((item) => item.key === character)?.count ?? 0;
  const select = <EggCharacterSelect value={character} characters={characters} onChange={setCharacter} />;
  const stock = (
    <EggStorePage
      state={state}
      accountId="A"
      gameAccountKey={character}
      species={species}
      parentPool={[]}
      onChange={setState}
      sidePanel={landscape}
      hideBirthTab
      characterSelect={select}
    />
  );
  const mine = (
    <div className="flex flex-col gap-2">
      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
        计划收集 · 当前角色 {characters.find((item) => item.key === character)?.name}
      </div>
      <div className="grid grid-cols-4 gap-1">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex min-h-[96px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white text-[10px] text-slate-500">
            <span className="text-lg">🥚</span>计划蛋 {index + 1}
          </div>
        ))}
      </div>
    </div>
  );

  if (landscape) {
    return (
      <div className="mx-auto min-h-screen max-w-[1180px] bg-surface p-2">
        <RailLayout
          collapsed={false}
          className="egg-hub-stock-layout"
          aside={(
            <RailAside title="换蛋" hideTitle testIds={{ aside: 'egg-hub-rail' }}>
              <RailNav label="换蛋视图">
                <RailNavItem active={page === 'mine'} testId="egg-hub-tab-mine" onClick={() => setPage('mine')}>计划收集</RailNavItem>
                <RailNavItem active={false} testId="egg-hub-tab-market" onClick={() => setPage('mine')}>集市</RailNavItem>
              </RailNav>
              <RailNav label="换蛋入口">
                <RailNavItem active={page === 'stock'} title={`蛋仓 ${count}`} testId="egg-hub-entry-stock" onClick={() => setPage('stock')}>
                  蛋仓<b className="rail-nav-count">{count}</b>
                </RailNavItem>
                <RailNavItem active={false} testId="egg-hub-entry-shelf" onClick={() => setPage('mine')}>货架<b className="rail-nav-count">0</b></RailNavItem>
                <RailNavItem active={false} testId="egg-hub-entry-orders" onClick={() => setPage('mine')}>订单<b className="rail-nav-count">0</b></RailNavItem>
              </RailNav>
            </RailAside>
          )}
          testIds={{ scope: 'egg-hub-scope', main: 'egg-hub-main' }}
        >
          {page === 'stock' ? stock : mine}
        </RailLayout>
      </div>
    );
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-2 bg-surface px-3 pb-5 pt-3">
      <div className="relative grid min-w-0 grid-cols-5 overflow-hidden rounded-lg border border-slate-200 bg-white text-[11px]" data-testid="egg-hub-nav">
        <button type="button" aria-pressed={page === 'mine'} data-testid="egg-hub-tab-mine" onClick={() => setPage('mine')} className="min-h-[38px] border-r border-slate-200 font-semibold text-emerald-700">计划收集</button>
        <button type="button" data-testid="egg-hub-tab-market" onClick={() => setPage('mine')} className="min-h-[38px] border-r border-slate-200 text-slate-500">集市</button>
        <button type="button" aria-pressed={page === 'stock'} data-testid="egg-hub-entry-stock" onClick={() => setPage('stock')} className="relative z-10 flex min-h-[38px] items-center justify-center gap-0.5 border-r border-slate-200 font-semibold text-emerald-700">
          <span>蛋仓</span><b className="font-semibold tabular-nums text-emerald-700">{count}</b>
        </button>
        <button type="button" data-testid="egg-hub-entry-shelf" onClick={() => setPage('mine')} className="min-h-[38px] border-r border-slate-200 text-slate-500">货架</button>
        <button type="button" data-testid="egg-hub-entry-orders" onClick={() => setPage('mine')} className="min-h-[38px] text-slate-500">订单</button>
      </div>
      {page === 'stock' ? stock : mine}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
