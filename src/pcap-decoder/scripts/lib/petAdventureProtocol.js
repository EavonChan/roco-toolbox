const { GULU_BALL_BY_CONF_ID } = require("../../miniprogram/utils/guluBallProtocol");
const { getPetAdventureLocationName } = require("../../miniprogram/utils/petAdventureLocations");

const HATCH_ACQUISITION_TYPE_ID = 1;
const CAPTURE_ACQUISITION_TYPE_ID = 2;
const EGG_SOURCE_ID_MIN = 22000000;
const EGG_SOURCE_ID_MAX_EXCLUSIVE = 24000000;

/**
 * 精灵「来源」= 抓包精灵记录 field 67（2026-12-26 用 7 张游戏内「共同冒险的经历」截图对照确认）。
 * 对照样本（精灵 / field 67 / 游戏内文案）：
 *   迪莫、火花      缺省/0  遇见了等级10的它（初始伙伴）
 *   小鼓象→巨鼓象   2      和朝岚在朝岚的世界，遇见了等级39的它
 *   鸭吉吉、大碗满分蛋 3    孵化了等级1的它
 *   溯源钟          4      于稀兽花种中，遇见了等级60的它
 *   凡鹰            5      于传说精灵挑战中，遇见了等级1的它
 *   帕帕斯卡        6      于守护地中，遇见了等级36的它（2026-05-02，等级36）
 *   小鼓象          2      和千度月在千度月的世界，遇见了等级43的它
 *   星云旅者        1      和石岚于圣羽祭台，遇见了等级38的它（自己世界，可有人同行）
 * 野外捕捉只按「谁的/哪个世界」分 1/2 两档。
 * 2026-12-26 晚修正（千度月 uid 8736494 抓包）：field 45 的 bit32 **不是**「和别的玩家一起捕捉」——
 *   帽兜娃娃（2026-08-14 经历写明「和达芬奇学画画于星霜崖地」）f45=9，不含 32；
 *   帽兜娃娃（2026-12-26 经历写明「和哈基米于哈基米的世界」）f45=9，也不含 32。
 *   field 45 的语义（1/8/9/32 位）尚未解明，只保留原值 acquisitionFlagBits 供以后对照，不猜含义。
 *
 * 「精灵刷新在谁的世界」= field 68 / field 90（2026-12-26 对照）：
 *   field 68 是世界主人名（仅「野外捕捉·他人世界」有值）：帽兜娃娃(千度月抓于哈基米世界) f68="哈基米"；
 *     小鼓象(哈基米抓于千度月世界) f68="千度月"；巨鼓象(哈基米抓于朝岚世界) f68="朝岚"；自己世界为空。
 *   field 90 是「共同冒险搭档」消息：3=对方 UID、4=对方名、5=事件时间(unix)、6=+4 小时、7=自己 UID、8=自己名。
 *     他人世界时 3/4 = 世界主人（与 f68 一致）；自己世界时 3/4 = 同行玩家（星云旅者 石岚 uid 293143）。
 *   例：帽兜娃娃 127787（千度月 uid 8736494 在哈基米 uid 7033299 的世界抓到）f68="哈基米"，
 *       f90={3:7033299,4:"哈基米",7:8736494,8:"千度月"} → 这只刷新属于哈基米世界，千度月只是捕捉者。
 */
const SOURCE_TYPE_NAMES = {
  0: "初始伙伴",
  1: "野外捕捉·自己世界",
  2: "野外捕捉·他人世界",
  3: "孵蛋所得",
  4: "花种挑战",
  5: "传说挑战",
  6: "守护地",
  7: "未知来源(7)",
};
const SOURCE_TYPE_FIELD = 67;
const WORLD_OWNER_FIELD = 68;
const ADVENTURE_PARTY_FIELD = 90;

function firstInt(raw, field) {
  const value = raw && raw.int_fields && raw.int_fields[String(field)] && raw.int_fields[String(field)][0];
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function optionalInt(raw, field) {
  const values = raw && raw.int_fields && raw.int_fields[String(field)];
  if (!Array.isArray(values) || !values.length) return null;
  const value = Number(values[0]);
  return Number.isFinite(value) ? value : null;
}

function readVarint(bytes, offset) {
  let value = 0;
  let shift = 0;
  for (let index = offset; index < bytes.length && shift < 53; index += 1, shift += 7) {
    value += (bytes[index] & 0x7f) * (2 ** shift);
    if (!(bytes[index] & 0x80)) return { value, next: index + 1 };
  }
  return null;
}

function parseMessage(bytes) {
  const fields = new Map();
  let offset = 0;
  while (offset < bytes.length) {
    const tag = readVarint(bytes, offset);
    if (!tag) break;
    offset = tag.next;
    const field = Math.floor(tag.value / 8);
    const wire = tag.value % 8;
    let value;
    if (wire === 0) {
      const parsed = readVarint(bytes, offset);
      if (!parsed) break;
      value = parsed.value;
      offset = parsed.next;
    } else if (wire === 2) {
      const length = readVarint(bytes, offset);
      if (!length) break;
      offset = length.next;
      value = bytes.subarray(offset, offset + length.value);
      offset += length.value;
    } else if (wire === 1) {
      value = bytes.subarray(offset, offset + 8);
      offset += 8;
    } else if (wire === 5) {
      value = bytes.subarray(offset, offset + 4);
      offset += 4;
    } else {
      break;
    }
    if (!fields.has(field)) fields.set(field, []);
    fields.get(field).push(value);
  }
  return fields;
}

function hexToBytes(hex) {
  const text = String(hex || "");
  const bytes = new Uint8Array(Math.floor(text.length / 2));
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = parseInt(text.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

function firstBytes(raw, field) {
  const values = raw && raw.byte_fields && raw.byte_fields[String(field)];
  if (!Array.isArray(values) || !values.length) return null;
  const hex = values[0];
  if (typeof hex !== "string" || !hex.length) return null;
  try {
    return hexToBytes(hex);
  } catch (error) {
    return null;
  }
}

function decodeUtf8(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) return "";
  try {
    return new TextDecoder("utf-8").decode(bytes).replace(/\u0000+$/g, "").trim();
  } catch (error) {
    return "";
  }
}

/** field 68：世界主人名（仅「他人世界」有值，自己世界为空）。 */
function decodeWorldOwnerName(raw) {
  return decodeUtf8(firstBytes(raw, WORLD_OWNER_FIELD));
}

/** field 90：共同冒险搭档消息（对方/自己 UID 与名字）。 */
function decodeAdventureParty(raw) {
  const bytes = firstBytes(raw, ADVENTURE_PARTY_FIELD);
  if (!bytes) return null;
  const top = parseMessage(bytes);
  const partnerGameId = Number((top.get(3) && top.get(3)[0]) || 0);
  const partnerName = decodeUtf8(top.get(4) && top.get(4)[0]);
  const eventAtUnix = Number((top.get(5) && top.get(5)[0]) || 0);
  const selfGameId = Number((top.get(7) && top.get(7)[0]) || 0);
  const selfName = decodeUtf8(top.get(8) && top.get(8)[0]);
  if (!partnerGameId && !partnerName && !selfGameId && !selfName) return null;
  return { partnerGameId, partnerName, eventAtUnix, selfGameId, selfName };
}

function isoDate(unix) {
  return unix > 0 ? new Date(unix * 1000).toISOString() : "";
}

function isEggSourceId(value) {
  const sourceId = Number(value || 0);
  return sourceId >= EGG_SOURCE_ID_MIN && sourceId < EGG_SOURCE_ID_MAX_EXCLUSIVE;
}

function decodeEvolutionEvents(raw, resolvePetName) {
  const values = raw && raw.byte_fields && raw.byte_fields["70"];
  if (!Array.isArray(values)) return [];
  return values.flatMap((hex) => {
    const top = parseMessage(hexToBytes(hex));
    return (top.get(1) || []).flatMap((eventBytes) => {
      if (!(eventBytes instanceof Uint8Array)) return [];
      const event = parseMessage(eventBytes);
      const occurredAtUnix = Number(event.get(1) && event.get(1)[0] || 0);
      const fromPetId = Number(event.get(2) && event.get(2)[0] || 0);
      const toPetId = Number(event.get(3) && event.get(3)[0] || 0);
      if (!(occurredAtUnix > 0) || !(fromPetId > 0) || !(toPetId > 0)) return [];
      return [{
        occurredAtUnix,
        occurredAt: isoDate(occurredAtUnix),
        fromPetId,
        fromPetName: typeof resolvePetName === "function" ? resolvePetName(fromPetId) : "",
        toPetId,
        toPetName: typeof resolvePetName === "function" ? resolvePetName(toPetId) : ""
      }];
    });
  });
}

function decodePetAdventure(raw, options = {}) {
  const acquisitionSourceId = optionalInt(raw, 4);
  const acquisitionProtocolVariantId = optionalInt(raw, 5);
  const acquisitionBallConfId = firstInt(raw, 11);
  const acquisitionLevel = firstInt(raw, 41);
  const acquisitionLocationId = firstInt(raw, 58);
  const acquisitionMethodDetailId = firstInt(raw, 73);
  const acquisitionFlagBits = firstInt(raw, 45); // 原始位向量，语义未解明（见上）
  const obtainedAtUnix = firstInt(raw, 32);
  // 来源优先看 field 67（逐只对照过）；老记录没有该字段时退回旧的「蛋来源 / variant」判定。
  const rawSourceTypeId = optionalInt(raw, SOURCE_TYPE_FIELD);
  const sourceTypeId = rawSourceTypeId === null ? 0 : rawSourceTypeId;
  const sourceType = SOURCE_TYPE_NAMES[sourceTypeId] || `未知来源(${sourceTypeId})`;
  const legacyHatch = acquisitionProtocolVariantId === HATCH_ACQUISITION_TYPE_ID
    || acquisitionProtocolVariantId === 3
    || isEggSourceId(acquisitionSourceId);
  const hatched = sourceTypeId === 3 || (rawSourceTypeId === null && legacyHatch);
  const acquisitionTypeId = sourceTypeId;
  const acquisitionType = sourceType;
  // 世界归属：他人世界的「刷新属于世界主人」；自己世界时 owner 就是捕捉者本人（不填名字）。
  const rawWorldOwnerName = decodeWorldOwnerName(raw);
  const party = decodeAdventureParty(raw);
  const isOtherWorld = sourceTypeId === 2 || acquisitionType === "野外捕捉·他人世界";
  const worldOwnerName = isOtherWorld ? (rawWorldOwnerName || (party && party.partnerName) || "") : "";
  const worldOwnerGameId = isOtherWorld ? ((party && party.partnerGameId) || 0) : 0;
  const partnerName = party ? party.partnerName : "";
  const partnerGameId = party ? party.partnerGameId : 0;
  const evolutionEvents = decodeEvolutionEvents(raw, options.resolvePetName);
  const adventureExperience = {
    acquisitionTypeId: acquisitionTypeId || null,
    acquisitionType,
    sourceTypeId,
    sourceType,
    acquisitionSourceId,
    acquisitionProtocolVariantId,
    ballConfId: acquisitionBallConfId || null,
    ballName: GULU_BALL_BY_CONF_ID[acquisitionBallConfId] || "",
    level: acquisitionLevel || null,
    locationId: acquisitionLocationId || null,
    locationName: getPetAdventureLocationName(acquisitionLocationId),
    acquisitionMethodDetailId: acquisitionMethodDetailId || null,
    acquisitionFlagBits: acquisitionFlagBits || null,
    worldOwnerName: worldOwnerName || null,
    worldOwnerGameId: worldOwnerGameId || null,
    partnerName: partnerName || null,
    partnerGameId: partnerGameId || null,
    obtainedAtUnix: obtainedAtUnix || null,
    obtainedAt: isoDate(obtainedAtUnix),
    evolutionEvents
  };
  return {
    acquisitionTypeId: adventureExperience.acquisitionTypeId,
    acquisitionType,
    sourceTypeId,
    sourceType,
    acquisitionSourceId: adventureExperience.acquisitionSourceId,
    acquisitionProtocolVariantId: adventureExperience.acquisitionProtocolVariantId,
    acquisitionBallConfId: adventureExperience.ballConfId,
    acquisitionBallName: adventureExperience.ballName,
    acquisitionLevel: adventureExperience.level,
    acquisitionLocationId: adventureExperience.locationId,
    acquisitionLocationName: adventureExperience.locationName,
    acquisitionMethodDetailId: adventureExperience.acquisitionMethodDetailId,
    acquisitionFlagBits: adventureExperience.acquisitionFlagBits,
    worldOwnerName,
    worldOwnerGameId: worldOwnerGameId || undefined,
    partnerName,
    partnerGameId: partnerGameId || undefined,
    adventureExperience,
    evolutionEvents
  };
}

module.exports = {
  CAPTURE_ACQUISITION_TYPE_ID,
  HATCH_ACQUISITION_TYPE_ID,
  decodePetAdventure,
  decodeEvolutionEvents,
  isEggSourceId
};
