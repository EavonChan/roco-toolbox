import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/ui/kit/tokens.css';
import '../../../src/ui/theme/themes.css';
import '../../../src/index.css';
import { emptyEggWorkflow, type EggWorkflowState, type WorkflowEgg } from '../../../src/shared/eggWorkflow';
import { EggStorePage } from '../../../src/ui/plan/EggStorePage';

const species = [
  { key: 's3002', gameId: 3002, name: '水蓝蓝', number: '2', eggGroups: [2] },
  { key: 's3004', gameId: 3004, name: '布是石', number: '4', eggGroups: [2] },
] as const;

const makeEgg = (id: string, extra: Partial<WorkflowEgg> = {}): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey: 'uid:1', eggGameId: 3002,
  nature: '平和', body: '大块头', voice: '婉转声',
  provenance: 'self-bred', confidence: 'system',
  kind: 'ordinary', status: 'available', listed: false, location: 'bag',
  labelSource: 'system',
  parents: {
    mother: { id: 'm1', gameId: 3002, name: '水蓝蓝', nature: '平和', body: '大块头', voice: '婉转声' },
    fathers: [{ id: 'f1', gameId: 3004, name: '布是石', nature: '平和', body: '大块头', voice: '婉转声' }],
  },
  heightCm: 31, weightGrams: 18800, greenNest: true,
  ...extra,
});

const initial: EggWorkflowState = {
  ...emptyEggWorkflow(),
  eggs: [
    makeEgg('sys-complete', { greenNest: true }),
    makeEgg('sys-incomplete', { voice: 'unknown', nature: '', greenNest: false }),
    makeEgg('sys-incubating', { incubating: true, greenNest: true }),
  ],
};

function Harness() {
  const [state, setState] = useState(initial);
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-surface px-4 pb-5 pt-3">
      <EggStorePage
        state={state}
        accountId="A"
        gameAccountKey="uid:1"
        species={species}
        parentPool={[]}
        onChange={setState}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Harness />);
