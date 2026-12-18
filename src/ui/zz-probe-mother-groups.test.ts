import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { species, eggGroupNames, targetNaturePool, targetNatures } from '../data/catalog';
import { buildDefaultFilter, buildCoverageSlots } from '../domain/coverageTargets';
import { computeStudCoverage, computeStudCoverageByAccount } from '../domain/studCoverage';
import { buildNestPlans } from '../domain/nestPlan';
import { buildMotherNestSuggestions } from '../domain/motherNest';
import { createNaturesResolver } from '../domain/recommendedNatures';
import { selectOwnedPets } from '../ui/useOwnedPets';
import { DEFAULT_MOTHER_CRITERIA, effectiveMotherVoices } from '../domain/motherCriteria';
import type { AccountSnapshot } from '../domain/parseBackup';

test('probe real backup mother suggestions', () => {
  const backup = JSON.parse(readFileSync('docs/小布助手备份-2026-12-13.json', 'utf8'));
  const snapshots = backup.accounts as AccountSnapshot[];
  const { all, accounts } = selectOwnedPets(snapshots, new Set<string>());
  const mode = backup.targetMode as 'perfect';
  const filter = buildDefaultFilter(targetNatures);
  const slots = buildCoverageSlots(filter, targetNaturePool);
  const coverage = computeStudCoverage(slots, species, all, eggGroupNames, mode);
  const coverageByAccount = computeStudCoverageByAccount(slots, species, all, eggGroupNames, mode);
  const plans = buildNestPlans({ species, owned: all, coverage, coverageByAccount, mode });
  const criteria = {
    bodies: [...DEFAULT_MOTHER_CRITERIA.bodies],
    voices: [...effectiveMotherVoices(DEFAULT_MOTHER_CRITERIA.voices, mode)],
    grades: [...filter.grades],
    targetMode: mode,
    recommendedNatures: false,
  };
  const naturesOf = createNaturesResolver({ species, overrides: {} });
  const grade = filter.grades[filter.grades.length - 1];
  const suggestions = buildMotherNestSuggestions({
    species, owned: all, mode, grade, criteria, naturesOf, coverageByAccount, plans,
  });
  const out: any = { accounts, mode, grade, criteria };
  const lines: string[] = [];
  for (const [account, s] of suggestions) {
    out[account] = {
      gapCount: s.gapCount,
      pairings: s.pairings.map((p) => ({ egg: p.eggName, mother: p.mother.key + ' ' + p.mother.name + ' ' + p.mother.nature, father: p.father.key + ' ' + p.father.name + ' ' + p.father.nature, gain: p.motherGain, val: p.expectedValue })),
      tasks: s.tasks.map((t) => ({ target: t.account, egg: t.eggName, mother: t.mother.key + ' ' + t.mother.name + ' ' + t.mother.nature, father: t.father.key + ' ' + t.father.name + ' ' + t.father.nature, chance: t.chance })),
      low: (s.lowPairings ?? []).map((p) => ({ egg: p.eggName, mother: p.mother.name, father: p.father.name })),
      helps: s.helps.length,
    };
  }
  // per source account (as dashboard groups transfer cards by sourceAccount)
  for (const account of accounts) {
    lines.push(`=== 账号: ${account} ===`);
    const s = suggestions.get(account)!;
    lines.push(`本号内 pairings=${s.pairings.length} tasks=${s.tasks.length}`);
    lines.push('-- 本号内 pairings --');
    s.pairings.forEach((p, i) => lines.push(`${i + 1}. [${p.eggName}] 母:${p.mother.name}(${p.mother.nature}) key=${p.mother.key} | 公:${p.father.name}(${p.father.nature}) key=${p.father.key} gain=${(p.motherGain * 100).toFixed(0)}% exp=${p.expectedValue.toFixed(2)}`));
    // source transfers grouped by source
    const bySource = new Map<string, typeof s.tasks>();
    for (const acc of accounts) {
      for (const t of suggestions.get(acc)!.tasks) {
        if (t.sourceAccount !== account) continue;
        const list = bySource.get(account) ?? [];
        list.push(t);
        bySource.set(account, list);
      }
    }
    lines.push(`-- 出蛋 tasks(全部目标) = ${(bySource.get(account) ?? []).length} --`);
    const fatherCount = new Map<string, string[]>();
    (bySource.get(account) ?? []).forEach((t, i) => {
      lines.push(`${i + 1}. [目标 ${t.account}] [${t.eggName}] 母:${t.mother.name}(${t.mother.nature}) | 公:${t.father.name}(${t.father.nature}) key=${t.father.key} chance=${(t.chance * 100).toFixed(0)}%`);
      const list = fatherCount.get(t.father.key) ?? [];
      list.push(`${t.account}/${t.eggName}`);
      fatherCount.set(t.father.key, list);
    });
    lines.push('-- 同一种公重复 --');
    for (const [k, v] of fatherCount) if (v.length > 1) lines.push(`公 ${k}: ${v.length} 个缺口 => ${v.join(' ; ')}`);
    const localFather = new Map<string, string[]>();
    s.pairings.forEach((p) => { const l = localFather.get(p.father.key) ?? []; l.push(p.eggName); localFather.set(p.father.key, l); });
    for (const [k, v] of localFather) if (v.length > 1) lines.push(`本号公 ${k}: ${v.length} => ${v.join(' ; ')}`);
  }
  writeFileSync('.dsh-tmp/probe-groups.out.json', JSON.stringify(out, null, 1));
  writeFileSync('.dsh-tmp/probe-groups.out.txt', lines.join('\n'));
  console.log(lines.join('\n'));
});

