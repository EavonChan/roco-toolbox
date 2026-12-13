import { createRoot } from 'react-dom/client';
import '../../../src/index.css';
import { EggGroupCard } from '../../../src/ui/plan/EggGroupCard';

const group = {
  key: 'species:3049',
  eggGameId: 3049,
  items: [],
  count: 5,
  selfProduced: 3,
  greenNest: 1,
  listed: 1,
  reserved: 0,
  claimPending: 1,
  bag: 3,
  home: 2,
  availableBag: 1,
  annotated: 2,
  natures: [],
  natureSections: [],
  latestConfirmedAt: 1,
};

createRoot(document.getElementById('root')!).render(
  <div className="w-[120px] bg-white p-2">
    <EggGroupCard group={group} total={5} name={() => '白发懒人'} expanded={false} onToggle={() => undefined} />
  </div>,
);
