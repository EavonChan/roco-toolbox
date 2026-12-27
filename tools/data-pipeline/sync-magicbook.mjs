// 把洛克魔法书里有、BiliGame Wiki 快照里还没有的精灵增量合入图鉴数据。
//
// 用法：
//   # 1) 用已经拉好的完整数据（[{ summary, overview, profile, family }, ...]）合入
//   node tools/data-pipeline/sync-magicbook.mjs --input tmp-magicbook-11.json
//
//   # 2) 直接联网拉取魔法书新增精灵（只读环境变量里的 key，绝不打印/落盘）
//   $env:ROCOM_WEGAME_KEY = '<key>'
//   node tools/data-pipeline/sync-magicbook.mjs
//
// 可选环境变量：
//   ROCOM_MAGICBOOK_BASE_URL  默认 https://wegame.shallow.ink
//   ROCOM_MAGICBOOK_PET_IDS   逗号分隔的 pet_id 白名单（不传则从列表接口翻页拉全量）
//
// 写入：
//   - src/data/catalog.gen.json        （按 gameId 追加新形态，不动已有条目）
//   - data/pets.json                   （补齐图鉴简介/系别/生态字段，供 pokedex 合并）
//   - src/data/petIconOverrides.json   （魔法书 icon URL，PetAvatar 优先使用，避免新精灵白图）
//
// 幂等：catalog 里已有的 gameId 会跳过；重复执行不会改写已有条目。

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');

const catalogPath = join(root, 'src', 'data', 'catalog.gen.json');
const petsPath = join(root, 'data', 'pets.json');
const iconOverridesPath = join(root, 'src', 'data', 'petIconOverrides.json');

const HATCHABLE_EGG_GROUPS = new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, 'utf8'));
}

function writeAtomic(path, value, style = 'pretty') {
  const tmp = `${path}.tmp`;
  let text;
  if (style === 'compact') text = JSON.stringify(value);
  else if (style === 'crlf1') text = JSON.stringify(value, null, 1).replace(/\n/g, '\r\n');
  else text = `${JSON.stringify(value, null, 2)}\n`;
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, path);
}

function round(value, digits = 4) {
  return Number(value.toFixed(digits));
}

function isHatchable(eggGroups) {
  return eggGroups.some((id) => HATCHABLE_EGG_GROUPS.has(id));
}

function typeNameWithSuffix(name) {
  return name.endsWith('系') ? name : `${name}系`;
}

function statsFromProfile(profile) {
  const attrs = profile?.attributes;
  if (!attrs) return undefined;
  const map = {
    hp: attrs.hp,
    atk: attrs.physical_attack,
    def: attrs.physical_defense,
    spa: attrs.magic_attack,
    spd: attrs.magic_defense,
    spe: attrs.speed,
  };
  if (Object.values(map).some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    return undefined;
  }
  return map;
}

function bodySizeFromSummary(summary) {
  const weight = summary?.body_size?.weight;
  if (!weight) return undefined;
  const minKg = typeof weight.min_kg === 'number' ? weight.min_kg : weight.min_g / 1000;
  const maxKg = typeof weight.max_kg === 'number' ? weight.max_kg : weight.max_g / 1000;
  if (!(minKg > 0) || !(maxKg > minKg)) return undefined;
  return {
    small: round(minKg + (maxKg - minKg) * 0.02),
    big: round(minKg + (maxKg - minKg) * 0.98),
  };
}

function heightSizeFromSummary(summary) {
  const height = summary?.body_size?.height;
  if (!height) return undefined;
  const min = typeof height.min_m === 'number' ? height.min_m : height.min_cm / 100;
  const max = typeof height.max_m === 'number' ? height.max_m : height.max_cm / 100;
  if (!(min > 0) || !(max > min)) return undefined;
  return { min, max };
}

function genderRatioFromProfile(profile) {
  const ratio = profile?.gender_ratio;
  if (!ratio) return undefined;
  const male = typeof ratio.male_percent === 'number' ? ratio.male_percent / 10 : null;
  const female = typeof ratio.female_percent === 'number' ? ratio.female_percent / 10 : null;
  if (male == null || female == null || male + female <= 0) return undefined;
  return { male, female };
}

function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) throw new Error('输入必须是 [{ summary, overview, profile, family }, ...] 数组');
  return rawItems.filter((item) => item && item.summary && typeof item.summary.pet_id === 'number');
}

/** 找到包含该宠物的进化链分支；优先普通成员，其次 boss 形态。 */
function branchOf(item) {
  const petId = item.summary.pet_id;
  const branches = Array.isArray(item.family?.branches) ? item.family.branches : [];
  for (const branch of branches) {
    if ((branch.members ?? []).some((member) => member.pet_id === petId)) return branch;
  }
  for (const branch of branches) {
    if ((branch.boss_forms ?? []).some((member) => member.pet_id === petId)) return branch;
  }
  return null;
}

function isLordForm(item) {
  const petId = item.summary.pet_id;
  const branches = Array.isArray(item.family?.branches) ? item.family.branches : [];
  return branches.some((branch) =>
    (branch.boss_forms ?? []).some((member) => member.pet_id === petId),
  );
}

/** 同 handbook_evolution_group 的其它分支里，找 stage 1 已有条目的蛋重区间兜底。 */
function peerEggSize(item, branch, catalogByGameId) {
  if (!branch) return undefined;
  const group = branch.handbook_evolution_group;
  if (group == null) return undefined;
  const branches = Array.isArray(item.family?.branches) ? item.family.branches : [];
  for (const candidate of branches) {
    if (candidate.handbook_evolution_group !== group) continue;
    if (candidate.family_id === branch.family_id) continue;
    const base = [...(candidate.members ?? [])]
      .filter((member) => member.stage === 1)
      .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))[0];
    if (!base) continue;
    const existing = catalogByGameId.get(base.pet_id);
    if (existing?.eggSize) return existing.eggSize;
  }
  return undefined;
}

/**
 * 把一组魔法书 item 转成 catalog species / pets.json 条目。
 * 需要先看已有 catalog/pets 以复用 evolutionId、eggGameId、eggSize。
 */
function buildNewEntries(items, catalog, pets, iconOverrides) {
  const existingCatalog = Array.isArray(catalog.species) ? catalog.species : [];
  const catalogByGameId = new Map(existingCatalog.map((entry) => [entry.gameId, entry]));
  const existingPets = Array.isArray(pets.pets) ? pets.pets : [];
  const petsByKey = new Map(existingPets.map((entry) => [entry.key, entry]));

  const existingMaxKeyNumber = existingCatalog.reduce((max, entry) => {
    const match = /^pet_(\d+)$/.exec(String(entry.key ?? ''));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  const newItems = items
    .filter((item) => !catalogByGameId.has(item.summary.pet_id))
    .sort((a, b) => a.summary.pet_id - b.summary.pet_id);

  const newIds = new Set(newItems.map((item) => item.summary.pet_id));
  const newBranchBaseIds = new Map();
  const branchEvolutionIds = new Map();
  const newItemsByPetId = new Map(newItems.map((item) => [item.summary.pet_id, item]));

  for (const item of newItems) {
    const branch = branchOf(item);
    if (!branch) continue;
    const members = [...(branch.members ?? [])].sort(
      (a, b) => (a.stage ?? 0) - (b.stage ?? 0) || (a.display_order ?? 0) - (b.display_order ?? 0),
    );
    const base = members[0];
    if (base) newBranchBaseIds.set(item.summary.pet_id, base.pet_id);

    if (!branchEvolutionIds.has(branch.family_id)) {
      const existingMember = [...(branch.members ?? []), ...(branch.boss_forms ?? [])]
        .map((member) => catalogByGameId.get(member.pet_id))
        .find(Boolean);
      branchEvolutionIds.set(
        branch.family_id,
        existingMember?.evolutionId ?? `magicbook_family_${branch.family_id}`,
      );
    }
  }

  const resolveNewEggGameId = (petId, seen = new Set()) => {
    if (seen.has(petId)) return null;
    seen.add(petId);
    const existing = catalogByGameId.get(petId);
    if (existing) return existing.eggGameId ?? null;
    const baseId = newBranchBaseIds.get(petId) ?? petId;
    if (baseId !== petId) return resolveNewEggGameId(baseId, seen);
    const item = newItemsByPetId.get(petId);
    if (!item) return null;
    const eggGroups = Array.isArray(item.summary.egg_group_ids) ? item.summary.egg_group_ids : [];
    return isHatchable(eggGroups) ? petId : null;
  };

  const speciesEntries = [];
  const petEntries = [];

  newItems.forEach((item, index) => {
    const summary = item.summary;
    const overview = item.overview ?? {};
    const profile = item.profile ?? {};
    const petId = summary.pet_id;
    const form = summary.form || undefined;
    const name = summary.name;
    const number = String(summary.handbook_no ?? '').padStart(3, '0');
    const key = `pet_${String(existingMaxKeyNumber + index + 1).padStart(6, '0')}`;
    const branch = branchOf(item);
    const isLordEvolution = isLordForm(item);
    const eggGroups = Array.isArray(summary.egg_group_ids)
      ? summary.egg_group_ids.filter((id) => typeof id === 'number')
      : [];
    const evolutionId =
      (branch ? branchEvolutionIds.get(branch.family_id) : undefined) ?? `magicbook_pet_${petId}`;
    const eggGameId = resolveNewEggGameId(petId);
    const eggSize =
      (eggGameId != null ? catalogByGameId.get(eggGameId)?.eggSize : undefined) ??
      peerEggSize(item, branch, catalogByGameId);
    const bodySize = bodySizeFromSummary(summary);
    const heightSize = heightSizeFromSummary(summary);
    const genderRatio = genderRatioFromProfile(profile);
    const stats = statsFromProfile(profile);
    const typeNames = Array.isArray(summary.type_names) ? summary.type_names : [];
    const iconUrl = summary.icon || '';
    const smallIconUrl = summary.small_icon || '';

    const speciesEntry = {
      key,
      gameId: petId,
      name,
      ...(form ? { form } : {}),
      number,
      stage: summary.stage,
      isLordEvolution,
      evolutionId,
      eggGroups,
      catchable: false,
      maleCapable: isLordEvolution ? false : genderRatio ? genderRatio.male > 0 : isHatchable(eggGroups),
      ...(genderRatio ? { genderRatio } : {}),
      ...(eggSize ? { eggSize } : {}),
      ...(bodySize ? { bodySize } : {}),
      ...(heightSize ? { heightSize } : {}),
      officialName: form ? `${name}_${form}` : name,
      eggGameId,
      ...(stats ? { stats } : {}),
      recommendedNatures: [],
    };
    speciesEntries.push(speciesEntry);

    const height = heightSize ? `${heightSize.min}~${heightSize.max}M` : '';
    const weight = bodySize ? `${summary.body_size?.weight?.min_kg ?? ''}~${summary.body_size?.weight?.max_kg ?? ''}KG` : '';
    const petRecord = {
      id: key,
      key,
      game_id: petId,
      name,
      ...(form ? { form } : {}),
      title: form ? `${name}（${form}）` : name,
      number,
      stage: summary.stage,
      is_lord_evolution: isLordEvolution,
      types: typeNames.map(typeNameWithSuffix),
      class: overview.classis?.name ?? profile.classis?.name ?? '',
      description: overview.description ?? profile.description ?? '',
      has_shiny: summary.has_shiny === true,
      height,
      weight,
      egg_group: eggGroups,
      ...(genderRatio ? { gender_ratio: genderRatio } : {}),
      ...(eggSize
        ? {
            egg_size: {
              min: eggSize.min,
              mini_max: eggSize.miniMax,
              huge_min: eggSize.hugeMin,
              max: eggSize.max,
              unit: 'g',
            },
          }
        : {}),
      ...(stats ? { stats } : {}),
      evolution_id: evolutionId,
      move_type: profile.move_type ?? '',
      handbook_id: `magicbook_${number}`,
      image: {
        head: iconUrl,
        illustration: '',
        egg: '',
        fruits: [],
      },
      ecology: { activities: [], eggs: [], fruits: [] },
      siblings: [],
    };
    petEntries.push(petRecord);

    if (iconUrl) iconOverrides[String(petId)] = iconUrl;
  });

  return { speciesEntries, petEntries };
}

// ---------------------------------------------------------------------------
// 联网拉取（仅在未传 --input 时使用；密钥只放请求头，不进日志）
// ---------------------------------------------------------------------------

const MAGICBOOK_BASE = (process.env.ROCOM_MAGICBOOK_BASE_URL || 'https://wegame.shallow.ink').replace(/\/+$/, '');

function apiHeaders() {
  const key = process.env.ROCOM_WEGAME_KEY;
  if (!key) {
    throw new Error('缺少环境变量 ROCOM_WEGAME_KEY（或改用 --input <json> 走本地数据）');
  }
  return { Accept: 'application/json', 'X-API-Key': key };
}

async function fetchJson(url, headers) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`魔法书接口请求失败：HTTP ${response.status} ${new URL(url).pathname}`);
  }
  return response.json();
}

function unwrapData(body) {
  if (body && typeof body === 'object' && !Array.isArray(body) && body.data != null) {
    return body.data;
  }
  return body;
}

function extractPetIds(body) {
  const data = unwrapData(body);
  const list = Array.isArray(data)
    ? data
    : data?.pets ?? data?.items ?? data?.list ?? data?.records ?? data?.rows ?? [];
  if (!Array.isArray(list)) return { ids: [], total: null };
  const ids = [];
  for (const row of list) {
    const id = Number(row?.pet_id ?? row?.id ?? row?.game_id ?? row);
    if (Number.isInteger(id) && id > 0) ids.push(id);
  }
  const total = Number(data?.total ?? data?.count ?? body?.total);
  return { ids: [...new Set(ids)], total: Number.isFinite(total) ? total : null };
}

async function fetchPetIds(headers) {
  const explicit = (process.env.ROCOM_MAGICBOOK_PET_IDS || '')
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (explicit.length > 0) return explicit;

  const pageSize = 100;
  const ids = [];
  for (let page = 1; page <= 100; page += 1) {
    const url = `${MAGICBOOK_BASE}/api/v1/games/rocom/wiki/pets?page=${page}&page_size=${pageSize}`;
    const { ids: pageIds, total } = extractPetIds(await fetchJson(url, headers));
    if (pageIds.length === 0) break;
    ids.push(...pageIds);
    if (pageIds.length < pageSize) break;
    if (total != null && ids.length >= total) break;
  }
  return [...new Set(ids)];
}

async function fetchSection(headers, petId, section) {
  const url = `${MAGICBOOK_BASE}/api/v1/games/rocom/wiki/pets/${petId}/${section}`;
  return unwrapData(await fetchJson(url, headers));
}

async function fetchPetsFromApi(existingGameIds) {
  const headers = apiHeaders();
  const ids = (await fetchPetIds(headers)).filter((id) => !existingGameIds.has(id));
  const items = [];
  const concurrency = 2;
  for (let i = 0; i < ids.length; i += concurrency) {
    const batch = ids.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (petId) => {
        const [summary, overview, profile, family] = await Promise.all([
          fetchSection(headers, petId, 'summary'),
          fetchSection(headers, petId, 'overview'),
          fetchSection(headers, petId, 'profile'),
          fetchSection(headers, petId, 'family'),
        ]);
        return { summary, overview, profile, family };
      }),
    );
    items.push(...results);
  }
  return items;
}

// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const inputIndex = args.indexOf('--input');
  const inputPath = inputIndex >= 0 ? args[inputIndex + 1] : null;

  if (inputIndex >= 0 && !inputPath) throw new Error('--input 需要指定 JSON 文件路径');

  const catalog = readJson(catalogPath);
  const pets = readJson(petsPath);
  const iconOverrides = readJson(iconOverridesPath, {});
  const existingGameIds = new Set(catalog.species.map((entry) => entry.gameId));

  const rawItems = inputPath
    ? normalizeItems(readJson(resolve(process.cwd(), inputPath)))
    : await fetchPetsFromApi(existingGameIds);

  if (rawItems.length === 0) {
    console.log('没有可合入的新精灵。');
    return;
  }

  const { speciesEntries, petEntries } = buildNewEntries(rawItems, catalog, pets, iconOverrides);

  if (speciesEntries.length === 0) {
    console.log(`提供的 ${rawItems.length} 只精灵都已收录，无需更新。`);
    return;
  }

  const nextCatalog = { ...catalog, species: [...catalog.species, ...speciesEntries] };
  const nextPets = { ...pets, pets: [...pets.pets, ...petEntries] };
  if (typeof pets.petCountParsed === 'number') nextPets.petCountParsed = nextPets.pets.length;
  if (typeof pets.petCountDeclared === 'number') nextPets.petCountDeclared = nextPets.pets.length;
  if (typeof pets.breedableCount === 'number') {
    nextPets.breedableCount = nextPets.pets.filter((pet) =>
      Array.isArray(pet.egg_group) && pet.egg_group.some((id) => HATCHABLE_EGG_GROUPS.has(id)),
    ).length;
  }

  console.log(
    `${dryRun ? '[dry-run] ' : ''}新增 ${speciesEntries.length} 只精灵：` +
      speciesEntries.map((entry) => `${entry.gameId} ${entry.name}${entry.form ? `（${entry.form}）` : ''}`).join('、'),
  );

  if (!dryRun) {
    writeAtomic(catalogPath, nextCatalog, 'compact');
    writeAtomic(petsPath, nextPets, 'crlf1');
    writeAtomic(iconOverridesPath, iconOverrides);
    console.log(`已写入 ${catalogPath}`);
    console.log(`已写入 ${petsPath}`);
    console.log(`已写入 ${iconOverridesPath}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
