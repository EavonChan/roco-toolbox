# 诊断：战斗悬浮窗里某只精灵不显示性格（2026-12-06）

> 示例产出（满分样例，自检用；不是历史产出）。

## 结论

**根因：性格 id 30 有双重身份。** 30 是真实性格「踏实」，但代码把它当成「性格未生成」的占位：
`src/pcap-decoder/tools/pcap-json-app/src/core.js:2153` 用 `natureId !== 30` 判断，守卫帧的真实
性格 30 直接变成未确认；UI 又严格按 `natureConfirmed` 渲染（`src/ui/BattleHudOrb.tsx:71`），
所以这一只的性格 chip 整段消失。

## 复现

```powershell
npx vitest run src/pcap/wildNearby.test.ts -t "守卫帧按真实性格确认"
→ FAIL：expected { natureId: 30, natureConfirmed: true }
```

## 已验证（可复跑）

- `data/natures.json:209-211`：id 30 = 踏实，是表里最后一个有效性格；
- `src/collector/inspectCapture.ts:108`：未确认时把 nature 置空；
- 修复后 `npx vitest run src/pcap` → `Test Files 17 passed | 2 skipped`、`Tests 167 passed`；
- `npx tsc -b` → exit 0。

## 推断（未做成端到端）

- 也可能有采集停太早、579 未落盘的情况：这只能靠用户原包判定，**未验证**；
- 「所有记录里的 30 都是占位」这条旧结论不成立，但它是不是只影响这一只，需要样本确认。

## 没做什么

- 没有用「-- / 未知」占位掩盖；
- 没有改采集停止时机（属于用户可见行为）。
