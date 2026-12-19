import type { DemandBody, DemandVoice } from './collectionGroups';
import type { EggParentInfo, EggParentsInfo } from './eggMatching';
import type { BodySize } from './bodySize.js';
import type { PatrolEgg, PatrolParent } from './eggPatrol';
import { ACADEMY_NEST_CONFIG_ID, ORDINARY_NEST_CONFIG_ID } from './eggPatrol';
import { averageVoice, bodyMedalOfWeight, voiceLabelOf } from './eggLabels';
import { hasAcademyParent } from './eggWorkflow';

/** 标注推理用的图鉴索引（物种→体型阈值、性格 id→名字、物种→物种名）。 */
export interface EggLabelIndex {
  bodySizeByGameId: ReadonlyMap<number, BodySize>;
  natureNameById: ReadonlyMap<number, string>;
  /** 2026-12-19：生蛋记录父母名称；可选，旧调用/测试未带时 name 留空。 */
  speciesNameByGameId?: ReadonlyMap<number, string>;
}

function natureOf(parent: PatrolParent, index?: EggLabelIndex): string {
  if (parent.natureId === null || !index) return '';
  return index.natureNameById.get(parent.natureId) ?? '';
}

function bodyOf(parent: PatrolParent, index?: EggLabelIndex): DemandBody | 'unknown' {
  if (!index || parent.speciesGameId === null) return 'unknown';
  const size = index.bodySizeByGameId.get(parent.speciesGameId);
  const label = size ? bodyMedalOfWeight(size, parent.weightKg) : '';
  return label || 'unknown';
}

function parentInfo(parent: PatrolParent, index?: EggLabelIndex): EggParentInfo {
  const academy = parent.nestConfigId === ACADEMY_NEST_CONFIG_ID;
  const ordinary = parent.nestConfigId === ORDINARY_NEST_CONFIG_ID;
  return {
    id: parent.petId,
    gameId: parent.speciesGameId ?? 0,
    name: parent.speciesGameId != null
      ? (index?.speciesNameByGameId?.get(parent.speciesGameId) ?? '')
      : '',
    nature: natureOf(parent, index),
    body: bodyOf(parent, index),
    voice: voiceLabelOf(parent.voiceDb),
    ...(parent.voiceDb != null ? { voiceDb: parent.voiceDb } : {}),
    ...(academy ? { nestName: '学院小窝', academy: true } : ordinary ? { nestName: '普通小窝' } : {}),
  };
}

/** 家园蛋 → 蛋仓父母信息（巡查 / 机器人入库共用）；生蛋记录也用它，口径只有这一份。 */
export function parentsInfo(egg: PatrolEgg, index?: EggLabelIndex): EggParentsInfo | undefined {
  const mother = egg.mother ? parentInfo(egg.mother, index) : undefined;
  const fathers = egg.fathers.map(father => parentInfo(father, index));
  if (!mother && fathers.length === 0) return undefined;
  return {
    ...(mother ? { mother } : {}),
    ...(fathers.length ? { fathers } : {}),
    confirmed: egg.biologicalParentageConfirmed,
  };
}

export interface InferredLabels {
  nature: string;
  body: DemandBody | 'unknown';
  voice: DemandVoice | 'unknown';
}

/**
 * 绿窝（学院小窝）：蛋自己或任一亲本住在学院小窝就是绿窝蛋。
 *
 * 2026-11-25 用户实证：rc「生蛋了吗」入库的蛋永远没有绿窝标记——这两条入库函数以前完全不写
 * `greenNest`。判定与展示/合并共用 `hasAcademyParent`（父母里有 `academy: true` 即可，
 * 不要求恰好一只、也不要求它有性格）。
 */
export function isGreenNestEgg(egg: PatrolEgg, parents?: EggParentsInfo): boolean {
  return egg.nestConfigId === ACADEMY_NEST_CONFIG_ID || hasAcademyParent(parents);
}

/** 由父母本推蛋的标注（与抓包导入 `homeEggAdapter` 同一套口径）。 */
export function inferEggLabels(egg: PatrolEgg, index: EggLabelIndex): InferredLabels {
  const mother = egg.mother;
  const fathers = egg.fathers;

  const motherNature = mother ? natureOf(mother, index) : '';
  const fatherNatures = fathers.map(father => natureOf(father, index));
  // 学院小窝（绿窝）那只的当前性格 100% 遗传；只有一只且它有性格时优先按它标。
  const academy = [mother, ...fathers].filter(
    (parent): parent is PatrolParent => !!parent &&
      parent.nestConfigId === ACADEMY_NEST_CONFIG_ID && !!natureOf(parent, index),
  );
  const nature = academy.length === 1
    ? natureOf(academy[0], index)
    : motherNature && fatherNatures.length > 0 &&
      fatherNatures.every(value => value === motherNature) ? motherNature : '';

  const motherBody = mother ? bodyOf(mother, index) : 'unknown';
  const fatherBodies = fathers.map(father => bodyOf(father, index));
  const body = motherBody !== 'unknown' && fatherBodies.length > 0 &&
    fatherBodies.every(value => value === motherBody) ? motherBody : 'unknown';

  let voice: DemandVoice | 'unknown' = 'unknown';
  const motherDb = mother?.voiceDb ?? null;
  const fatherDbs = fathers.map(father => father.voiceDb);
  if (typeof motherDb === 'number' && fatherDbs.length > 0 &&
    fatherDbs.every((db): db is number => typeof db === 'number')) {
    const labels = new Set(fatherDbs.map(db => voiceLabelOf(averageVoice(db, motherDb))));
    if (labels.size === 1) voice = [...labels][0] as DemandVoice | 'unknown';
  }

  return { nature, body, voice };
}
