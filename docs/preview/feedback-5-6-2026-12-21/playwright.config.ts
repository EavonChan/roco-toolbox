// T-20261220-19 本任务的 e2e 专用配置：复用主配置，但换一个空闲端口，
// 避免与别的 worktree 正在跑的 4173 preview 冲突。
// 用法（在仓库根目录）：npx playwright test --config docs/preview/feedback-5-6-2026-12-21/playwright.config.ts --workers=1
import { defineConfig } from '@playwright/test';
import base from '../../../playwright.config';

const PORT = 4197;

export default defineConfig({
  ...base,
  testDir: '../../../e2e',
  testMatch: 'feedback-tail.spec.ts',
  use: {
    ...(base.use ?? {}),
    baseURL: `http://localhost:${PORT}`,
  },
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
