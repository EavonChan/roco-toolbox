#!/usr/bin/env node
/**
 * 清单新鲜度检查（2026-12-08，S12）。
 *
 * 背景：脚本里的硬编码清单（受管目录、禁区、必需字符串、正式地址…）会随模块增加而过期，
 * 但以前没有「什么时候核对过」的痕迹。这里统一做两件事：
 *   1. `checkedAt` 距今超过 120 天 → 打 WARN（不阻断）；
 *   2. 清单里的路径不存在 → 打 WARN；`--strict` 时由调用方 exit 1。
 *
 * 维护口径见 `docs/流程/闸门检查.md`「清单维护」。
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** 超过这么多天没核对就告警。 */
export const MAX_AGE_DAYS = 120;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 距 checkedAt 的天数；日期非法返回 Infinity（按过期处理）。 */
export function ageInDays(checkedAt, now = new Date()) {
  const then = new Date(`${checkedAt}T00:00:00`);
  if (Number.isNaN(then.getTime())) return Number.POSITIVE_INFINITY;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((startOfToday.getTime() - then.getTime()) / DAY_MS);
}

/**
 * 检查单个清单。
 * @param {{name: string, checkedAt: string, items: Array<string|{path?: string, text?: string}>}} list
 * @param {{now?: Date, root?: string, exists?: (p: string) => boolean}} [options]
 * @returns {{name: string, days: number, warnings: string[], missing: string[]}}
 */
export function checkChecklist(list, options = {}) {
  const { now = new Date(), root = process.cwd(), exists = existsSync } = options;
  const warnings = [];
  const missing = [];
  const days = ageInDays(list.checkedAt, now);

  if (!Number.isFinite(days)) {
    warnings.push(`WARN 清单核对日期无效：${list.name}（见 docs/流程/闸门检查.md）`);
  } else if (days > MAX_AGE_DAYS) {
    warnings.push(`WARN 清单已 ${days} 天未核对：${list.name}（见 docs/流程/闸门检查.md）`);
  }

  for (const item of list.items ?? []) {
    const path = typeof item === "string" ? item : item?.path;
    if (!path || /^https?:\/\//i.test(path)) continue; // URL / 纯文本不查文件
    if (!exists(resolve(root, path))) {
      missing.push(path);
      warnings.push(`WARN 清单过期：${path} 不存在`);
    }
  }

  return { name: list.name, days, warnings, missing };
}

/**
 * 检查一组清单并打印告警。
 * @param {Array<Parameters<typeof checkChecklist>[0]>} lists
 * @param {{strict?: boolean, now?: Date, root?: string, exists?: (p: string) => boolean}} [options]
 */
export function reportChecklists(lists, options = {}) {
  const results = lists.map((list) => checkChecklist(list, options));
  const warnings = results.flatMap((result) => result.warnings);
  const missing = results.flatMap((result) => result.missing);
  for (const warning of warnings) console.warn(warning);
  return { results, warnings, missing, shouldExit: Boolean(options.strict && missing.length > 0) };
}
