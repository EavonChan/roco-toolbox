import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  MATERIAL_SCOPE,
  MATERIAL_SCOPE_KEY,
  applyMaterial,
  applyMaterialScope,
  getMaterialScope,
  materialScopeLabel,
  readMaterialScope,
  setMaterialScope,
  subscribeMaterial,
  subscribeMaterialScope,
  toggleMaterialScope,
} from './themeStore';

/** 内容层（卡片/列表/说明）不参与毛玻璃与液态玻璃；弹窗自带背景虚化，不列入范围也不写 data-mat-off。 */
const CONTENT_OFF = ['pet', 'egg', 'hero', 'nest', 'row', 'profile', 'settings', 'about'];

function offAttr(): string[] {
  return (document.documentElement.getAttribute('data-mat-off') ?? '').split(/\s+/).filter(Boolean);
}

describe('材质应用范围 store（2026-12-22）', () => {
  beforeEach(() => {
    window.localStorage.removeItem(MATERIAL_SCOPE_KEY);
    window.localStorage.removeItem('roco.material');
    document.documentElement.removeAttribute('data-mat-off');
    applyMaterialScope(readMaterialScope());
    applyMaterial('glass');
  });

  test('18 类清单与原型一致，顺序与中文名稳定；弹窗不在清单里', () => {
    expect(MATERIAL_SCOPE.map((item) => item.id)).toEqual([
      'pet', 'egg', 'hero', 'nest', 'row', 'profile', 'settings', 'about', 'appbar', 'tabbar',
      'seg', 'search', 'select', 'input', 'btn', 'fab', 'float', 'tag',
    ]);
    expect(MATERIAL_SCOPE.map((item) => item.name)).toEqual([
      '精灵卡片', '蛋卡片', '配窝主卡', '配窝卡', '列表行', '资料卡', '设置列表', '说明卡', '顶部栏', '底部导航',
      '分段控件', '搜索框', '下拉框', '输入框', '按钮', '悬浮按钮', '浮窗', '标签徽章',
    ]);
    expect(MATERIAL_SCOPE.some((item) => item.id === ('modal' as never))).toBe(false);
  });

  test('默认：液态玻璃与毛玻璃只应用外壳与控件 10 类，内容层写进 data-mat-off；弹窗不进 data-mat-off', () => {
    const scope = getMaterialScope();
    expect(scope.pet).toBe(false);
    for (const item of MATERIAL_SCOPE.filter((entry) => entry.id !== 'pet')) {
      expect(scope[item.id], item.id).toBe(true);
    }
    expect(offAttr()).toEqual(CONTENT_OFF);
    expect(offAttr()).not.toContain('modal');
    expect(materialScopeLabel()).toBe('10 / 10 类已应用');
    expect(materialScopeLabel(getMaterialScope(), 'blur')).toBe('10 / 10 类已应用');
    expect(materialScopeLabel(getMaterialScope(), 'none')).toBe('17 / 18 类已应用');
  });

  test('持久化 JSON：读回布尔值，未知字段忽略，缺失/非布尔字段回默认', () => {
    window.localStorage.setItem(
      MATERIAL_SCOPE_KEY,
      JSON.stringify({ pet: true, egg: false, btn: 'no', unknown: false, extra: 1 }),
    );
    const scope = readMaterialScope();
    expect(scope.pet).toBe(true);
    expect(scope.egg).toBe(false);
    expect(scope.btn).toBe(true);
    expect(scope.input).toBe(true);
    expect('unknown' in scope).toBe(false);
    expect('extra' in scope).toBe(false);
  });

  test('损坏的 JSON / 非对象 / 存储异常都回默认范围，不抛错', () => {
    for (const broken of ['{bad', 'null', '[]', '"pet"', '123']) {
      window.localStorage.setItem(MATERIAL_SCOPE_KEY, broken);
      expect(readMaterialScope()).toEqual(getMaterialScopeDefault());
    }
    const spy = vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(readMaterialScope()).toEqual(getMaterialScopeDefault());
    } finally {
      spy.mockRestore();
    }
  });

  test('applyMaterialScope 写空格分隔的 data-mat-off 并通知两个订阅入口；切到毛玻璃仍排除内容层，「无」全部应用才移除属性', () => {
    const listener = vi.fn();
    const scopeListener = vi.fn();
    const offA = subscribeMaterial(listener);
    const offB = subscribeMaterialScope(scopeListener);
    applyMaterialScope({ ...getMaterialScope(), egg: false, btn: false });
    expect(offAttr()).toEqual(expect.arrayContaining([...CONTENT_OFF, 'btn']));
    expect(offAttr()).toHaveLength(CONTENT_OFF.length + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(scopeListener).toHaveBeenCalledTimes(1);

    const allOn = Object.fromEntries(MATERIAL_SCOPE.map((item) => [item.id, true]));
    applyMaterialScope(allOn);
    // 内容层始终不参与；弹窗不写进 data-mat-off（有自己的虚化开关：只跟材质「无」）
    expect(offAttr()).toEqual(CONTENT_OFF);
    expect(offAttr()).not.toContain('modal');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(scopeListener).toHaveBeenCalledTimes(2);

    applyMaterial('blur');
    expect(offAttr()).toEqual(CONTENT_OFF);
    expect(materialScopeLabel(getMaterialScope(), 'blur')).toBe('10 / 10 类已应用');
    applyMaterial('none');
    expect(document.documentElement.hasAttribute('data-mat-off')).toBe(false);
    expect(materialScopeLabel(getMaterialScope(), 'none')).toBe('18 / 18 类已应用');
    offA();
    offB();
  });

  test('toggleMaterialScope / setMaterialScope 持久化并即时写属性；setMaterial 不改范围', () => {
    const next = toggleMaterialScope('pet');
    expect(next.pet).toBe(true);
    expect(offAttr()).toEqual(CONTENT_OFF);
    expect(offAttr()).not.toContain('modal');
    expect(JSON.parse(window.localStorage.getItem(MATERIAL_SCOPE_KEY) ?? '{}').pet).toBe(true);
    expect(materialScopeLabel(next)).toBe('10 / 10 类已应用');

    setMaterialScope({ btn: false, input: false });
    expect(getMaterialScope().btn).toBe(false);
    expect(getMaterialScope().input).toBe(false);
    expect(offAttr()).toEqual(expect.arrayContaining(['btn', 'input']));

    applyMaterial('blur');
    expect(document.documentElement.getAttribute('data-material')).toBe('blur');
    expect(offAttr()).toEqual(expect.arrayContaining([...CONTENT_OFF, 'btn', 'input']));
    expect(offAttr()).not.toContain('modal');
    expect(getMaterialScope().pet).toBe(true);

    toggleMaterialScope('tag');
    expect(offAttr()).toEqual(expect.arrayContaining([...CONTENT_OFF, 'btn', 'input', 'tag']));
  });

  test('存储写失败时本次切换仍生效', () => {
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      expect(toggleMaterialScope('tag').tag).toBe(false);
      expect(offAttr()).toContain('tag');
    } finally {
      spy.mockRestore();
    }
  });
});

function getMaterialScopeDefault() {
  return Object.fromEntries(MATERIAL_SCOPE.map((item) => [item.id, item.id !== 'pet']));
}
