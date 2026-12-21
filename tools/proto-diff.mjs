/**
 * 原型 vs 实现 对比工具（2026-11-29）
 *
 * 为什么要有：Phase 1 验收时只看了实现截图和文字结构，没拿确认过的原型当基准，
 * 结果「本机采集/私有同步」没删、身份卡少了角色与按钮、采集卡少了历史行——
 * 这些都是肉眼一比就能看出来的。以后 UI 验收必须过这个工具。
 *
 * 2026-11-29 Phase 1.5 升级（原版只做「原型文字前 12 字是否出现在实现里」）：
 *   - 原型里时间 / 数量 / 结果这些值是**样例值**（`11/28 11:28`、`历史 10 条`、`3 待认领`），
 *     实现里是真实值，逐字比对必然对不上 → 改成按锚点声明的验收规则（正则 / 结构 testid）；
 *   - 原型当前状态为空文字的锚点（notice / 收起中的表单 / 展开区）无法比对文字 →
 *     明确标成「跳过」，不计入缺失（报告里单列原因）；
 *   - `--fixture <json>`：用仓库现有 e2e 播种方式（roco-share）注入一份备份，跑「有数据」状态；
 *   - 自动预置「已读教程 / 已读更新日志」，避免首启浮层盖住页面。
 *
 * 用法：
 *   node tools/proto-diff.mjs <原型.html> <实现 URL> --click=我的 [--fixture src/domain/__fixtures__/backup-sample.json] [--out docs/preview/diff]
 *
 * 产出：
 *   1. proto-390.png / impl-390.png        两边同宽全页截图
 *   2. side-by-side.html                   并排打开，肉眼一比
 *   3. report.md                           原型每个 data-ann 锚点的验收规则与结果
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [protoPath, implUrl, ...rest] = process.argv.slice(2);
if (!protoPath || !implUrl) {
  console.error('用法：node tools/proto-diff.mjs <原型.html> <实现 URL> [--click=标签] [--fixture 备份.json] [--out 目录]');
  process.exit(1);
}
const outIdx = rest.indexOf('--out');
const outDir = outIdx >= 0 ? rest[outIdx + 1] : 'docs/preview/diff';
mkdirSync(outDir, { recursive: true });
const fixtureIdx = rest.indexOf('--fixture');
const fixturePath = fixtureIdx >= 0 ? rest[fixtureIdx + 1] : null;
/** 额外的 localStorage 播种（JSON 文件，key → value），用于积分账本等本地状态。 */
const storageIdx = rest.indexOf('--storage');
const storagePath = storageIdx >= 0 ? rest[storageIdx + 1] : null;
const storageSeed = storagePath ? JSON.parse(readFileSync(resolve(storagePath), 'utf8')) : null;

const VIEWPORT = { width: 390, height: 900 };
const CLICK = (rest.find((a) => a.startsWith('--click=')) || '').replace('--click=', '');
const CLICK2 = (rest.find((a) => a.startsWith('--click2=')) || '').replace('--click2=', '');

/**
 * 原型锚点 → 实现验收规则。
 *
 * 通用规则：`text` 里的正则必须命中实现页面可见文字；`testid` 里的 testid 必须存在。
 * 只有原型里是固定文案的锚点才写死文字；数字 / 时间 / 结果这类样例值用正则。
 * 结构型锚点（如角色 chips 行）只校验 testid —— 角色名来自本机数据，不写死。
 */
const ANCHOR_RULES = {
  // 家园 · 母本详情悬浮窗（2026-12-05）
  'home-pair-card': { testid: ['home-pair-card'] },
  'home-pair-mother-clickable': { testid: ['home-pair-mother-clickable'] },
  'home-mother-dialog': { testid: ['home-mother-dialog'] },
  'home-mother-dialog-pair': { testid: ['home-mother-dialog-pair'] },
  'home-mother-dialog-pending': { testid: ['home-mother-dialog-pending'], text: /待补母本/ },
  'home-mother-dialog-close': { testid: ['home-mother-dialog-close'] },
  'mother-sort-bar': { testid: ['mother-sort-bar'] },
  'mother-sort-group': { text: /按蛋组/ },
  'mother-sort-number': { text: /按图鉴号/ },
  'mother-fill-summary': { testid: ['mother-fill-summary'] },
  'mother-chain-list': { testid: ['mother-chain-row'] },
  'egg-group-row': { testid: ['mother-egg-group-row'] },
  'egg-group-label': { testid: ['mother-chain-group-title'] },
  'mother-chain-card': { testid: ['mother-chain-row'] },
  'profile-page': { testid: ['profile-home'] },
  'profile-home': { testid: ['profile-home'] },
  'app-header': { testid: ['app-refresh'] },
  'app-header-row': { testid: ['app-refresh'] },
  'app-title': { text: /小布助手/ },
  'app-refresh': { testid: ['app-refresh'], text: /刷新/ },
  'app-tour': { testid: ['guide-open'], text: /教程/ },
  'version-row': { testid: ['app-version'] },
  'version-text': { text: /版本 / },
  'settings-list': { testid: ['profile-settings-list'] },
  'identity-card': { testid: ['profile-header'], text: /本机模式 · 未登录|已登录/ },
  'identity-avatar': { testid: ['profile-header-avatar'] },
  'identity-name': { testid: ['profile-header-name'], text: /本机模式 · 未登录|已登录/ },
  'identity-register': { text: /注册/ },
  'identity-login': { text: /登录/ },
  'identity-roles': { testid: ['profile-header-roles'] },
  'identity-main': { testid: ['profile-header-identity'], text: /本机模式 · 未登录|已登录/ },
  'identity-name-btn': { testid: ['profile-header-identity'] },
  'identity-role-chip': { testid: ['profile-header-roles'] },
  'identity-actions': { text: /注册|同步/ },
  'egg-card': { testid: ['profile-egg-card'], text: /我的蛋仓/ },
  'egg-title': { text: /我的蛋仓/ },
  'egg-badge': { text: /待标注/ },
  'egg-sub': { text: /采集覆盖 · 标注/ },

  // 四入口（2026-12-07，替换蛋仓 / 小组两卡）
  'quick-entries': { testid: ['profile-quick-entries'] },
  'entry-egg': { testid: ['profile-egg-card'], text: /我的蛋仓/ },
  'entry-egg-iconbox': { testid: ['profile-entry-egg-icon'] },
  'entry-egg-icon': { testid: ['profile-entry-egg-icon'] },
  'entry-egg-title': { testid: ['profile-entry-egg-stock'], text: /我的蛋仓/ },
  'entry-egg-badge': { testid: ['profile-egg-badge'], text: /待标注\s*\d+/ },
  'entry-egg-sub': { testid: ['profile-egg-sub'], text: /采集覆盖 · 标注/ },
  'entry-points': { testid: ['profile-entry-points'], text: /我的积分/ },
  'entry-points-iconbox': { testid: ['profile-entry-points-icon'] },
  'entry-points-icon': { testid: ['profile-entry-points-icon'] },
  'entry-points-title': { testid: ['profile-entry-points-title'], text: /我的积分/ },
  'entry-points-signin': { testid: ['profile-entry-points-signin'], text: /签到|已签/ },
  'entry-points-sub': { testid: ['profile-entry-points-line'] },
  'entry-points-value': { testid: ['profile-entry-points-value'], text: /[\d,]+/ },
  'entry-points-unit': { testid: ['profile-entry-points-unit'], text: /分/ },
  'entry-shelf': { testid: ['profile-shelf-card'], text: /我的货架/ },
  'entry-shelf-iconbox': { testid: ['profile-entry-shelf-icon'] },
  'entry-shelf-icon': { testid: ['profile-entry-shelf-icon'] },
  'entry-shelf-title': { testid: ['profile-entry-shelf'], text: /我的货架/ },
  'entry-shelf-badge': { testid: ['profile-shelf-badge'], text: /\d+/ },
  'entry-shelf-sub': { testid: ['profile-shelf-sub'], text: /在售\s*\d+\s*颗/ },
  'entry-orders': { testid: ['profile-order-card'], text: /我的订单/ },
  'entry-orders-iconbox': { testid: ['profile-entry-orders-icon'] },
  'entry-orders-icon': { testid: ['profile-entry-orders-icon'] },
  'entry-orders-title': { testid: ['profile-entry-orders'], text: /我的订单/ },
  'entry-orders-badge': { testid: ['profile-order-badge'], text: /\d+/ },
  'entry-orders-sub': { testid: ['profile-order-sub'], text: /待发货\s*\d+\s*·\s*待确认\s*\d+/ },

  // 积分明细页（第二页，点积分卡本体后出现）
  'points-detail': { testid: ['profile-points-detail'] },
  'points-detail-head': { testid: ['profile-points-head'] },
  'points-back': { testid: ['profile-points-back'], text: /我的/ },
  'points-detail-title': { testid: ['profile-points-title'], text: /积分明细/ },
  'points-detail-body': { testid: ['profile-points-detail'] },
  'points-summary': { testid: ['points-summary'] },
  'points-available-box': { testid: ['points-available-box'] },
  'points-available': { testid: ['points-available'], text: /[\d,]+/ },
  'points-settling-box': { testid: ['points-settling-box'] },
  'points-settling': { testid: ['points-settling'], text: /[\d,]+/ },
  'points-ledger': { testid: ['points-ledger'], text: /流水列表/ },
  'points-ledger-title': { text: /流水列表/ },
  'points-ledger-rows': { testid: ['points-ledger-rows'] },
  'ledger-row-1': { testid: ['points-ledger-row'] },
  'ledger-row-2': { testid: ['points-ledger-row'] },
  'ledger-row-3': { testid: ['points-ledger-row'] },
  'ledger-row-4': { testid: ['points-ledger-row'] },
  'ledger-row-5': { testid: ['points-ledger-row'] },
  'ledger-row-today': { testid: ['points-ledger-row'] },
  'signin-records': { testid: ['signin-records'], text: /签到记录/ },
  'signin-records-title': { text: /签到记录/ },
  'signin-record-rows': { testid: ['signin-record-rows'] },
  'signin-record-1': { testid: ['signin-record-row'] },
  'signin-record-2': { testid: ['signin-record-row'] },
  'signin-record-3': { testid: ['signin-record-row'] },
  'signin-record-today': { testid: ['signin-record-row'] },
  'collect-nearby': { testid: ['profile-collect-card'], text: /采集[\s\S]*附近精灵/ },
  'collect-card': { testid: ['profile-collect-card'], text: /采集/, },
  'collect-head': { text: /采集/ },
  'collect-title': { text: /采集/ },
  'collect-status': { text: /已停止|采集中|已导入/ },
  'collect-chip': { text: /已停止|采集中|已导入/ },
  'collect-last': { text: /上次/ },
  'collect-meta': { text: /上次/ },
  'collect-result': { text: /新增|采集/ },
  'collect-data': { text: /暂无采集记录|已导入|已保存|采集失败/ },
  'collect-history': { testid: ['profile-collect-history'], text: /历史 \d+ 条/ },
  'collect-start': { text: /单次采集/ },
  'near-card': { testid: ['profile-nearby-card'], text: /附近精灵/ },
  'nearby-card': { testid: ['profile-nearby-card'], text: /附近精灵/ },
  'nearby-head': { text: /附近精灵/ },
  'near-title': { text: /附近精灵/ },
  'nearby-title': { text: /附近精灵/ },
  'near-more': { text: /完整列表 ›/ },
  'nearby-more': { text: /完整列表 ›/ },
  'near-num': { testid: ['profile-nearby-count'], text: /\d+\s*只/ },
  'nearby-count': { testid: ['profile-nearby-count'], text: /\d+\s*只/ },
  'near-meta': { text: /稀有 \d+ · 目标 \d+ 只/ },
  'nearby-meta': { text: /稀有 \d+ · 目标 \d+ 只/ },
  'near-seg': { text: /战斗 .*跑图/ },
  'nearby-mode': { text: /战斗 .*跑图/ },
  'nearby-mode-battle': { text: /战斗/ },
  'nearby-mode-map': { text: /跑图/ },
  'near-live': { testid: ['profile-nearby-live'], text: /持续采集/ },
  'nearby-live': { testid: ['profile-nearby-live'], text: /持续采集/ },
  rows: { testid: ['profile-guide', 'profile-settings-more', 'profile-settings-clear'], text: /新手引导/ },
  'settings-guide': { testid: ['profile-guide'], text: /新手引导/ },
  'settings-export': { testid: ['profile-settings-more'], text: /导出/ },
  'settings-analytics': { text: /使用统计/ },
  'settings-analytics-toggle': { text: /已开启|已关闭/ },
  'settings-theme': { testid: ['profile-settings-theme'], text: /外观画风/ },
  'settings-clear': { testid: ['profile-settings-clear'], text: /清空本机数据/ },
  'row-guide': { text: /新手引导 .*重看一遍/ },
  'row-export': { text: /导出 \/ 数据来源 .*设置/ },
  'row-stats': { text: /使用统计[\s\S]*已开启/ },
  'row-wipe': { text: /清空本机数据 .*不可撤销/ },
  version: { text: /版本 / },

  // 看板（极简工作室皮肤）2026-12-02
  'tab-nav': { text: /看板[\s\S]*家园[\s\S]*收集[\s\S]*换蛋[\s\S]*我的/ },
  'dashboard-page': { testid: ['dashboard-page'] },
  'target-mode': { testid: ['target-mode'] },
  'dashboard-account-summary': { testid: ['dashboard-account-summary'] },
  'dashboard-target-mode': { testid: ['target-mode-perfect', 'target-mode-medal'] },
  'dashboard-target-help': { testid: ['dashboard-target-help'] },
  'dashboard-target-combinations': { testid: ['dashboard-target-combinations'] },
  'target-grade-dawan': { testid: ['dashboard-target-grade-大婉'] },
  'target-grade-dacu': { testid: ['dashboard-target-grade-大粗'] },
  'target-grade-xiaowan': { testid: ['dashboard-target-grade-小婉'] },
  'target-grade-xiaocu': { testid: ['dashboard-target-grade-小粗'] },
  'dashboard-progress': { text: /种公全收集[\s\S]*母本全收集/ },
  'progress-card-action-stud': { testid: ['progress-card-action-stud'] },
  'progress-card-action-mother': { testid: ['progress-card-action-mother'] },
  'import-addition-card': { text: /本次新增/ },
  'import-result-account': { testid: ['import-result-account'] },
  'import-result-stud': { testid: ['import-result-stud'] },
  'dashboard-action-switch': { testid: ['dashboard-action-switch'] },
  'nest-summary': { testid: ['nest-summary'] },
};

// 货架与备货仓库 v4（2026-12-20，T-20261220-11）——只追加本批锚点规则，不改既有规则。
Object.assign(ANCHOR_RULES, {
  'app-topbar': { testid: ['app-refresh'], text: /小布助手[\s\S]*刷新[\s\S]*教程/ },
  'app-tutorial': { testid: ['guide-open'], text: /教程/ },
  'app-nav': { testid: ['tab-nav-segments'], text: /看板[\s\S]*家园[\s\S]*收集[\s\S]*换蛋[\s\S]*我的/ },
  'app-tab-dashboard': { testid: ['tab-nav-segments'], text: /看板/ },
  'app-tab-home': { testid: ['tab-nav-segments'], text: /家园/ },
  'app-tab-collection': { testid: ['tab-nav-segments'], text: /收集/ },
  'app-tab-groups': { testid: ['tab-nav-segments'], text: /换蛋/ },
  'app-tab-profile': { testid: ['tab-nav-segments'], text: /我的/ },
  'hub-nav': { testid: ['egg-hub-nav'], text: /计划收集[\s\S]*集市[\s\S]*蛋仓[\s\S]*货架[\s\S]*订单/ },
  'egg-hub-entry-mine': { testid: ['egg-hub-tab-mine'], text: /计划收集/ },
  'egg-hub-entry-market': { testid: ['egg-hub-tab-market'], text: /集市/ },
  'egg-hub-entry-stock': { testid: ['egg-hub-entry-stock'], text: /蛋仓/ },
  'egg-hub-entry-shelf': { testid: ['egg-hub-entry-shelf'], text: /货架/ },
  'egg-hub-entry-orders': { testid: ['egg-hub-entry-orders'], text: /订单/ },
  'shelf-sub-tabs': { testid: ['shelf-sub-tabs'], text: /在售货架[\s\S]*备货仓库/ },
  'shelf-tab-onsale': { testid: ['shelf-tab-onsale'], text: /在售货架/ },
  'shelf-tab-onsale-count': { testid: ['shelf-tab-onsale-count'] },
  'shelf-tab-warehouse': { testid: ['shelf-tab-warehouse'], text: /备货仓库/ },
  'shelf-tab-warehouse-count': { testid: ['shelf-tab-warehouse-count'] },
  'shelf-ordered-notice': { testid: ['shelf-ordered-notice'], text: /颗已被下单，不在在售货架；去订单页处理/ },
  'shelf-ordered-go': { testid: ['shelf-ordered-go'], text: /去订单/ },
  'shelf-empty': { testid: ['shelf-empty'], text: /在售货架是空的/ },
  'shelf-empty-go-warehouse': { testid: ['shelf-empty-go-warehouse'], text: /去备货仓库上架/ },
  'onsale-list': { testid: ['onsale-list'] },
  'warehouse-tools': { testid: ['warehouse-tools'] },
  'warehouse-all-list': { testid: ['warehouse-all-list'], text: /全选上架/ },
  'warehouse-search-box': { testid: ['warehouse-search-box', 'warehouse-search'] },
  'warehouse-search': { testid: ['warehouse-search'] },
  'warehouse-filters': { testid: ['warehouse-filters'] },
  'warehouse-filter-all': { testid: ['warehouse-filter-all'], text: /全部/ },
  'warehouse-filter-green': { testid: ['warehouse-filter-green'], text: /绿窝/ },
  'warehouse-filter-self': { testid: ['warehouse-filter-self'], text: /自产/ },
  'warehouse-hit-count': { testid: ['warehouse-hit-count'], text: /命中/ },
  'warehouse-list': { testid: ['warehouse-list'] },
  'warehouse-unsellable-note': { testid: ['warehouse-unsellable-note'], text: /待标注、父母不全或缺奖牌的蛋不在这里，统一在蛋仓处理。/ },
  'warehouse-go-stock': { testid: ['warehouse-go-stock'], text: /去蛋仓/ },
  'warehouse-empty': { testid: ['warehouse-empty'], text: /备货仓库是空的/ },
  'warehouse-empty-go-stock': { testid: ['warehouse-empty-go-stock'], text: /去蛋仓看看/ },
  'warehouse-no-match': { testid: ['warehouse-no-match'], text: /没有符合条件的备货/ },
  'warehouse-clear-filters': { testid: ['warehouse-clear-filters'], text: /清空筛选/ },
  'warehouse-batch-bar': { testid: ['warehouse-batch-bar'] },
  'warehouse-batch-count': { testid: ['warehouse-batch-count'], text: /已选/ },
  'warehouse-batch-button': { testid: ['warehouse-batch-button'], text: /批量上架/ },
});
for (const id of ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']) {
  for (const part of ['card', 'name', 'badges', 'price', 'traits', 'measure', 'edit', 'delist']) {
    ANCHOR_RULES[`onsale-${part}-${id}`] = { testid: [`onsale-${part}-${id}`] };
  }
}
for (const id of ['s1', 's4', 's6', 's7']) {
  ANCHOR_RULES[`onsale-trust-${id}`] = { testid: [`onsale-trust-${id}`] };
}
for (const id of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8']) {
  for (const part of ['row', 'check', 'name', 'traits', 'measure', 'list']) {
    ANCHOR_RULES[`warehouse-${part}-${id}`] = { testid: [`warehouse-${part}-${id}`] };
  }
}
for (const id of ['w1', 'w3', 'w5', 'w6']) {
  ANCHOR_RULES[`warehouse-trust-${id}`] = { testid: [`warehouse-trust-${id}`] };
}
for (const id of ['w1', 'w3', 'w5', 'w8']) {
  ANCHOR_RULES[`warehouse-lastprice-${id}`] = { testid: [`warehouse-lastprice-${id}`], text: /上次定价/ };
}

// 集市买方体验 P1（2026-12-21，T-20261220-18）——只追加本批锚点规则，不改既有规则。
Object.assign(ANCHOR_RULES, {
  'wallet': { testid: ['market-balance'], text: /可用\s*\d+\s*分\s*·\s*结算中\s*\d+\s*分/ },
  'result-summary': { testid: ['market-result-summary'], text: /共\s*\d+\s*种\s*·\s*\d+\s*只在售|集市暂无在售/ },
  // 2026-12-21 返工（T-20261220-23）：筛选改为复用精灵背包共享 FilterPanel（toggle 在卡片头、
  // 已选摘要/重置计数同 MyPets），旧自造 chips 行 / toolbar 内筛选按钮不再存在。
  'market-toolbar': { testid: ['market-toolbar'], text: /排序/ },
  'active-chips': { testid: ['market-filter-panel', 'market-filter-toggle'], text: /筛选/ },
  'compare-grid': { testid: ['market-grid'] },
  'empty-market': { testid: ['market-empty-market'], text: /集市暂时没有在售的蛋/ },
  'filter-empty': { testid: ['market-empty-filtered'], text: /没有符合条件的蛋/ },
  'parents': { testid: ['parents-section'], text: /亲本/ },
  'egg-info': { testid: ['egg-info'], text: /身高[\s\S]*体重[\s\S]*获取时间[\s\S]*标注来源/ },
  'sibling-strip': { testid: ['sibling-strip'] },
  'confirm-egg-summary': { testid: ['confirm-egg-summary'], text: /布是石/ },
  'confirm-money': { testid: ['confirm-money'], text: /售价[\s\S]*可用余额[\s\S]*买后余额/ },
  'confirm-seller': { testid: ['confirm-seller'], text: /卖家[\s\S]*阿布的蛋铺/ },
  'confirm-rules': { testid: ['delivery-rules'], text: /72 小时[\s\S]*48 小时/ },
  'success-view': { testid: ['success-view'], text: /下单成功/ },
  'success-rules': { testid: ['success-rules'], text: /等待卖家发货 · 72 小时[\s\S]*48 小时/ },
  'detail-sheet': { testid: ['detail-dialog'] },
  'sheet-body': { testid: ['sheet-body'] },
  'sheet-foot': { testid: ['sheet-foot'] },
});
for (const species of ['布是石', '火豆丁', '可立鸡', '喵喵', '水蓝蓝']) {
  ANCHOR_RULES[`compare-card-${species}`] = { testid: ['compare-card'], text: new RegExp(species) };
}
for (const index of [0, 1, 2]) {
  ANCHOR_RULES[`parent-card-${index}`] = { testid: ['pairing-pet-card'] };
  ANCHOR_RULES[`parent-missing-${index}`] = { testid: ['pairing-pet-card-missing'] };
}

/** 原型当前状态里 text 为空的锚点：没有可比的文字，单列原因、不计缺失。 */
const SKIPPED_ANCHORS = {
  'identity-notice': '原型默认隐藏（notice 为空）',
  'account-form-card': '原型默认收起（卡下表单为空）',
  'row-body': '原型默认收起（展开区为空）',
  // 原型手机外壳（状态栏 / 电量 / 整机）不属于应用页面内容
  'prototype-phone': '原型手机外壳',
  'phone-status': '原型手机状态栏',
  'phone-brand': '原型手机状态栏',
  'phone-battery': '原型手机状态栏',
  'phone-time': '原型手机状态栏',
  // 货架 v4：原型左下角的评审状态切换面板，不是应用页面内容
  'demo-panel': '原型演示面板（仅评审）',
  // 集市 P1：原型演示数据里的「小不点 / 毛毛虫」不在当前图鉴（无 gameId / 蛋图），
  // 预览夹具用同结构真实物种「圣剑侍从 / 可爱猿」替换；compare-card 结构锚点另覆盖。
  'compare-card-小不点': '预览夹具物种替换为圣剑侍从（图鉴无小不点）',
  'compare-card-毛毛虫': '预览夹具物种替换为可爱猿（图鉴无毛毛虫）',
};

/** 首启 / 教程 / 更新日志都是「盖一层」的浮层：截实现前先按 e2e 的预置口径标已读。 */
function readSeenStorage() {
  const root = process.cwd();
  const entries = [];
  try {
    const tourSource = readFileSync(join(root, 'src', 'ui', 'tour.ts'), 'utf8');
    const matched = tourSource.match(/TOUR_VERSION\s*=\s*'([^']+)'/);
    const version = matched ? matched[1] : '';
    if (version) {
      for (const segment of ['start', 'dashboard', 'collection', 'groups', 'home', 'profile']) {
        entries.push({ name: `roco.tourSeen.${segment}`, value: version });
      }
    }
  } catch {
    // 读不到就不预置；最坏是多一张引导浮层，报告里能看出来
  }
  try {
    const changelog = JSON.parse(readFileSync(join(root, 'src', 'data', 'changelog.json'), 'utf8'));
    const latest = changelog?.entries?.[0]?.id;
    if (latest) entries.push({ name: 'roco.changelogSeen', value: latest });
  } catch {
    // 同上
  }
  return entries;
}
const SEEN_STORAGE = readSeenStorage();

const browser = await chromium.launch();

/** 用 e2e 同一条「壳内采集」路径注入备份：route 掉分享地址 → 派发 roco-share 事件。 */
async function seedFixture(page, file) {
  const body = readFileSync(resolve(file));
  const url = `https://roco-share.invalid/proto-diff/${Date.now()}.json`;
  await page.route(url, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/octet-stream',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body,
    }),
  );
  await page.evaluate(
    ({ captureUrl, fileName }) => {
      window.__rocoPendingShare = { kind: 'capture', name: fileName, url: captureUrl };
      window.dispatchEvent(new Event('roco-share'));
    },
    { captureUrl: url, fileName: 'proto-diff-fixture.json' },
  );
  await page
    .waitForFunction(() => document.body.innerText.includes('已保存到本机'), null, {
      timeout: 30_000,
    })
    .catch(() => console.log('  (fixture 播种未等到「已保存到本机」，继续截图)'));
  await page.waitForTimeout(800);
}

async function shoot(url, file, { seed = null, storage = null } = {}) {
  // 原型是给人看的桌面页（手机壳 + 右侧标注栏），390 视口会把手机挤出屏幕
  // → 原型用宽视口渲染，再只截 `#phone` 这一列；实现是本应用的 390 页面。
  const isProto = /\.html?(?:$|\?)/.test(url) || url.startsWith('file:');
  const ctx = await browser.newContext({
    viewport: isProto ? { width: 1280, height: 1000 } : VIEWPORT,
    deviceScaleFactor: 2,
  });
  if (SEEN_STORAGE.length > 0) {
    await ctx.addInitScript((items) => {
      for (const item of items) window.localStorage.setItem(item.name, item.value);
    }, SEEN_STORAGE);
  }
  if (storage && Object.keys(storage).length > 0) {
    await ctx.addInitScript((items) => {
      for (const [name, value] of Object.entries(items)) {
        window.localStorage.setItem(name, typeof value === 'string' ? value : JSON.stringify(value));
      }
    }, storage);
  }
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1800);
  if (seed) await seedFixture(page, seed);
  if (CLICK) {
    try {
      await page.getByText(CLICK, { exact: false }).first().click({ timeout: 3000 });
      await page.waitForTimeout(1200);
    } catch {
      console.log('  (click failed, screenshot current page)');
    }
  }
  if (CLICK2) {
    try {
      await page.getByText(CLICK2, { exact: false }).first().click({ timeout: 3000 });
      await page.waitForTimeout(1200);
    } catch {
      console.log('  (click2 failed, screenshot current page)');
    }
  }
  // 把可滚动容器展开，拍全页（原型是内部滚动，不是 body 滚动）
  await page.evaluate(() => {
    // dev 模式会注入标注工具（#roco-annotate-host）：它不属于页面，截图前摘掉
    document.getElementById('roco-annotate-host')?.remove();
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 8) {
        el.style.height = 'auto';
        el.style.maxHeight = 'none';
        el.style.overflow = 'visible';
      }
    }
    if (document.body) document.body.style.overflow = 'visible';
    // 原型是「手机壳 + 内部滚动」：把壳撑开、内部滚动改静态，只截手机这一列（不带标注工具栏）
    const phone = document.querySelector('#phone');
    if (phone) {
      for (const chrome of document.querySelectorAll('.topbar, .side')) {
        chrome.remove();
      }
      phone.style.height = 'auto';
      phone.style.overflow = 'visible';
      const chrome = phone.querySelector('.chrome');
      if (chrome) chrome.style.position = 'static';
      const scroll = phone.querySelector('.scroll');
      if (scroll) {
        scroll.style.position = 'static';
        scroll.style.height = 'auto';
        scroll.style.maxHeight = 'none';
        scroll.style.overflow = 'visible';
      }
      const wrap = phone.closest('.phone-wrap');
      if (wrap) {
        wrap.style.padding = '0';
        wrap.style.display = 'block';
      }
      const center = phone.closest('.center');
      if (center) {
        center.style.display = 'block';
        center.style.padding = '0';
        center.style.overflow = 'visible';
      }
      const shell = phone.closest('.shell');
      if (shell) {
        shell.style.display = 'block';
        shell.style.height = 'auto';
      }
    }
  });
  await page.waitForTimeout(400);
  const phoneEl = await page.$('#phone');
  if (phoneEl) await phoneEl.screenshot({ path: resolve(outDir, file) });
  else await page.screenshot({ path: resolve(outDir, file), fullPage: true });
  const collected = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('[data-ann]')) {
      const style = getComputedStyle(el);
      out.push({
        ann: el.getAttribute('data-ann'),
        text: (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40),
        // 原型里隐藏的第二页 / 横屏导航没有可比的文字，单列跳过，不算缺失。
        hidden: style.display === 'none' || style.visibility === 'hidden' || el.getClientRects().length === 0,
      });
    }
    const testids = new Set();
    for (const el of document.querySelectorAll('[data-testid]')) testids.add(el.getAttribute('data-testid'));
    return {
      anchors: out,
      testids: [...testids],
      text: (document.body.innerText || '').replace(/\s+/g, ' '),
    };
  });
  await ctx.close();
  return collected;
}

const proto = await shoot(pathToFileURL(resolve(protoPath)).href, 'proto-390.png');
const impl = await shoot(implUrl, 'impl-390.png', { seed: fixturePath, storage: storageSeed });

const implText = impl.text || '';
const testidSet = new Set(impl.testids);
const rows = proto.anchors.map((anchor) => {
  if (SKIPPED_ANCHORS[anchor.ann]) {
    return { ann: anchor.ann, text: anchor.text, rule: `跳过：${SKIPPED_ANCHORS[anchor.ann]}`, hit: true, skipped: true };
  }
  if (anchor.hidden) {
    return { ann: anchor.ann, text: anchor.text, rule: '跳过：原型当前隐藏（无可见文字）', hit: true, skipped: true };
  }
  const rule = ANCHOR_RULES[anchor.ann];
  if (!rule) {
    // 新锚点没有登记规则：退回「原型文字前 12 字（数字归一）」命中，至少不放水
    const key = anchor.text.slice(0, 12).replace(/\d+/g, '#');
    const hit = key.length > 0 && implText.replace(/\d+/g, '#').includes(key);
    return { ann: anchor.ann, text: anchor.text, rule: '未登记规则（退回文字包含）', hit };
  }
  const parts = [];
  let hit = true;
  for (const id of rule.testid || []) {
    const found = testidSet.has(id);
    parts.push(`${found ? '有' : '缺'} [data-testid=${id}]`);
    if (!found) hit = false;
  }
  if (rule.text) {
    const found = rule.text.test(implText);
    parts.push(`${found ? '命中' : '未命中'} ${rule.text}`);
    if (!found) hit = false;
  }
  return { ann: anchor.ann, text: anchor.text, rule: parts.join('；'), hit };
});

const skipped = rows.filter((r) => r.skipped);
const checked = rows.filter((r) => !r.skipped);
const missing = checked.filter((r) => !r.hit);

const report = [
  `# 原型 vs 实现 对比（${new Date().toLocaleString('zh-CN')}）`,
  '',
  `- 原型：\`${protoPath}\``,
  `- 实现：${implUrl}${fixturePath ? `（已播种 \`${fixturePath}\`）` : '（无数据状态）'}`,
  `- 宽度：390（deviceScaleFactor 2）`,
  '',
  '## 汇总',
  '',
  `- 原型锚点 ${rows.length} 个：可文本/结构比对 ${checked.length} 个，**缺失 ${missing.length} 个**，跳过 ${skipped.length} 个（原型当前状态为空文字）`,
  '',
  '## 逐项对齐表',
  '',
  '| data-ann | 原型文字 | 实现验收规则 | 结果 |',
  '| --- | --- | --- | --- |',
  ...rows.map(
    (r) => `| \`${r.ann}\` | ${(r.text || '(空)').replace(/\|/g, '\\|')} | ${r.rule} | ${r.skipped ? '跳过' : r.hit ? '✓' : '✗ 缺失'} |`,
  ),
  '',
  missing.length
    ? '## 缺失/不一致\n\n' + missing.map((r) => `- \`${r.ann}\`：${r.rule}`).join('\n')
    : '## 缺失：无',
  '',
  '> 文本命中只说明「有这几个字 / 结构在」；卡片布局、背景、按钮是否同排仍需看并排图：`side-by-side.html`',
  '',
].join('\n');
writeFileSync(resolve(outDir, 'report.md'), report, 'utf8');

writeFileSync(
  resolve(outDir, 'side-by-side.html'),
  `<!doctype html><meta charset="utf-8"><title>原型 vs 实现</title>
<style>body{margin:0;font:13px -apple-system,"PingFang SC",sans-serif;background:#0f172a;color:#e2e8f0}
.wrap{display:flex;gap:12px;padding:12px}.col{flex:1;min-width:0}
h2{font-size:13px;margin:0 0 6px;color:#94a3b8}img{width:100%;display:block;border-radius:8px;background:#fff}</style>
<div class="wrap">
  <div class="col"><h2>原型（${basename(protoPath)}）</h2><img src="proto-390.png"></div>
  <div class="col"><h2>实现（${implUrl}）${fixturePath ? ' · 有数据' : ' · 无数据'}</h2><img src="impl-390.png"></div>
</div>`,
  'utf8',
);

await browser.close();
console.log(
  `原型锚点 ${rows.length} 个：可比 ${checked.length} 个，缺失 ${missing.length} 个，跳过 ${skipped.length} 个`,
);
if (missing.length) for (const m of missing) console.log(`  ✗ ${m.ann}：${m.rule}`);
console.log(`产出：${outDir}/proto-390.png、impl-390.png、side-by-side.html、report.md`);
