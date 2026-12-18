import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/ui/kit/tokens.css';
import '../../../src/ui/theme/themes.css';
import '../../../src/index.css';
import type { SpeciesEntry } from '../../../src/domain/types';
import type { BirthRecord } from '../../../src/shared/birthLog';
import type { EggCharacter } from '../../../src/ui/plan/eggCharacter';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../../src/shared/eggWorkflow';
import { EggCharacterSelect } from '../../../src/ui/plan/EggCharacterSelect';
import { EggStorePage } from '../../../src/ui/plan/EggStorePage';

const species: SpeciesEntry[] = [
  { key: 'sword', gameId: 3001, name: '圣剑侍从', number: '1', eggGroups: [2] },
  { key: 'monkey', gameId: 3002, name: '可爱猿', number: '2', eggGroups: [2] },
  { key: 'lazy', gameId: 3003, name: '白发懒人', number: '3', eggGroups: [4] },
  { key: 'stone', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
  { key: 'fire', gameId: 3005, name: '火豆丁', number: '5', eggGroups: [2] },
];
const parent = (id: string, gameId: number, name = '') => ({ id, gameId, name, nature: '平和', body: '大块头', voice: '婉转声' });
const egg = (id: string, gameAccountKey: string, accountName: string): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey, accountName, eggGameId: 3004,
  nature: '', body: '大块头', voice: 'unknown', provenance: 'self-bred', confidence: 'unknown',
  kind: 'ordinary', status: 'available', listed: false, location: 'bag', labelSource: 'unknown',
});
const birth = (id: string, gameAccountKey: string, overrides: Partial<BirthRecord> = {}): BirthRecord => {
  const mother = parent(`${id}-m`, 3004);
  const father = parent(`${id}-f`, 3005);
  return {
    id, accountId: 'A', gameAccountKey, eggGameId: 3004, nestKey: `nest-${id}`,
    parents: { mother, fathers: [father] },
    firstSeenAt: Date.UTC(2026, 11, 18, 1, 0),
    lastConfirmedAt: Date.UTC(2026, 11, 18, 1, 0),
    takenAt: Date.UTC(2026, 11, 18, 2, 0),
    takenAtSource: 'patrol', takenAtApprox: true,
    ...overrides,
  };
};
const initial: EggWorkflowState = {
  ...emptyEggWorkflow(),
  eggs: [
    egg('shilan-1', 'uid:1', '石岚'),
    egg('zhaoxu-1', 'uid:2', '昭序'),
  ],
  birthLog: [
    birth('old-no-name', 'uid:1', {
      eggGameId: 3004,
      parents: {
        mother: parent('m-old', 3004, ''),
        fathers: [
          parent('f-old-1', 3005, ''),
          parent('f-old-2', 3003, ''),
          parent('f-old-3', 3002, ''),
        ],
      },
      greenNest: undefined,
      firstSeenAt: Date.UTC(2026, 11, 18, 1, 0),
      takenAt: Date.UTC(2026, 11, 18, 2, 10),
    }),
    birth('green-nest', 'uid:1', {
      eggGameId: 3001,
      parents: { mother: parent('m-green', 3001, ''), fathers: [parent('f-green', 3004, '')] },
      greenNest: true,
      firstSeenAt: Date.UTC(2026, 11, 18, 0, 40),
      takenAt: Date.UTC(2026, 11, 18, 1, 25),
      takenAtSource: 'capture', takenAtApprox: false,
    }),
    birth('zhaoxu-birth', 'uid:2', {
      eggGameId: 3002,
      parents: { mother: parent('m-zhaoxu', 3002, ''), fathers: [parent('f-zhaoxu', 3004, '')] },
      greenNest: false,
    }),
  ],
};
const characters: EggCharacter[] = [
  { key: 'uid:1', name: '石岚', count: 1 },
  { key: 'uid:2', name: '昭序', count: 1 },
];

function App() {
  const [state, setState] = useState(initial);
  const [character, setCharacter] = useState('uid:1');
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col gap-2 bg-surface px-3 pb-5 pt-3">
      <header className="flex items-center gap-2" data-testid="home-header" data-view="stock">
        <button type="button" className="min-h-[28px] shrink-0 px-1 text-xs text-slate-500">‹ 返回</button>
        <h1 className="min-w-0 shrink-0 text-base font-semibold text-slate-800" data-testid="home-title">生蛋记录</h1>
        <span className="flex min-w-0 items-center" data-testid="home-stock-character-slot">
          <EggCharacterSelect value={character} characters={characters} onChange={setCharacter} />
        </span>
      </header>
      <EggStorePage
        state={state}
        accountId="A"
        gameAccountKey={character}
        species={species}
        parentPool={[]}
        onChange={setState}
        birthOnly
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
