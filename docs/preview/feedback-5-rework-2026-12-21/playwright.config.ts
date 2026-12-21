// T-20261220-22 返工 e2e 专用配置：复用主配置，但用空闲端口 4198，
// 避免与别的工作区正在跑的 4173 preview 冲突。
// 用法（仓库根目录）：npx playwright test --config docs/preview/feedback-5-rework-2026-12-21/playwright.config.ts --workers=1
import { defineConfig } from '@playwright/test';
import base from '../../../playwright.config';

const PORT = 4198;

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
