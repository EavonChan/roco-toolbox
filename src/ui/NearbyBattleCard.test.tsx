import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import type { SeasonEncounter } from '../collector/captureProgress';
import { getBattleTarget, resetBattleTargetForTest } from '../collector/battleTargetStore';
import { NearbyBattleCard } from './NearbyBattleCard';

const encounter: SeasonEncounter = {
  guardName: '龙棋士', rewardPetId: 3011, rewardName: '恶魔狼',
  level: 41, natureId: 4, natureConfirmed: true, nature: '勇敢',
  gender: '公', height: 180, weight: 82000, heightPct: 45, weightPct: 30, voiceDb: 14,
};

const openEditor = () => fireEvent.click(screen.getByTestId('battle-target-toggle'));

beforeEach(() => {
  window.localStorage.clear();
  resetBattleTargetForTest();
});

describe('战斗采集模块卡（NearbyBattleCard）', () => {
  test('没有奇遇战时收成极简一行状态条，目标设置默认折叠，点开后再编辑', () => {
    render(<NearbyBattleCard encounter={null} />);
    const card = screen.getByTestId('nearby-battle-card');
    expect(card.getAttribute('data-has-encounter')).toBe('false');
    expect(screen.getByTestId('battle-encounter-idle').textContent).toContain('战斗 · 赛季奇遇');
    expect(screen.getByTestId('battle-encounter-idle').textContent).toContain('等待奇遇战');
    expect(screen.queryByTestId('battle-encounter-detail')).toBeNull();
    expect(screen.queryByTestId('battle-target-editor')).toBeNull();

    openEditor();
    expect(screen.getByTestId('battle-target-editor')).toBeTruthy();
  });

  test('有奇遇战时双行聚焦：第一行精灵名/性别/等级，第二行性格与高/重%/声音', () => {
    render(<NearbyBattleCard encounter={encounter} />);
    const identity = screen.getByTestId('battle-encounter-identity');
    expect(identity.textContent).toContain('恶魔狼');
    expect(identity.textContent).toContain('公');
    expect(identity.textContent).toContain('Lv41');
    expect(identity.textContent).toContain('守卫 龙棋士');

    const highlights = screen.getByTestId('battle-encounter-highlights');
    expect(highlights.textContent).toContain('勇敢');
    expect(highlights.textContent).toContain('高45%');
    expect(highlights.textContent).toContain('重30%');
    expect(highlights.textContent).toContain('+14dB');

    const detail = screen.getByTestId('battle-encounter-detail');
    expect(detail.textContent).toContain('身高 1.80m');
    expect(detail.textContent).toContain('体重 82.00kg');
  });

  test('兼容 encounter.kinds 与高分贝声音：第二行亮出炫彩/异色/污染/体型/声音徽章', () => {
    const rareEncounter = {
      ...encounter,
      voiceDb: 100,
      kinds: ['shiny', 'pollution', 'big'],
    } as SeasonEncounter & { kinds: string[] };
    render(<NearbyBattleCard encounter={rareEncounter} />);

    expect(screen.getByTestId('battle-encounter-badge-shiny').textContent).toBe('异色');
    expect(screen.getByTestId('battle-encounter-badge-pollution').textContent).toBe('污染');
    expect(screen.getByTestId('battle-encounter-badge-big').textContent).toBe('大块头');
    expect(screen.getByTestId('battle-encounter-badge-high').textContent).toBe('婉转声');
  });

  test('还没拿到真实 petId 时不猜精灵名，显示守卫名', () => {
    render(<NearbyBattleCard encounter={{ ...encounter, rewardPetId: null, rewardName: '' }} />);
    const identity = screen.getByTestId('battle-encounter-identity');
    expect(identity.textContent).toContain('龙棋士');
    expect(identity.textContent).toContain('捕获后确认精灵');
  });

  test('没设目标时，有奇遇也不给命中/未命中标签', () => {
    render(<NearbyBattleCard encounter={encounter} />);
    expect(screen.queryByTestId('battle-target-hit')).toBeNull();
    expect(screen.queryByTestId('battle-target-miss')).toBeNull();
  });

  test('设了目标未命中显示「未命中」，命中显示「命中目标」', () => {
    render(<NearbyBattleCard encounter={encounter} />);
    openEditor();
    // 在卡上选一个不匹配的性格 → 未命中
    fireEvent.click(screen.getByTestId('battle-target-nature'));
    fireEvent.click(screen.getByTestId('battle-target-nature-胆小'));
    expect(screen.getByTestId('battle-target-miss')).toBeTruthy();

    // 换成守卫真实性格 → 命中
    fireEvent.click(screen.getByTestId('battle-target-nature'));
    fireEvent.click(screen.getByTestId('battle-target-nature-勇敢'));
    expect(screen.getByTestId('battle-target-hit')).toBeTruthy();
  });

  test('在卡上选目标会写入 store：性格（多选）+ 声音（多选）+ 匹配方式', () => {
    render(<NearbyBattleCard encounter={encounter} />);
    openEditor();
    fireEvent.click(screen.getByTestId('battle-target-nature'));
    fireEvent.click(screen.getByTestId('battle-target-nature-勇敢'));
    fireEvent.click(screen.getByTestId('battle-target-nature-胆小'));
    fireEvent.click(screen.getByTestId('battle-target-voice'));
    fireEvent.click(screen.getByTestId('battle-target-voice-婉转声'));
    fireEvent.click(screen.getByRole('button', { name: '全部满足' }));

    expect(getBattleTarget().natures).toEqual(['勇敢', '胆小']);
    expect(getBattleTarget().voices).toEqual(['婉转声']);
    expect(getBattleTarget().mode).toBe('all');
  });

  test('声音目标有婉转声 / 粗嗓门与 ±100 四档，选 +100 后按 100dB 判定', () => {
    render(<NearbyBattleCard encounter={{ ...encounter, voiceDb: 96 }} />);
    openEditor();
    fireEvent.click(screen.getByTestId('battle-target-voice'));
    fireEvent.click(screen.getByTestId('battle-target-voice-+100'));
    expect(getBattleTarget().voices).toEqual(['+100']);
    // 96dB 达到「婉转声」牌但没到 100dB 档 → 不命中
    expect(screen.getByTestId('battle-target-miss')).toBeTruthy();
  });

  test('声音多选：勾 ±100 两档，命中其中一档即算命中', () => {
    render(<NearbyBattleCard encounter={{ ...encounter, voiceDb: -100 }} />);
    openEditor();
    fireEvent.click(screen.getByTestId('battle-target-voice'));
    fireEvent.click(screen.getByTestId('battle-target-voice-+100'));
    fireEvent.click(screen.getByTestId('battle-target-voice--100'));
    expect(getBattleTarget().voices).toEqual(['+100', '-100']);
    expect(screen.getByTestId('battle-target-hit')).toBeTruthy();
  });

  test('切换匹配方式改变命中判定（any 命中其一 / all 全都满足才算）', () => {
    render(<NearbyBattleCard encounter={encounter} />);
    openEditor();
    fireEvent.click(screen.getByTestId('battle-target-nature'));
    fireEvent.click(screen.getByTestId('battle-target-nature-勇敢'));
    fireEvent.click(screen.getByTestId('battle-target-voice'));
    fireEvent.click(screen.getByTestId('battle-target-voice-婉转声'));
    expect(screen.getByTestId('battle-target-hit')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '全部满足' }));
    expect(screen.getByTestId('battle-target-miss')).toBeTruthy();
  });
});
