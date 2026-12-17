import type { SpeciesEntry } from '../../domain/types';
import { bodyMedalIconByLabel, petBodyMedalIcon, petVoiceMedalIcon, voiceMedalName } from '../../domain/petIcons';
import { groupName } from '../NestPlanCard';
import { PetCardPortrait } from '../PetCardPortrait';
import type { ParentPoolPet } from './EggParentPicker';

/**
 * 待标注批量配对里的父母卡：直接复用竖屏精灵卡（PetCardPortrait，头像 58 / 名字 /
 * 性别+性格 / 蛋组 / 奖牌 / 声音·高·重一行），不另画一套简化卡（AC-B0c）。
 */
export function PendingParentCard({
  pet,
  role,
  species,
  testId = 'pending-parent-card',
}: {
  pet: ParentPoolPet;
  role: '母本' | '种公';
  species: readonly SpeciesEntry[];
  testId?: string;
}) {
  const groups = (species.find((entry) => entry.gameId === pet.gameId)?.eggGroups ?? [])
    .filter((groupId) => groupId >= 2 && groupId <= 15)
    .map((groupId) => groupName(groupId));
  const bodyIcon = petBodyMedalIcon(pet.medalBody ?? pet.body, pet.weightPercent)
    ?? bodyMedalIconByLabel(pet.body);
  const voiceIcon = petVoiceMedalIcon(pet.voiceDb);
  const voiceText = typeof pet.voiceDb === 'number'
    ? `${pet.voiceDb}dB`
    : pet.voice && pet.voice !== 'unknown'
      ? pet.voice
      : '—';
  const height = typeof pet.heightPercent === 'number' ? `高${pet.heightPercent}%` : '高—';
  const weight = typeof pet.weightPercent === 'number' ? `重${pet.weightPercent}%` : '重—';
  return (
    <div className="pending-parent-card min-w-0" data-testid={testId} data-parent-id={pet.id}>
      <PetCardPortrait
        name={pet.name}
        gender={pet.gender ?? '未知'}
        avatarGameId={pet.gameId}
        isShiny={false}
        eggGroups={groups}
        labelUnit="eggGroup"
        showEggGroups
        nature={pet.nature}
        bodyIcon={bodyIcon}
        bodyName={pet.medalBody ?? pet.body ?? null}
        voiceIcon={voiceIcon}
        voiceName={voiceMedalName(pet.voiceDb) ?? pet.voice ?? null}
        raritySrc={null}
        rarityName={null}
        detailText={`${voiceText} / ${height} / ${weight}`}
        detailTestId="pending-stat-line"
        accountLine={`${role} · 主号`}
        boxLine=""
        position=""
      />
    </div>
  );
}
