import { describe, expect, test } from 'vitest';
import type { AccountSnapshot } from './parseBackup';
import type { OwnedPet } from './types';
import {
  autoRareEvents,
  beijingDateTime,
  beijingToIso,
  isAutoRarePet,
  isPrismBallName,
  isWildSource,
  listWildShinyCandidates,
  mergeRareEvents,
  pickedEntryOf,
  worldAccountOf,
} from './rareCalendar';
import { rareShinyChainOf, searchRareShinySpecies } from './rareSpeciesSearch';
import { RARE_SHINY_CHAINS } from '../data/rareShinySpecies';

const pet = (over: Partial<OwnedPet>): OwnedPet => ({
  gameId: 3345,
  name: '蓝珠天鹅',
  captureId: 'capture_1_1',
  gender: '母',
  nature: '天真',
  voiceDb: 0,
  medalBody: '',
  isShiny: false,
  account: '哈基米',
  ...over,
});

const snapshot = (accountName: string, pets: OwnedPet[]): AccountSnapshot => ({
  accountName,
  gameId: 1,
  exportedAt: '2026-12-26T00:00:00.000Z',
  importedAt: '2026-12-26T00:00:00.000Z',
  pets,
  eggs: [],
});

describe('rareCalendar 口径', () => {
  test('野外来源：sourceTypeId 1/2 或文本以「野外」开头', () => {
    expect(isWildSource({ sourceTypeId: 1 })).toBe(true);
    expect(isWildSource({ sourceTypeId: 2 })).toBe(true);
    expect(isWildSource({ sourceType: '野外捕捉·他人世界' })).toBe(true);
    expect(isWildSource({ sourceTypeId: 3, sourceType: '孵蛋所得' })).toBe(false);
    expect(isWildSource({})).toBe(false);
  });

  test('棱镜球系列按球名含「棱镜」识别（含 S5 赛季棱镜球）', () => {
    expect(isPrismBallName('棱镜球')).toBe(true);
    expect(isPrismBallName('S5赛季棱镜球')).toBe(true);
    expect(isPrismBallName('铅绘棱镜球')).toBe(true);
    expect(isPrismBallName('S5赛季球')).toBe(false);
    expect(isPrismBallName(undefined)).toBe(false);
  });

  test('自动入历：野外 + 炫彩 + 非棱镜 + 有获得时间；时间换算成北京时间', () => {
    const ok = pet({ captureId: 'c1', isColorful: true, sourceTypeId: 1, sourceType: '野外捕捉·自己世界', acquisitionBallName: '国王球', obtainedAt: '2026-10-29T13:51:30.000Z', acquisitionLevel: 41, acquisitionLocationName: '奥贝斯坦湖' });
    expect(isAutoRarePet(ok)).toBe(true);
    const [ev] = autoRareEvents([snapshot('哈基米', [ok])]);
    expect(ev.id).toBe('auto:哈基米:c1');
    expect(ev.kind).toBe('炫彩');
    expect(ev.date).toBe('2026-10-29');
    expect(ev.time).toBe('21:51:30');
    expect(ev.location).toBe('奥贝斯坦湖');
    expect(ev.ballLabel).toBe('国王球');

    // 棱镜球炫彩 → 不算大世界自然刷新
    expect(isAutoRarePet(pet({ isColorful: true, sourceTypeId: 1, acquisitionBallName: 'S5赛季棱镜球', obtainedAt: '2026-12-26T11:08:03.000Z' }))).toBe(false);
    // 孵蛋所得炫彩 → 不算
    expect(isAutoRarePet(pet({ isColorful: true, sourceTypeId: 3, sourceType: '孵蛋所得', acquisitionBallName: '普通咕噜球', obtainedAt: '2026-12-01T00:00:00.000Z' }))).toBe(false);
    // 纯异色 → 不自动入历
    expect(isAutoRarePet(pet({ isShiny: true, isColorful: false, sourceTypeId: 1, acquisitionBallName: '失重球', obtainedAt: '2026-10-29T03:03:29.000Z' }))).toBe(false);
    // 没有获得时间 → 无法落日历
    expect(isAutoRarePet(pet({ isColorful: true, sourceTypeId: 1, acquisitionBallName: '国王球' }))).toBe(false);
  });

  test('异色+炫彩双标且非棱镜球野外 → 自动入历且类别只显示「异色」（炫彩不单独标成类别）', () => {
    const both = pet({ captureId: 'b1', name: '雪绒鸟', isShiny: true, isColorful: true, sourceTypeId: 2, acquisitionBallName: '国王球', obtainedAt: '2026-12-10T10:49:14.000Z' });
    const [ev] = autoRareEvents([snapshot('千度月', [both])]);
    expect(ev.kind).toBe('异色');
    expect(ev.prismColorful).toBe(true);
    // 旧手动记录里的「异色+炫彩」读出来也统一成「异色」+ 备注
    const merged2 = mergeRareEvents([], [{ id: 'm1', account: '哈基米', petName: '帽兜娃娃', occurredAt: '2026-12-26T11:08:03.000Z', kind: '异色+炫彩' as unknown as '异色' }]);
    expect(merged2[0].kind).toBe('异色');
    expect(merged2[0].prismColorful).toBe(true);
    expect(ev.date).toBe('2026-12-10');
    expect(ev.time).toBe('18:49:14');
  });

  test('异色候选：野外异色且未自动入历；棱镜球异色带 prismColorful（类别仍只显示异色）', () => {
    const pureShiny = pet({ captureId: 's1', name: '幽影树', isShiny: true, isColorful: false, sourceTypeId: 1, acquisitionBallName: '失重球', obtainedAt: '2026-10-29T03:03:29.000Z' });
    const prismShiny = pet({ captureId: 's2', name: '帽兜娃娃', isShiny: true, isColorful: true, sourceTypeId: 2, acquisitionBallName: 'S5赛季棱镜球', obtainedAt: '2026-12-26T11:08:03.000Z' });
    const autoColorful = pet({ captureId: 'a1', isColorful: true, sourceTypeId: 1, acquisitionBallName: '国王球', obtainedAt: '2026-10-29T13:51:30.000Z' });
    const list = listWildShinyCandidates([snapshot('千度月', [pureShiny, prismShiny, autoColorful])]);
    expect(list.map((x) => x.petName).sort()).toEqual(['帽兜娃娃', '幽影树']);
    const prism = list.find((x) => x.petName === '帽兜娃娃')!;
    expect(prism.isPrismBall).toBe(true);
    expect(prism.kind).toBe('异色');
    expect(prism.prismColorful).toBe(true);
    expect(list.find((x) => x.petName === '幽影树')?.isPrismBall).toBe(false);
  });

  test('勾选采集记录 → 合并进日历；同一只重复勾选只算一次', () => {
    const c = listWildShinyCandidates([
      snapshot('千度月', [pet({ captureId: 's1', name: '幽影树', isShiny: true, sourceTypeId: 1, acquisitionBallName: '失重球', obtainedAt: '2026-10-29T03:03:29.000Z', acquisitionLevel: 45, nature: '逞强', acquisitionLocationName: '迷雾之森' })]),
    ])[0];
    const entry = pickedEntryOf(c, 'picked-1');
    const events = mergeRareEvents([], [entry, { ...entry, id: 'picked-2' }]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ origin: 'picked', account: '千度月', petName: '幽影树', kind: '异色', date: '2026-10-29', time: '11:03:29', level: 45, nature: '逞强' });
  });

  test('手动添加：北京日期 + 可选时间 → ISO；缺省时间按 00:00', () => {
    expect(beijingToIso('2026-12-26', '19:08')).toBe('2026-12-26T11:08:00.000Z');
    expect(beijingToIso('2026-12-26')).toBe('2026-12-25T16:00:00.000Z');
    expect(beijingToIso('2026/12/26')).toBeNull();
    const iso = beijingToIso('2026-12-26', '19:08')!;
    const events = mergeRareEvents([], [{ id: 'm1', account: '哈基米', petName: '喷火龙', occurredAt: iso, note: '手记' }]);
    expect(events[0]).toMatchObject({ origin: 'manual', kind: '异色', date: '2026-12-26', time: '19:08:00', note: '手记' });
  });

  test('跨天换算：UTC 16:30 → 北京次日 00:30', () => {
    expect(beijingDateTime('2026-12-25T16:30:00.000Z')).toEqual({ date: '2026-12-26', time: '00:30:00' });
    expect(beijingDateTime('not-a-date')).toBeNull();
  });

  test('合并后按时间升序：自动在前、手动/勾选按时间插入', () => {
    const auto = pet({ captureId: 'a1', name: '蓝珠天鹅', isColorful: true, sourceTypeId: 1, acquisitionBallName: '国王球', obtainedAt: '2026-10-29T13:51:30.000Z' });
    const later = { id: 'm-late', account: '哈基米', petName: '喷火龙', occurredAt: beijingToIso('2026-12-30', '10:00')! };
    const earlier = { id: 'm-early', account: '哈基米', petName: '妙蛙种子', occurredAt: beijingToIso('2026-01-01', '00:00')! };
    const events = mergeRareEvents([snapshot('哈基米', [auto])], [later, earlier]);
    expect(events.map((e) => `${e.date}|${e.petName}`)).toEqual([
      '2026-01-01|妙蛙种子',
      '2026-10-29|蓝珠天鹅',
      '2026-12-30|喷火龙',
    ]);
  });

  test('他人世界捕捉：刷新归世界主人（帽兜娃娃在哈基米世界被千度月抓）', () => {
    const cap = pet({
      captureId: 'capture_8736494_127787', name: '帽兜娃娃', gameId: 3122,
      isShiny: true, isColorful: true, sourceTypeId: 2, sourceType: '野外捕捉·他人世界',
      worldOwnerName: '哈基米', worldOwnerGameId: 7033299, partnerName: '哈基米', partnerGameId: 7033299,
      acquisitionBallName: 'S5赛季棱镜球', obtainedAt: '2026-12-26T11:08:03.000Z',
      acquisitionLevel: 33, acquisitionLocationName: '彼得大道', account: '千度月',
    });
    expect(worldAccountOf('千度月', cap)).toEqual({ account: '哈基米', catcher: '千度月' });
    // 自己世界/配对玩家不算世界归属
    const own = pet({ sourceTypeId: 1, sourceType: '野外捕捉·自己世界', worldOwnerName: undefined });
    expect(worldAccountOf('哈基米', own)).toEqual({ account: '哈基米' });
    // 自动入历同样按世界主人归属（非棱镜球双标炫彩）
    const autoCap = pet({ ...cap, captureId: 'c9', acquisitionBallName: '国王球' });
    const [ev] = autoRareEvents([snapshot('千度月', [autoCap])]);
    expect(ev.account).toBe('哈基米');
    expect(ev.catcher).toBe('千度月');
    expect(ev.date).toBe('2026-12-26');
    expect(ev.time).toBe('19:08:03');
    // 异色候选：归属账号 = 世界主人，保留捕捉者；棱镜球异色带 prismColorful
    const [cand] = listWildShinyCandidates([snapshot('千度月', [cap])]);
    expect(cand).toMatchObject({ account: '哈基米', catcher: '千度月', petName: '帽兜娃娃', kind: '异色', prismColorful: true, isPrismBall: true });
    const entry = pickedEntryOf(cand, 'picked:1');
    const merged = mergeRareEvents([snapshot('千度月', [cap])], [entry]);
    expect(merged.find((e) => e.id === 'picked:1')).toMatchObject({ account: '哈基米', catcher: '千度月', kind: '异色', prismColorful: true });
    // 异色不自动入历（未勾选时只剩自动炫彩，此处 0 条）
    expect(mergeRareEvents([snapshot('千度月', [cap])], [])).toEqual([]);
  });

  test('异色名单搜索：只收官方五季 91 链；「毛豆」同音错字能识别到「帽兜娃娃」并给出整条进化链', () => {
    expect(RARE_SHINY_CHAINS).toHaveLength(91);
    expect(RARE_SHINY_CHAINS.flatMap((c) => c.members)).toHaveLength(214);
    const hits = searchRareShinySpecies('毛豆');
    expect(hits.length).toBeGreaterThan(0);
    const cap = hits.find((h) => h.chain.members.some((m) => m.name === '帽兜娃娃'));
    expect(cap).toBeTruthy();
    expect(cap!.chain.officialName).toBe('大耳帽兜');
    expect(cap!.chain.members.map((m) => m.name)).toEqual(['大耳帽兜', '帽兜娃娃', '雪影娃娃', '雪影冰灵']);
    expect(rareShinyChainOf(3122)?.officialName).toBe('大耳帽兜');
    // 拼音全拼 / 首字母也能搜
    expect(searchRareShinySpecies('maodou').some((h) => h.chain.officialName === '大耳帽兜')).toBe(true);
    expect(searchRareShinySpecies('md')[0]?.chain.members.some((m) => m.name === '帽兜娃娃')).toBe(true);
    // 不在官方名单里的精灵搜不到（不会把「无异色」的精灵列进来）
    expect(searchRareShinySpecies('喷火龙')).toEqual([]);
    expect(searchRareShinySpecies('皮卡丘')).toEqual([]);
  });
});
