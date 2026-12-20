import { readFileSync } from 'node:fs';
const j = JSON.parse(readFileSync('docs/preview/user-guide-2026-12-20/capture/verify-final-report.json', 'utf8'));
for (const r of j.results) {
  console.log(`${r.tag}px overflow=${r.overflow} body=${r.bodyOverflow} images=${r.imgCount} broken=${r.imgBroken.length} anchors=${r.brokenAnchors.length} printTopbar=${r.print.topbar}`);
}
console.log(`links=${j.linkStatus.map((x) => x.status ?? x.error).join(',')}`);
console.log(`checkedAt=${j.checkedAt}`);
