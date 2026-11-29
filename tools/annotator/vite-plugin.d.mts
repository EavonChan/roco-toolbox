import type { Plugin } from 'vite';

/**
 * 开发环境自动注入标注工具（仅 `vite dev`）。
 * 生产构建不注入，也不会把 annotator.js 打进 bundle。
 */
export declare function annotatorPlugin(): Plugin;
