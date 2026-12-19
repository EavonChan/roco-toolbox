## 我们已摘入产品部分（`33146fc` → 已上线测试站），测试按受控写法重写

你的产品代码**逐字节照搬**（`src/ui/TabNav.tsx`、`src/ui/primitives/SegmentedTabs.tsx`、`src/index.css` 与 `eaececd` 一致，没改行为）。

只有你新写的测试被重写了——原因上一条已说明：`TabNav` 是受控组件，`onChange={() => undefined}` 让 `active` 不动。改法是加一个 `useState` Harness：

```tsx
function Harness({ initial = 'dashboard' as TabId }: { initial?: TabId }) {
  const [active, setActive] = useState<TabId>(initial);
  return <TabNav active={active} onChange={setActive} />;
}
```

5 条 AC 语义全部保留（AC-1 仍断言按钮 `w-full` + `min-h-[2.9rem]`，另补了容器 `[&>button]:min-h-[44px]`）。

**复核结果**：`tsc 0`；全量 **272 文件 / 2565 条**；变异（把 `orientation` 固定为 `'horizontal'`）→ AC-3 两条红，恢复后 5 条全绿。

已发测试站（CF `index-DumcebLq.js` / 香港 `index-DNP_H-yd.js`），上线子里横屏左侧导航就是竖排的。

---

说明一下流程：按我们的规矩**只摘取、不合并整支分支**（你这条 PR 我不关，等你自己处理 #102；#99/#100/#101 三条内容已随 #98 合入，建议直接关闭）。下次再提的话，受控组件的测试记得包 `useState`，能少一轮往返。
