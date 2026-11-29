import { beforeEach, describe, expect, test } from 'vitest';
import {
  DEFAULT_NEARBY_OVERLAY_PANELS,
  NEARBY_OVERLAY_PANELS_KEY,
  deriveManualNearbyOverlayPanels,
  isLastEnabledNearbyOverlayPanel,
  normalizeNearbyOverlayPanels,
  readNearbyOverlayPanels,
  readNearbyOverlayPanelsManual,
  resetNearbyOverlayPanelsForTest,
  setNearbyOverlayPanel,
  setNearbyOverlayPanels,
} from './overlayPanels';

beforeEach(() => {
  resetNearbyOverlayPanelsForTest();
  window.localStorage.clear();
});

describe('悬浮球展开内容配置', () => {
  test('没有设置时默认两个都开', () => {
    expect(readNearbyOverlayPanels()).toEqual(DEFAULT_NEARBY_OVERLAY_PANELS);
    expect(readNearbyOverlayPanels()).toEqual({ battle: true, nearby: true });
  });

  test('缺字段或非布尔值按开启处理（旧数据 / 旧壳兜底）', () => {
    expect(normalizeNearbyOverlayPanels({ nearby: false })).toEqual({ battle: true, nearby: false });
    expect(normalizeNearbyOverlayPanels({ battle: false })).toEqual({ battle: false, nearby: true });
    expect(normalizeNearbyOverlayPanels({ battle: 'nope', nearby: 0 })).toEqual({ battle: true, nearby: true });
    expect(normalizeNearbyOverlayPanels(null)).toEqual({ battle: true, nearby: true });
    expect(normalizeNearbyOverlayPanels('')).toEqual({ battle: true, nearby: true });
  });

  test('两项都关时回到默认，保证至少留一项', () => {
    expect(normalizeNearbyOverlayPanels({ battle: false, nearby: false })).toEqual({ battle: true, nearby: true });
  });

  test('修改后写本机记忆 roco.nearbyOverlayPanels，重启沿用', () => {
    setNearbyOverlayPanels({ battle: true, nearby: false });
    expect(JSON.parse(window.localStorage.getItem(NEARBY_OVERLAY_PANELS_KEY) ?? 'null')).toEqual({
      battle: true,
      nearby: false,
    });
    expect(readNearbyOverlayPanels()).toEqual({ battle: true, nearby: false });
  });

  test('可以只关一项；关最后一项不生效', () => {
    expect(setNearbyOverlayPanel('battle', false)).toEqual({ battle: false, nearby: true });
    expect(setNearbyOverlayPanel('nearby', false)).toEqual({ battle: false, nearby: true });
    expect(readNearbyOverlayPanels()).toEqual({ battle: false, nearby: true });

    setNearbyOverlayPanels({ battle: true, nearby: false });
    expect(setNearbyOverlayPanel('battle', false)).toEqual({ battle: true, nearby: false });
    expect(setNearbyOverlayPanel('nearby', true)).toEqual({ battle: true, nearby: true });
  });

  test('只剩一项时标记最后一个开关，供界面置灰', () => {
    const both = { battle: true, nearby: true };
    expect(isLastEnabledNearbyOverlayPanel(both, 'battle')).toBe(false);
    expect(isLastEnabledNearbyOverlayPanel(both, 'nearby')).toBe(false);

    const onlyBattle = { battle: true, nearby: false };
    expect(isLastEnabledNearbyOverlayPanel(onlyBattle, 'battle')).toBe(true);
    expect(isLastEnabledNearbyOverlayPanel(onlyBattle, 'nearby')).toBe(false);
  });
});

/**
 * 2026-11-29（AC-51）：面板改成跟随采集模式，所以还要能区分
 * 「用户手动设置过」和「从没设置过」（后者 `null`，由 overlayMode 跟随模式算）。
 */
describe('手动设置过的面板值（跟随采集模式的前提）', () => {
  test('从没设置过 → null（跟随采集模式）', () => {
    expect(readNearbyOverlayPanelsManual()).toBeNull();
    // 读旧接口仍然给默认双开，老调用方不受影响
    expect(readNearbyOverlayPanels()).toEqual(DEFAULT_NEARBY_OVERLAY_PANELS);
  });

  test('切换开关后变成手动值；显式双开也算手动设置', () => {
    setNearbyOverlayPanel('nearby', false);
    expect(readNearbyOverlayPanelsManual()).toEqual({ battle: true, nearby: false });

    setNearbyOverlayPanels({ battle: true, nearby: true });
    expect(readNearbyOverlayPanelsManual()).toEqual({ battle: true, nearby: true });
  });

  test('旧值 {battle:true,nearby:true} 视作未手动设置（老用户不会永远双开）', () => {
    expect(deriveManualNearbyOverlayPanels({ battle: true, nearby: true }, false)).toBeNull();
  });

  test('旧值只开一项 → 当作当年手动选过，保留用户选择', () => {
    expect(deriveManualNearbyOverlayPanels({ battle: false, nearby: true }, false))
      .toEqual({ battle: false, nearby: true });
    expect(deriveManualNearbyOverlayPanels({ battle: true, nearby: false }, false))
      .toEqual({ battle: true, nearby: false });
  });

  test('坏数据归一化后按默认双开处理 → 未手动设置', () => {
    expect(deriveManualNearbyOverlayPanels(normalizeNearbyOverlayPanels('nope'), false)).toBeNull();
  });

  test('测试重置后回到「未手动设置」', () => {
    setNearbyOverlayPanel('battle', false);
    expect(readNearbyOverlayPanelsManual()).not.toBeNull();
    resetNearbyOverlayPanelsForTest();
    expect(readNearbyOverlayPanelsManual()).toBeNull();
  });
});
