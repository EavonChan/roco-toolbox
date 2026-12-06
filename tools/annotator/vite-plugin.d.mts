import type { Plugin } from 'vite';

/**
 * 开发环境自动注入标注工具（仅 `vite dev`）。
 * 生产构建不注入，也不会把 annotator.js 打进 bundle。
 */
export declare function annotatorPlugin(): Plugin;

/**
 * 构建期注入标注工具（S22）：`VITE_ANNOTATOR=1` 才把 annotator.js 交给
 * `src/main.tsx` 动态加载；关闭时虚拟模块为空，产物里不含标注工具。
 */
export declare function annotatorBuildPlugin(): Plugin;
