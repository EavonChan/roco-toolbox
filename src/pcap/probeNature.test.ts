import { describe, test } from 'vitest';
import fs from 'node:fs';
import {
  extractBusinessFrames,
  extractPcap,
  parseOwnedPetDetails,
  parseSeasonEncounterUnits,
} from '../pcap-decoder/tools/pcap-json-app/src/core';

/**
 * 真实原包探针：定位「赛季奇遇性格不显示」到底卡在哪一段（2026-11-29，R9）。
 *
 * 用法：
 *   $env:PROBE_CAPTURE="D:\path\capture-xxx.pcap"
 *   npx vitest run src/pcap/probeNature.test.ts
 *
 * 没设置环境变量或文件不存在时自动跳过，不影响日常测试与 CI。
 * 输出回答四个问题：
 *   1. 这份包里有没有 579（捕获成功）/ 4934（背包）/ 4908 定稿记录；
 *   2. 这些记录里 field7（性格）是什么值，是否等于 30（= 踏实）；
 *   3. 记录能不能按 等级+身高+体重 与奇遇卡对上；
 *   4. 战斗帧 4886/4890/5107 里奇遇单位（form 1646）的 field7 是什么。
 */
const CAPTURE = process.env.PROBE_CAPTURE || '';
const available = Boolean(CAPTURE) && fs.existsSync(CAPTURE);

const WATCHED_OPCODES = new Set([579, 4934, 4908, 4886, 4890, 5107, 4900]);

(available ? describe : describe.skip)('真实原包 · 性格确认链探针', () => {
  test('列出性格相关帧与记录', () => {
    const bytes = new Uint8Array(fs.readFileSync(CAPTURE));
    const extracted = extractPcap(bytes, { allowTruncated: true, retainRawProtocol: false }) as {
      seasonEncounter?: unknown;
      ownedPetDetails?: unknown[];
      truncated?: boolean;
      hasKey?: boolean;
    };
    console.log('hasKey', extracted.hasKey, 'truncated', extracted.truncated);
    console.log('seasonEncounter', JSON.stringify(extracted.seasonEncounter ?? null));
    console.log('ownedPetDetails', JSON.stringify(extracted.ownedPetDetails ?? []));

    const frames = extractBusinessFrames(bytes, { allowTruncated: true });
    const counts = new Map<number, number>();
    const details: Array<{ opcode: number; petId: number; level: number; height: number; weight: number; natureId: number }>
      = [];
    const units: Array<{ opcode: number; unitId: number; level: number; height: number; weight: number; natureId: number; natureConfirmed: boolean }> = [];
    for (const frame of frames) {
      if ('error' in frame) continue;
      counts.set(frame.opcode, (counts.get(frame.opcode) || 0) + 1);
      if (!WATCHED_OPCODES.has(frame.opcode)) continue;
      const payload = new Uint8Array(Buffer.from(frame.payloadHex, 'hex'));
      for (const detail of parseOwnedPetDetails(payload)) {
        details.push({
          opcode: frame.opcode, petId: detail.petId, level: detail.level,
          height: detail.height, weight: detail.weight, natureId: detail.natureId,
        });
      }
      for (const unit of parseSeasonEncounterUnits(payload)) {
        units.push({
          opcode: frame.opcode, unitId: unit.unitId, level: unit.level,
          height: unit.height, weight: unit.weight, natureId: unit.natureId,
          natureConfirmed: unit.natureConfirmed,
        });
      }
    }
    const watched = [...WATCHED_OPCODES].sort((a, b) => a - b)
      .map((opcode) => `${opcode}=${counts.get(opcode) || 0}`).join('  ');
    console.log('opcodes', watched);
    console.log('season units', JSON.stringify(units));
    console.log('pet records', JSON.stringify(details));

    const card = extracted.seasonEncounter as { level: number; height: number; weight: number } | null | undefined;
    if (card) {
      const matches = details.filter((detail) => detail.level === card.level
        && detail.height === card.height && detail.weight === card.weight);
      console.log('records matching card by level/height/weight', JSON.stringify(matches));
    }
  }, 180000);
});
