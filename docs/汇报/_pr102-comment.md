## 自动复核：这条 PR 的自带测试在最新 `test` 上 **2/5 红**

我把 `eaececd` cherry-pick 到 `origin/test@61ca9b1`：**无冲突**，`tsc -b` = 0，产品代码（`TabNav.tsx` 用 `useLandscape()` 给 `SegmentedTabs` 传 `orientation`、触区 40→44px）看着没问题。但新增的 `src/ui/TabNav.landscape.test.tsx` 有两条失败：

```
FAIL AC-3：横屏切换页签时滑块按 Y 轴 translateY
  expected 'translateY(100%)'  received 'translateY(0%)'

FAIL AC-5：竖屏时 tablist 保持 grid 横排，滑块 translateX
  expected 'translateX(200%)'  received 'translateX(100%)'
```

### 原因：`TabNav` 是受控组件

```tsx
// src/ui/TabNav.tsx
export interface TabNavProps { active: TabId; onChange: (tab: TabId) => void }
export function TabNav({ active, onChange }: TabNavProps) { … }
```

你的测试是这么写的：

```tsx
render(<TabNav active="dashboard" onChange={() => undefined} />);
fireEvent.click(screen.getByRole('button', { name: '家园' }));
expect(screen.getByTestId('tab-nav-slider').style.transform).toBe('translateY(100%)'); // ← 实际 0%
```

`onChange` 是空实现、`active` 永远是 `dashboard`，滑块不会动，所以断言必然失败。仓库里原有的 `src/ui/TabNav.test.tsx`（5 条）是绿的，说明不是我们这边改坏的。

### 建议改法（二选一）

1. **用受控 wrapper**（最小改动）：
```tsx
function Harness({ initial }: { initial: TabId }) {
  const [active, setActive] = useState(initial);
  return <TabNav active={active} onChange={setActive} />;
}
```
2. 或者点完之后 `rerender(<TabNav active="home" … />)` 再断言。

改完这两条应该就绿了。改了之后我再复核一次，没问题就摘进来发测试站。

---

附：这条 PR 的产品部分我们**没有异议**（横屏左侧导航竖排是 12-09 定的口径，这次是回归修复），只卡测试。
