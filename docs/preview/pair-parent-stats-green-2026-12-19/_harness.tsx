import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/ui/kit/tokens.css';
import '../../../src/ui/theme/themes.css';
import '../../../src/index.css';
import type { SpeciesEntry } from '../../../src/domain/types';
import type { EggParentInfo } from '../../../src/shared/eggMatching';
import type { BirthRecord } from '../../../src/shared/birthLog';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../../src/shared/eggWorkflow';
import { EggStorePage } from '../../../src/ui/plan/EggStorePage';

const species: SpeciesEntry[] = [
  { key: 'sword', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  { key: 'monkey', gameId: 3002, name: '可爱猿', number: '2', eggGroups: [2] },
  { key: 'lazy', gameId: 3003, name: '白发懒人', number: '3', eggGroups: [4] },
  { key: 'stone', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
  { key: 'fire', gameId: 3005, name: '火豆丁', number: '5', eggGroups: [2] },
];
const parent = (id: string, gameId: number, extra: Record<string, unknown> = {}): EggParentInfo => ({
  id, gameId, name: id, nature: '平和', body: '大块头', voice: '婉转声', ...extra,
} as unknown as EggParentInfo);
const egg = (id: string): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey: 'uid:1', eggGameId: 3002,
  nature: '', body: '大块头', voice: 'unknown', provenance: 'self-bred', confidence: 'unknown',
  kind: 'ordinary', status: 'available', listed: false, location: 'bag', labelSource: 'unknown',
  heightCm: 43, weightGrams: 18800,
});
const birth = (
  id: string,
  mother: EggParentInfo,
  father: EggParentInfo,
  extra: Partial<BirthRecord> = {},
): BirthRecord => ({
  id, accountId: 'A', gameAccountKey: 'uid:1', eggGameId: 3002, nestKey: `nest-${id}`,
  parents: { mother, fathers: [father] },
  firstSeenAt: Date.UTC(2026, 11, 19, 1, 0),
  lastConfirmedAt: Date.UTC(2026, 11, 19, 1, 0),
  takenAt: Date.UTC(2026, 11, 19, 2, 0), takenAtSource: 'patrol', takenAtApprox: true,
  ...extra,
});
const initial: EggWorkflowState = {
  ...emptyEggWorkflow(),
  eggs: [egg('p1'), egg('p2'), egg('p3')],
  birthLog: [
    birth(
      'green',
      parent('石岚姆', 3002, { academy: true, nestName: '学院小窝', heightPercent: 100, weightPercent: 88.5 }),
      parent('布是石公', 3004, { heightPercent: 77.5, weightPercent: 66 }),
      { greenNest: true, firstSeenAt: Date.UTC(2026, 11, 19, 3, 0) },
    ),
    birth(
      'plain',
      parent('普窝母', 3002, { academy: false, nestName: '普通小窝', heightPercent: 55, weightPercent: 62 }),
      parent('普窝父', 3004, { heightPercent: 48, weightPercent: 51 }),
      { greenNest: false, firstSeenAt: Date.UTC(2026, 11, 19, 2, 0) },
    ),
    birth(
      'old',
      parent('旧记录母', 3002),
      parent('旧记录父', 3004),
      { greenNest: undefined, firstSeenAt: Date.UTC(2026, 11, 19, 1, 0) },
    ),
  ],
};

function App() {
  const [state, setState] = useState(initial);
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-surface px-3 pb-3 pt-3">
      <EggStorePage
        state={state}
        accountId="A"
        gameAccountKey="uid:1"
        species={species}
        parentPool={[]}
        onChange={setState}
        initialTab="pending"
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
