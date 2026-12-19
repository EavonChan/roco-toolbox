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
} as EggParentInfo);
const egg = (id: string): WorkflowEgg => ({
  id, accountId: 'A', gameAccountKey: 'uid:1', eggGameId: 3002,
  nature: '', body: '大块头', voice: 'unknown', provenance: 'self-bred', confidence: 'unknown',
  kind: 'ordinary', status: 'available', listed: false, location: 'bag', labelSource: 'unknown',
  heightCm: 43, weightGrams: 18800,
});
const record = (
  id: string,
  mother: EggParentInfo,
  father: EggParentInfo,
  extra: Partial<BirthRecord> = {},
): BirthRecord => ({
  id, accountId: 'A', gameAccountKey: 'uid:1', eggGameId: mother.gameId, nestKey: `nest-${id}`,
  parents: { mother, fathers: [father] },
  firstSeenAt: 1000, lastConfirmedAt: 1000, takenAt: 2000, takenAtSource: 'patrol', takenAtApprox: true,
  ...extra,
});
const initial: EggWorkflowState = {
  ...emptyEggWorkflow(),
  eggs: [egg('p1')],
  birthLog: [
    // 用户 12-19 清除旧缺失记录后的保留数据：只有 open 完整记录（无 takenAt）
    record(
      'new-open',
      parent('merge-m', 3002, { name: '甜田螺', nature: '固执', heightPercent: 100, weightPercent: 99.42, voiceDb: 100 }),
      parent('merge-f', 3004, { name: '克莱因龙', nature: '聪明', heightPercent: 100, weightPercent: 98.45, voiceDb: 100 }),
      { takenAt: undefined, firstSeenAt: 3000, lastConfirmedAt: 3000, greenNest: true },
    ),
    // 兼容验证：仍存在的旧无高重记录显示高—/重—（正式库已清掉此类脏记录）
    record(
      'old-only',
      parent('old-m', 3002, { name: '旧记录母', heightPercent: undefined, weightPercent: undefined }),
      parent('old-f', 3004, { name: '旧记录父', heightPercent: undefined, weightPercent: undefined }),
      { firstSeenAt: 1000, lastConfirmedAt: 1000, takenAt: 1100 },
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
