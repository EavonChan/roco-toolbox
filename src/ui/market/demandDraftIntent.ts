/**
 * 2026-12-23 M3：「发布想收」从缺口/配窝卡片跳到换蛋 · 计划收集，并打开带物种预填的
 * 现有需求编辑器。一次性消费；不写用户已有需求（保存动作仍走 EggMatchingHub 现有 publish）。
 */
export interface DemandDraftIntent {
  eggGameId?: number;
  natures?: readonly string[];
}

let pending: DemandDraftIntent | null = null;

export function setDemandDraftIntent(next: DemandDraftIntent): void {
  pending = next;
}

export function takeDemandDraftIntent(): DemandDraftIntent | null {
  const value = pending;
  pending = null;
  return value;
}
