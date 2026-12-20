// 从 backup-sample.json 派生一份带家园场景（meta.captureHome）的 fixture，用于 #6 复现量测。
// 只用于 docs/preview 证据，不进产品代码。
import { readFileSync, writeFileSync } from 'node:fs';

const fx = JSON.parse(readFileSync('src/domain/__fixtures__/backup-sample.json', 'utf8'));
const gameId = String(fx.meta.gameId);
const capturedAt = '2026-12-20T10:00:00.000Z';
fx.meta.captureHome = {
  schemaVersion: 1,
  gameId,
  capturedAt,
  homeLevel: 5,
  roomLevel: 2,
  residents: [
    { instanceId: '715', actorId: 'a715', name: '机械方方', gender: '母', nature: '大胆' },
    { instanceId: '716', actorId: 'a716', name: '鸭吉吉', gender: '公', nature: '固执' },
    { instanceId: '718', actorId: 'a718', name: '火花', gender: '公', nature: '认真' },
    { instanceId: '719', actorId: 'a719', name: '恶魔狼', gender: '母', nature: '固执' },
  ],
  nests: [
    { furnitureGuid: 'nest-1', configId: 1, nestType: 'normal', nestName: '小窝1', residentIds: ['715', '716'] },
    { furnitureGuid: 'nest-2', configId: 1, nestType: 'normal', nestName: '小窝2', residentIds: ['718', '719'] },
  ],
  layEggCouples: [
    { femaleActorId: 'a715', maleActorIds: ['a716'] },
    { femaleActorId: 'a719', maleActorIds: ['a718'] },
  ],
  sceneEggs: [{ actorId: 'egg-1', furnitureGuid: 'nest-1' }],
  couplesStale: false,
  snapshotKind: 'full',
};
writeFileSync(
  'docs/preview/feedback-5-6-2026-12-21/fixture-home.json',
  JSON.stringify(fx, null, 2),
);
console.log('home fixture written, gameId', gameId, 'capturedAt', capturedAt);
