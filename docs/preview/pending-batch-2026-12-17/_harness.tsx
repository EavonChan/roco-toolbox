import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/ui/kit/tokens.css';
import '../../../src/ui/theme/themes.css';
import '../../../src/index.css';
const species = [
  { key: 's3002', gameId: 3002, name: '水蓝蓝', number: '2', eggGroups: [2] },
  { key: 's3004', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
  { key: 's3001', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  { key: 's3003', gameId: 3003, name: '白发懒人', number: '3', eggGroups: [4] },
] as const;
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../../src/shared/eggWorkflow';
import { EggStorePage } from '../../../src/ui/plan/EggStorePage';
import type { ParentPoolPet } from '../../../src/ui/plan/EggParentPicker';
import type { ManualPairRecord } from '../../../src/api/manualPairs';

const params = new URLSearchParams(location.search);
const empty = params.get('empty') === '1';
const wrong = params.get('wrong') === '1';
const left = params.get('left') === '1';

const parent = (id: string, gameId: number, gender: '公' | '母' | '未知', name: string): ParentPoolPet => ({
  id, gameId, name, gender, nature: gender === '母' ? '平和' : '固执', body: '大块头', voice: '婉转声',
  voiceDb: gender === '母' ? 100 : -96, heightPercent: 100, weightPercent: 100,
});

const pool: ParentPoolPet[] = [
  parent('monkey-m', 3002, '母', '可爱猿 · 母'),
  parent('monkey-m2', 3002, '母', '可爱猿 · 母二'),
  parent('stone-f', 3004, '公', '布是石 · 公'),
  parent('stone-f2', 3004, '公', '布是石 · 公二'),
  parent('m1', 3001, '母', '圣剑侍从 · 母'),
  parent('u1', 3002, '未知', '可爱猿 · 未知'),
];

const mkEgg = (id: string, eggGameId: number, extra: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey: 'uid:1', eggGameId,
  nature: '', body: '大块头', voice: 'unknown', provenance: 'self-bred', confidence: 'unknown',
  kind: 'ordinary', status: 'available', listed: false, location: 'bag', labelSource: 'unknown',
  heightCm: 31, weightGrams: 18800, ...extra,
});

const initial: EggWorkflowState = {
  ...emptyEggWorkflow(),
  eggs: [
    mkEgg('p1', 3002), mkEgg('p2', 3002), mkEgg('p3', 3002),
    ...(wrong ? [mkEgg('wrong', 3001)] : []),
    ...(left ? [mkEgg('left1', 3003, { body: '小不点' }), mkEgg('left2', 3003, { body: '小不点' })] : []),
  ],
  birthLog: empty ? [] : [
    { id: 'br1', accountId: 'A', gameAccountKey: 'uid:1', eggGameId: 3002, nestKey: 'n1',
      parents: { mother: parent('monkey-m', 3002, '母', '可爱猿 · 母'), fathers: [parent('stone-f', 3004, '公', '布是石 · 公')] },
      firstSeenAt: Date.now() - 60000, lastConfirmedAt: Date.now() - 30000, takenAt: Date.now() - 10000, takenAtSource: 'patrol', takenAtApprox: true },
    { id: 'br2', accountId: 'A', gameAccountKey: 'uid:1', eggGameId: 3002, nestKey: 'n2',
      parents: { mother: parent('monkey-m2', 3002, '母', '可爱猿 · 母二'), fathers: [parent('stone-f2', 3004, '公', '布是石 · 公二')] },
      firstSeenAt: Date.now() - 50000, lastConfirmedAt: Date.now() - 20000, takenAt: Date.now() - 9000, takenAtSource: 'patrol', takenAtApprox: true },
  ],
};


function Harness() {
  const [state, setState] = useState(initial);
  const [pairs, setPairs] = useState<ManualPairRecord[]>([]);
  return (
    <EggStorePage
      state={state}
      accountId="A"
      gameAccountKey="uid:1"
      species={species}
      parentPool={pool}
      manualPairs={pairs}
      onSaveManualPair={async (input) => {
        const record: ManualPairRecord = {
          id: `local-${pairs.length + 1}`, gameAccountKey: 'uid:1', ...input,
          createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null,
        };
        setPairs((current) => [record, ...current]);
        return record;
      }}
      onDeleteManualPair={async (id) => setPairs((current) => current.filter((row) => row.id !== id))}
      onChange={setState}
    />
  );
}

createRoot(document.getElementById('root')!).render(<Harness />);





