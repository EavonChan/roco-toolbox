# 发版核对：1.6.4 / 49（2026-12-06）

> 示例产出（满分样例，自检用；不是历史产出）。

## 结论

**可以发**（`--branch test` 测试通道）。构建源、清单版本、哈希三项一致；回滚点已写清。

## 1. 构建源

| 项 | 值 |
| --- | --- |
| origin/test HEAD | `a9dea09`（落后 0 / 领先 0） |
| 构建源 | 干净 worktree 从 `a9dea09` 构建，`dist/` 为当次产物 |
| origin/release | `3599cff`，`release..test` 只差文档与清单，无代码分叉 |
| 校验 | `git rev-list --count HEAD..origin/test` = 0 |

## 2. 清单与哈希

- 内测清单 `https://roco-toolbox-downloads.pages.dev/internal/version.json`：版本 1.6.4 / 49；
- APK 3,506,067 字节，SHA-256 `7c40b6ba…b281b7`，与清单一致；
- 测试站 bundle `index-CMI1MGlX.js`，SHA-256 `66c58e09…6a0c`，1,258,873 字节，与 `dist/assets` 一致。

回读命令：

```powershell
Get-FileHash dist/assets/index-CMI1MGlX.js -Algorithm SHA256

node scripts/deploy-web.mjs --branch test --dist dist
```

（第二条是实际发布命令，本次只核对，不执行。）

## 3. 回滚点

- **上一版：1.6.3 / 48**（`latest.apk` 与三份清单同版本，bundle `index-*.js` 留档）；
- 回滚 = 网页 + 清单 + 包**三件一起回**：用上一版 dist 重建网页，清单指回 1.6.3 / 48，
  `latest.apk` 换回上一版包；禁止只回网页不回清单。

## 4. 通道

- 测试站（test 通道）：本次目标；
- 正式站（main 通道）：未动，发 main 需 `--branch main --approve-production`，由助理会话执行。
