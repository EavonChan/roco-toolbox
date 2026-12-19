import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/ui/kit/tokens.css';
import '../../../src/ui/theme/themes.css';
import '../../../src/index.css';
import type { SpeciesEntry } from '../../../src/domain/types';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../../src/shared/eggWorkflow';
import { EggStorePage } from '../../../src/ui/plan/EggStorePage';
import type { ParentPoolPet } from '../../../src/ui/plan/EggParentPicker';

const species: SpeciesEntry[] = [
  { key: 'sword', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  { key: 'monkey', gameId: 3002, name: '可爱猿', number: '2', eggGroups: [2] },
  { key: 'lazy', gameId: 3003, name: '白发懒人', number: '3', eggGroups: [4] },
  { key: 'stone', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
  { key: 'fire', gameId: 3005, name: '火豆丁', number: '5', eggGroups: [2] },
];
const egg = (id: string, eggGameId: number, overrides: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey: 'uid:1',
  eggGameId, nature: '固执', body: '大块头', voice: 'unknown',
  provenance: 'self-bred', confidence: 'unknown', kind: 'ordinary',
  status: 'available', listed: false, location: 'bag', labelSource: 'unknown',
  heightCm: 43, weightGrams: 18800, greenNest: id.endsWith('-green') ? true : false,
  ...overrides,
});
const names = [3002, 3001, 3004, 3002, 3003, 3001, 3004, 3005, 3002, 3003, 3001, 3005];
const initial: EggWorkflowState = {
  ...emptyEggWorkflow(),
  eggs: names.flatMap((eggGameId, index) => [
    egg(`p-${index}-a`, eggGameId, { nature: index % 3 === 0 ? '平和' : '固执' }),
    egg(`p-${index}-b-${index % 4 === 1 ? 'green' : 'plain'}`, eggGameId, {
      heightCm: 31 + index, weightGrams: 18800 + index * 10,
    }),
  ]),
};
const parentPool: ParentPoolPet[] = [
  { id: 'm3', gameId: 3002, name: '母三', gender: '母', nature: '平和', body: '大块头', voice: '婉转声', voiceDb: 100, medalBody: '大块头', heightPercent: 100, weightPercent: 100 },
  { id: 'f1', gameId: 3005, name: '种公一', gender: '公', nature: '固执', body: '大块头', voice: '婉转声', voiceDb: 100, medalBody: '大块头', heightPercent: 80, weightPercent: 60 },
];

function App() {
  const [state, setState] = useState(initial);
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-surface px-3 pb-3 pt-3">
      <EggStorePage
        state={state}
        accountId="A"
        gameAccountKey="uid:1"
        species={species}
        parentPool={parentPool}
        onChange={setState}
        initialTab="pending"
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
