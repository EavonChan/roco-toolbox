import { readFileSync, writeFileSync } from 'node:fs';
const fx = JSON.parse(readFileSync('src/domain/__fixtures__/backup-breed-pair.json','utf8'));
const items = fx.collections.petBackpack.items;
const female = items.find(p => p.gender === '母');
const male = items.find(p => p.gender === '公');
const natures = ['固执','平和','开朗','聪明','沉默','踏实'];
let n = 2;
for (const nature of natures) {
  items.push({...female, id: `capture_5550001_f${n}`, nature, group: `盒子0${n}`, boxNumber: n});
  n += 1;
}
for (let i=0;i<5;i++) {
  items.push({...male, id: `capture_5550001_m${i}`, group: `盒子1${i}`, boxNumber: 10 + i});
}
fx.meta.counts.petBackpackItems = items.length;
fx.meta.counts.matched = items.length;
fx.meta.counts.male = items.filter(p=>p.gender==='公').length; fx.meta.counts.female = items.filter(p=>p.gender==='母').length;
writeFileSync('docs/preview/feedback-5-6-2026-12-21/fixture-many-pairings.json', JSON.stringify(fx, null, 2));
console.log('pets', items.length);
