import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const registryPath = 'docs/设计资产/registry.json';
const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
const htmlPath = 'docs/preview/user-guide-2026-12-20/index.html';
const sha256 = createHash('sha256').update(readFileSync(htmlPath)).digest('hex');
const asset = {
  id: 'user-guide-2026-12-20',
  title: '小布助手对外使用指南手册（2026-12-20 返工稿）',
  status: '评审中',
  releaseScope: '仅原型',
  scope: '对外分享的响应式图文长页（非应用内页面）：价值先行（解决什么问题 / 为什么值得换 / 与常见工具组合差异）、3 分钟上手、看板与收集缺口/怎么补、多号互填与跨号传蛋、换蛋全链路 + 积分循环 + 提效明细、游戏外战斗/跑图采集辅助、QQ 群小阿布（主群 1124313894）与订单提醒、我的/同步/数据、FAQ、下载与反馈。使用 18 张真实界面截图（看板配窝/母本缺口/多号切换/蛋仓/集市/货架/订单/附近/战斗等，示例数据）。依据用户 2026-12-20 08:41 评审反馈返工。',
  remaining: '待 lead 确认 QQ 群内实际指令/接入/计费；服务端 72h 未交付与购买弹层 48h 文案不一致待实现方统一；附近/战斗 3 张截图为本地 dev 注入示例快照（正式站同源码）；无 PDF、无 QQ 群二维码；公网两路径已回读 200（/proto/user-guide-2026-12-20/ 与 /proto/guide/）。',
  files: [{ path: htmlPath, sha256 }],
  evidence: [
    { path: 'docs/preview/user-guide-2026-12-20/README.md', detail: '返工说明：内容对照、截图清单与来源、事实来源（文件:行号）、验证结果、未验证项。' },
    { path: 'docs/preview/user-guide-2026-12-20/capture/verify-final-report.json', detail: '公网 /proto/guide/ 版本：375/390/768/1280 无横向溢出、18 图加载、锚点 0 缺失、6 外链 200、打印顶栏隐藏。' },
    { path: 'docs/preview/user-guide-2026-12-20/screenshots/manual-390.png', detail: '返工后手册 390 宽首屏截图（2026-12-20）。' },
    { path: 'docs/preview/user-guide-2026-12-20/screenshots/manual-1280.png', detail: '返工后手册 1280 宽首屏截图（2026-12-20）。' },
  ],
};
registry.assets = registry.assets.filter((item) => item.id !== asset.id);
registry.assets.push(asset);
writeFileSync(registryPath, JSON.stringify(registry, null, 2) + '\n');
console.log(JSON.stringify({ id: asset.id, sha256, assets: registry.assets.length }));
