import { describe, expect, test } from 'vitest';
import { petAvatarUrl } from './petAvatar';

describe('petAvatarUrl', () => {
  test('按 gameId 拼官方 CDN 头像地址', () => {
    expect(petAvatarUrl(3001)).toBe(
      'https://game.gtimg.cn/images/rocom/rocodata/jingling/3001/icon.png',
    );
  });

  test('异色档取 icon_yise.png', () => {
    expect(petAvatarUrl(3001, 'shiny')).toBe(
      'https://game.gtimg.cn/images/rocom/rocodata/jingling/3001/icon_yise.png',
    );
  });

  test('加油海葵（3659）普通/异色地址均按形态 gameId 拼', () => {
    expect(petAvatarUrl(3659)).toBe(
      'https://game.gtimg.cn/images/rocom/rocodata/jingling/3659/icon.png',
    );
    expect(petAvatarUrl(3659, 'shiny')).toBe(
      'https://game.gtimg.cn/images/rocom/rocodata/jingling/3659/icon_yise.png',
    );
  });

  test('魔法书补录的新形态普通头像走 iconUrl 覆盖，异色仍回退官方 CDN', () => {
    expect(petAvatarUrl(3831)).toBe(
      'https://wegame.shallow.ink/api/v1/resources/wiki/assets/pets/3831/icon.png',
    );
    expect(petAvatarUrl(3831, 'shiny')).toBe(
      'https://game.gtimg.cn/images/rocom/rocodata/jingling/3831/icon_yise.png',
    );
  });

  test('非法或缺失的 gameId 返回 null', () => {
    expect(petAvatarUrl(undefined)).toBeNull();
    expect(petAvatarUrl(null)).toBeNull();
    expect(petAvatarUrl(0)).toBeNull();
    expect(petAvatarUrl(Number.NaN)).toBeNull();
  });
});
