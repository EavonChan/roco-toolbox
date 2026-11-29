# 分析：战斗采集悬浮窗里「性格不显示」（R9，2026-11-29）

> 反馈：「抓到一只踏实的 -97dB 的潇逸龙，没有显示性格，即使重新打开一次采集也没有显示。」
> 现象：悬浮窗第一排是 `小翼龙 ♂ 43级 4dB`，等级和 dB 之间**没有性格 chip**（不是 `--`，是整段不渲染）。
> 本文只查因，不用占位掩盖；占位顶多兜底 UI，不能替代结论。

## 一、结论（TL;DR）

**根因是「性格 id 30」的双重身份：30 是真实性格「踏实」，代码却把它当成「性格未生成」的占位值。**

- `data/natures.json:209-211`：`{ id: 30, name: "踏实", ... }`；生成的 `catalog.json` 里 `natureNamesById[30]` 也是「踏实」。
- **决定性的一处**：`collectSeasonEncounterUnits`（`core.js:2153`）处理的是赛季奇遇守卫帧（`formId=1646` / 4886 / 4890）。守卫的 `field7` 是这只个体的真实性格，30 就是踏实；旧代码写的是 `natureConfirmed: natureId !== 30`，于是「守卫性格=踏实」直接变成「未确认」。
- 另有捕获/背包记录回填（`mergeEncounterDetail`）也把 30 当占位，导致「就算 579 到了也翻不过来」。
- UI 又严格按 `natureConfirmed` 渲染：
  - `src/collector/inspectCapture.ts:108-109`：未确认时 `nature = ''`；
  - `src/ui/BattleHudOrb.tsx:71`：`natureConfirmed && nature` 才 push 性格 chip。

所以**任何真实性格是「踏实」的精灵，确认位永远是 false，性格段一定消失**；重新打开采集只是重放同一份数据，不会变。这正好解释「用着用着突然不显示一个」——只有 30 这一只性格被吞。

## 二、证据

### 1. 30 是真实性格，不是保留值

```
$ node -e "const n=require('./data/natures.json').natures; console.log(n.find(x=>x.id===30))"
{ id: 30, name: '踏实', plus: '生命', minus: '速度', detail: '生命↑ / 速度↓' }

$ node -e "const c=require('./src/pcap-decoder/tools/pcap-json-app/src/generated/catalog.json'); console.log(c.natureNamesById.length, c.natureNamesById[30])"
31 踏实
```

`natureNamesById` 只有 1–30（index 0 未用，31 无名字）。**30 是表里最后一个有效性格**，不是「没有性格」的哨兵值。

### 2. 旧代码里与 30 有关的判定

| 位置 | 旧代码 | 后果 |
| --- | --- | --- |
| `core.js:2153`（`collectSeasonEncounterUnits`） | `natureConfirmed: natureId !== UNASSIGNED_NATURE_ID` | **守卫帧**性格是踏实 → 永不确认（用户这只） |
| `core.js:2101-2103`（`mergeEncounterDetail`） | 非 authoritative 分支同样比 `!== 30` | 普通野生 30 是占位；但定稿记录 30 也被丢 |
| `core.js:2125-2133`（`mergeSeasonEncounterUnit`） | `next.natureConfirmed \|\| previous.natureConfirmed` | 后续帧保留未确认状态，翻不回来 |

修复后：

- `collectSeasonEncounterUnits`：`natureConfirmed: isKnownNatureId(natureId)`（1–30 全有效，30=踏实）。
- `mergeEncounterDetail`：只有定稿来源（579/4934/4908）传 `natureAuthoritative=true`；4890/5107/4900 仍走占位规则（见第三节第 3 问的取舍）。
- 普通野生路径（`parseOwnedPetDetails` / `parseSeasonEncounterUnits` 的 form 1646 过滤）没有放宽。

### 3. 同一份 30，附近列表能显示、战斗卡不能

附近精灵的渲染不经过确认位：

```ts
// src/pcap/wildNearby.ts:126-127
natureId: detail?.natureId ?? null,
nature: detail ? natureNames[String(detail.natureId)] ?? '' : '',
```

也就是说映射表没问题（与派发说明里的已知信息一致）；**问题只在 `natureConfirmed` 的判定**。

### 4. 先红后绿（守卫帧 30）

把 `core.js` 的 2153 行退回旧写法后，守卫帧用例直接红（说明这条测试真的在管这件事）：

```
$ npx vitest run src/pcap/wildNearby.test.ts -t "守卫帧按真实性格确认"
 FAIL  src/pcap/wildNearby.test.ts > 赛季奇遇战（龙棋士） > 性格 30 是「踏实」：守卫帧按真实性格确认
 AssertionError: expected { formId: 1646, …(9) } to match object
   { natureId: 30, natureConfirmed: true, level: 41 }
 ❯ src/pcap/wildNearby.test.ts:161:18
```

修复后（`npx vitest run src/pcap` 全量）：

```
 Test Files  17 passed | 2 skipped (19)
      Tests  167 passed | 2 skipped (169)
```

### 5. 反证：不能用「30 是占位」解释

- 11-06 的原始观察只有一句「**4886 的单位详情里 field7 恒为 30，不是性格**」（`docs/逆向-多多工具箱-持续获取与稀有精灵提示.md:531`）。
- 它只能推出「4886 的 30 不能当性格」，**推不出「所有记录里的 30 都是占位」**；捕获/背包记录里的 field7 是这只个体的定稿值，30 就是踏实。
- 若 30 真是「未生成」专用值，那「踏实」在协议里就没有 id 可用了，与图上/资料里的 30=踏实 矛盾。
- 2026-11-08 的旧结论（深蓝鲸「field7 全是 30 占位」）很可能也是同一个 bug 的早期样本：当时没在游戏里核对那只的性格是不是踏实。

## 三、逐条回答

### 1. `natureConfirmed` 由哪个包/哪段解析置 true？`natureId == 30` 在哪判断？

- 守卫帧（4886/4890）→ `parseSeasonEncounterUnits` / `collectSeasonEncounterUnits`：`core.js:2126-2158`，现在 `natureConfirmed = isKnownNatureId(natureId)`（2153，1–30 全有效）。
- 捕获/背包记录（579/4934/4908）→ `parseOwnedPetDetails` 后 `mergeEncounterDetail`：`core.js:2094-2115`，`options.natureAuthoritative=true` 时 30 也确认；4890/5107/4900 不传。
- 同场重复帧 → `mergeSeasonEncounterUnit`：`core.js:2125-2133`，`next.natureConfirmed || previous.natureConfirmed`（守卫帧现在解析出来就是 true，不会再被冲掉）。
- 30 的判断：`natureConfirmed` 两处；`UNASSIGNED_NATURE_ID`（2080）只服务普通野生/非定稿来源。

### 2. 赛季奇遇守卫的性格确认帧在战斗流程哪个时刻出现？捕获之后还有没有？

- **战斗内**：4886（战斗开始单位详情）/ 4890（战斗内重复下发、奖励登场）里，奇遇形态 `formId=1646` 的单位记录带 field7；若已生成，值是 1–30（11-06 验证过 4=勇敢）。这是最早的来源。
- **捕获后**：579 非空才代表捕获成功，记录里 field15 从临时 unitId 换成真实 petId，字段更全；4934 是背包/仓库同步；4908 也是定稿宠物记录。这三类**都可能出现在捕获之后**，取决于玩家有没有点开背包/仓库、以及采集是否还在跑。
- 结论：**确认帧既可能在战斗内，也可能在捕获后**；不是「只在战斗内」也不是「抓完必到」。

### 3. 为什么这只潇逸龙拿不到确认帧：帧没进文件 / 解析没覆盖 / 合并丢了？

分四层，按证据强弱：

1. **守卫帧解析层（确定有 bug，已修）**：`collectSeasonEncounterUnits` 把守卫的 field7=30（踏实）判成「未确认」，UI 直接不渲染。这一层不需要 579，**光凭战斗帧就足以复现用户截图**——潇逸龙正是「踏实」。
2. **捕获回填层（确定有 bug，已修）**：即使 579/4934/4908 就在文件里、等级/身高/体重全对，记录里的 30 也会被 `mergeEncounterDetail` 的占位规则丢掉。
3. **采集层（待原包判定）**：若文件里根本没有这只的 579/4934/4908，就是采集窗口/时长问题：
   - 战斗模式从「附近」发起时壳会在 8MiB 触发裁剪、只留最近 4MiB（`nativeCollector.ts:16-24`、`MAX_CAPTURE_BYTES` 相关逻辑）；
   - 战斗采集可能在捕获后立刻停止，579/4934 还没落盘。
4. **解析层（待原包判定）**：若 579 有、但新宠协议把性格放到别的 field，或 `bloodId` 为 0 导致 `collectOwnedPetDetails` 整条丢弃（`core.js:2035-2043` 要求 `bloodId > 0`），也会表现为「有记录但没性格」。这一层需要新样本才能改，不能猜。

**当前能下的确定结论**：第 1、2 层都是真实 bug，且第 1 层直接解释用户这只「踏实」守卫；第 3/4 层要靠原包落地判定。为此本轮加了测试站专用的「导出最近一次采集原包」入口（见第六节），拿到包后用探针一次看清。

### 4. 如果确认帧在捕获后才出现，战斗采集停止时机是不是停早了？最小修复？

- 是**可能**停早了：`579` 是捕获成功帧、`4934` 常在回主城/开背包时才下发；如果采集在捕获动画结束就停，这两类都不会进文件。
- 但在没有原包前不能断定这只就是停早了——因为第 1 层的 30 冲突已经足以解释现象。
- 最小修复分两级：
  - **立即能修（本轮已做）**：守卫帧的 30 按「踏实」确认（`collectSeasonEncounterUnits`），捕获/背包定稿记录里的 30 也确认；UI 不做任何占位改动。这样**不需要等捕获后补帧**，战斗内就能显示。
  - **需要采集/协议改动（本轮不做，需壳配合）**：捕获成功（579 非空）后**再多采 N 秒**（建议 5s，或直到出现 4934 / 4908）再允许停止；或在停止时补读一次背包记录。这会改变采集停止行为，属于用户可见口径，先出方案再落。

### 5. 仓库里有没有能复现「natureConfirmed=false 一直不翻转」的 fixture？

有，合成帧就够，且已加回归：

- `src/pcap/seasonEncounterNature.test.ts`：
  - `30 也是真实性格「踏实」：捕获/背包记录里的 30 必须确认`（修复前红）；
  - `普通野生来源的 30 在合并时仍按未生成处理（只有定稿来源才放宽）`（锁边界）；
  - `守卫帧已确认的 30（踏实）不会被之后的非定稿记录冲掉`；
  - 原有 6 条覆盖「已确认不被占位冲掉」「换个体整卡替换」「不同个体不回填」。
- `src/pcap/wildNearby.test.ts`：
  - `性格 30 是「踏实」：守卫帧按真实性格确认`（旧代码下红，见第二节第 4 条）；
  - `普通对战帧（非奇遇形态）的 30 不会产生已确认的奇遇性格`。
- `src/collector/battleTargetStore.test.ts`：`性格 30 = 踏实：确认后按真实性格参与命中`。
- **没有**真实 pcap fixture 能直接造出这条链（`__fixtures__` 里只有家园/分页蛋包/账号切换三份小包）；真实包要用下面的 `probeNature` 探针。

## 四、当前修复内容（已实现）

1. `src/pcap-decoder/tools/pcap-json-app/src/core.js`
   - **`collectSeasonEncounterUnits`（2153）**：`natureConfirmed: isKnownNatureId(natureId)`；守卫帧的 field7 是真实性格，30=踏实，不再用占位哨兵。
   - 新增 `MAX_NATURE_ID = 30` / `isKnownNatureId` / `AUTHORITATIVE_NATURE_OPCODES`（579/4934/4908）。
   - `mergeEncounterDetail(encounter, detail, options)`：定稿来源（579/4934/4908）里的 30 按真实性格确认；战斗帧 4890/5107/4900 仍走占位规则。
   - **为什么这样划分**：`collectSeasonEncounterUnits` 只认 `formId=1646`，是守卫自己的定稿个体，30 必为踏实；`mergeEncounterDetail` 的来源里，579/4934/4908 是个体定稿记录，而 4890/5107 是战斗帧、同一帧可能混有玩家出战宠/普通野生单位，4900 语义未定（一处注释按捕获记录、一处按战斗同步），所以不一律放宽。守卫自己的 30 已由解析层确认，不依赖合并层二次放宽。
   - `collectOwnedPetDetails` / `collectSeasonEncounterUnits` 的有效性格范围统一成 1–30（31 在表里没有名字）。
2. `src/pcap-decoder/tools/pcap-json-app/src/core.d.ts`：补 `options` 与注释。
3. 测试：
   - `src/pcap/wildNearby.test.ts`：守卫帧 30 → 确认/名字踏实（旧代码下红）＋普通对战 30 → 不产生奇遇性格；
   - `src/pcap/seasonEncounterNature.test.ts` +3（定稿 30 确认、非定稿 30 保持、守卫已确认不被冲掉）；
   - `src/collector/battleTargetStore.test.ts` +1（踏实参与命中）；
   - `src/pcap/probeNature.test.ts`（真实原包探针，未设 `PROBE_CAPTURE` 时跳过）。
4. 文档：`docs/逆向-多多工具箱-持续获取与稀有精灵提示.md` 补「30=踏实，不能反推所有 30 都是占位」。

**UI 未改**：`BattleHudOrb` 仍然是「未确认就不渲染性格」，没有 `--`。

## 五、验收命令与真实输出

```
$ npx vitest run src/pcap
 Test Files  17 passed | 2 skipped (19)
      Tests  167 passed | 2 skipped (169)

$ npx tsc -b
EXIT=0

$ node tools/lint-copy.mjs
文案 lint 通过：存量 9 条，新增 0 条。
```

（「我的」页诊断导出入口另有一组测试，见 `SettingsSection.test.tsx` 的 3 条站点/点击用例。）

## 六、用原包继续定位（给下一轮/用户）

本轮新增了测试站专用出口（详情见 `SettingsSection` 改动）：

1. 手机装测试站内测包，进「我的」→ 最下面「导出最近一次采集原包」→「导出」→ 走系统分享发到 QQ/文件。
2. 把包放到电脑，跑：

```powershell
$env:PROBE_CAPTURE="D:\path\capture-xxxx.pcap"
npx vitest run src/pcap/probeNature.test.ts
```

3. 看四个输出：
   - `opcodes`：`579=0` 表示捕获成功帧没进包（停太早/裁剪）；`579>0` 说明有确认帧。
   - `pet records`：匹配卡片等级/身高/体重那条的 `natureId`；`30` 就是踏实。
   - `records matching card by level/height/weight`：空数组说明 579 抓的是另一只/另一形态（或身高体重单位对不上），合并键需要改。
   - `seasonEncounter`：战斗帧里奇遇单位的 natureConfirmed；战斗内 30 仍可能是占位。

判定表：

| 原包情况 | 结论 | 下一步 |
| --- | --- | --- |
| 有 579/4934/4908，natureId=30，卡片能对上 | 旧代码把踏实当占位 | 本轮修复已解决，重发后验证 |
| 有记录但卡片对不上（等级/身高/体重不同） | 卡片显示的不是捕获的那只 | 需要改选单位/合并键（单独方案） |
| 没有 579/4934/4908 | 采集停太早或被裁剪 | 捕获后再多采 5s / 补读 4934（采集层方案） |
| 有 579 但 natureId=0/缺字段 | 新宠协议字段变了 | 用这份样本补解析，不猜 |

## 七、这次没做什么

- 没有加「-- / 未知」占位。
- 没有改战斗采集的停止时机（属于用户可见行为，需要先确认原包和壳行为）。
- 没有猜 579 的字段布局；等真实包再改。
