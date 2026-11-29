import { describe, expect, test } from 'vitest';
import { projectCaptureProgress, type CaptureProgressView } from './captureProgressView';

/**
 * AC-48 / AC-49（2026-11-29 用户实机反馈，A=审核方写）
 *
 * 用户原话：「采集过程进度条乱跳，一下到 40% 一下子到 60%，下面的状态也一闪一闪的」
 *
 * 根因（已定位）：百分比按阶段查表（collecting 40 / stabilizing 60 / ready 70），
 * 采集状态轮询会回退，于是 60% → 40% 又跳回 60%；三项检查每次轮询重算，没有锁定。
 *
 * 期望行为：
 * - 百分比**只增不减**（同一会话内）
 * - 阶段**只前进不后退**（collect → save → import → sync）
 * - 三项检查一旦达成即锁定
 * - 只有 `restart: true`（重新开始采集）才允许重置
 *
 * 被测模块（由实现方按此签名实现）：`src/ui/profile/sections/captureProgressView.ts`
 */

const STAGE_ORDER = ['collect', 'save', 'import', 'sync'] as const;
type Stage = (typeof STAGE_ORDER)[number];

function init(): CaptureProgressView {
  return { stage: 'collect', pct: 0, checks: {} };
}

/** 模拟一次轮询输入（实现方据此从采集状态/流程状态投影出视图）。 */
function poll(partial: {
  stage?: Stage;
  targetPct?: number;
  checks?: Partial<CaptureProgressView['checks']>;
}): Parameters<typeof projectCaptureProgress>[1] {
  const checks = partial.checks ?? {};
  const base: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(checks)) base[key] = Boolean(value);
  return {
    stage: partial.stage,
    targetPct: partial.targetPct,
    checks: base,
  } as Parameters<typeof projectCaptureProgress>[1];
}

describe('AC-48 进度百分比只增不减、阶段只前进', () => {
  test('AC-48 阶段从 ready(70%) 回退到 collecting 时，界面不倒退', () => {
    let view = init();
    view = projectCaptureProgress(view, poll({ stage: 'collect', targetPct: 70 }));
    expect(view.pct).toBe(70);

    // 轮询回退（真实采集里会出现）：不许把 70% 打回 40%
    view = projectCaptureProgress(view, poll({ stage: 'collect', targetPct: 40 }));
    expect(view.pct).toBeGreaterThanOrEqual(70);

    // 阶段也不许倒退到 collect 之前
    expect(STAGE_ORDER.indexOf(view.stage)).toBeGreaterThanOrEqual(0);
  });

  test('AC-48 百分比单调不减：连续 6 次乱序输入', () => {
    let view = init();
    const sequence = [40, 60, 40, 70, 60, 82];
    let last = -1;
    for (const target of sequence) {
      view = projectCaptureProgress(view, poll({ targetPct: target }));
      expect(view.pct).toBeGreaterThanOrEqual(last);
      last = view.pct;
    }
    expect(view.pct).toBeGreaterThanOrEqual(80);
  });

  test('AC-48 阶段只前进：save → import → sync 之后不会退回 save', () => {
    let view = init();
    for (const stage of ['save', 'import', 'sync', 'save', 'import'] as Stage[]) {
      view = projectCaptureProgress(view, poll({ stage }));
    }
    expect(view.stage).toBe('sync');
  });
});

describe('AC-49 三项检查一旦达成即锁定（不闪）', () => {
  test('AC-49 已达成的检查不会因为下一次轮询缺失而变回未达成', () => {
    let view = init();
    view = projectCaptureProgress(view, poll({ checks: { role: true, bag: true, egg: false } }));
    expect(view.checks.role).toBe(true);
    expect(view.checks.bag).toBe(true);

    // 下一次轮询这三个检查都没给（真实轮询里解析结果可能暂时为空）
    view = projectCaptureProgress(view, poll({}));
    expect(view.checks.role).toBe(true);
    expect(view.checks.bag).toBe(true);
    expect(view.checks.egg).toBe(false);
  });

  test('AC-49 restart 才允许重置', () => {
    let view = init();
    view = projectCaptureProgress(view, poll({ targetPct: 70, checks: { role: true } }));
    expect(view.pct).toBeGreaterThanOrEqual(70);

    view = projectCaptureProgress(view, { stage: 'collect', targetPct: 0, checks: {}, restart: true });
    expect(view.pct).toBe(0);
    expect(view.checks.role).toBe(false);
  });
});
