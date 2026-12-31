import { formatBlessingBonuses } from '../../domain/blessing';
import { petAvatarUrl } from '../../domain/petAvatar';
import { posterDateLabel, posterTotals, type PosterAccountGroup, type PosterPet } from './poster';

/**
 * 把「可赐福精灵」画成一张 PNG（2026-12-31）。
 *
 * - 逻辑宽度 750，按 2 倍像素渲染（实际输出 1500 宽），手机长按/点开都清晰；
 * - 头像走官方 CDN（带 Access-Control-Allow-Origin: *，先 crossOrigin=anonymous 加载，失败退回首字占位）；
 * - 排版：1. 账号（UID）→ 异色精灵组 → 原色精灵组 → 下一条精灵；一个账号展示完再切下一个账号。
 */

const WIDTH = 750;
const SCALE = 2;
const PAD = 36;
const CARD_H = 104;
const CARD_GAP = 12;
const AVATAR = 56;
const GROUP_HEADER_H = 62;
const SECTION_HEADER_H = 44;
const GROUP_GAP = 26;

const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Hiragino Sans GB", system-ui, sans-serif';

const COLOR = {
  bg: '#f4f0e6',
  card: '#ffffff',
  cardLine: '#e6dece',
  ink: '#1f2430',
  soft: '#465063',
  muted: '#8b93a1',
  line: '#ddd4c2',
  shiny: '#cf4f34',
  shinySoft: '#fbe9e3',
  normal: '#2f7a63',
  normalSoft: '#e5f2ec',
};

const font = (weight: number, size: number): string => `${weight} ${size}px ${FONT}`;

interface PosterLayout {
  height: number;
  groups: Array<{
    group: PosterAccountGroup;
    y: number;
    sections: Array<{
      kind: 'shiny' | 'normal';
      y: number;
      rows: Array<{ pet: PosterPet; y: number }>;
    }>;
  }>;
}

export function layoutPoster(groups: readonly PosterAccountGroup[]): PosterLayout {
  const out: PosterLayout = { height: 0, groups: [] };
  let y = 44 + 46 + 12 + 28 + 30 + 24; // 顶部标题 + 副标题 + 说明 + 分隔线
  groups.forEach((group) => {
    const block: PosterLayout['groups'][number] = { group, y, sections: [] };
    y += GROUP_HEADER_H;
    for (const kind of ['shiny', 'normal'] as const) {
      const pets = kind === 'shiny' ? group.shiny : group.normal;
      if (pets.length === 0) continue;
      const section = { kind, y, rows: [] as Array<{ pet: PosterPet; y: number }> };
      y += SECTION_HEADER_H;
      pets.forEach((pet, index) => {
        section.rows.push({ pet, y });
        y += CARD_H + (index < pets.length - 1 ? CARD_GAP : 0);
      });
      block.sections.push(section);
      y += 10;
    }
    out.groups.push(block);
    y += GROUP_GAP;
  });
  out.height = y + 54;
  return out;
}

const loadImage = (url: string | null): Promise<HTMLImageElement | null> => {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 6000);
    img.onload = () => {
      clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    img.src = url;
  });
};

const roundRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const drawPill = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  centerY: number,
  bg: string,
  color: string,
  textFont: string,
  padX: number,
  height: number,
): number => {
  ctx.font = textFont;
  const width = ctx.measureText(text).width + padX * 2;
  roundRect(ctx, x, centerY - height / 2, width, height, height / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, centerY + 0.5);
  return width;
};

/** 画一行精灵卡：头像 + 精灵名 + 异色/原色 + 性格 + 特长 + 三维 */
const drawPetCard = (
  ctx: CanvasRenderingContext2D,
  pet: PosterPet,
  y: number,
  avatar: HTMLImageElement | null,
) => {
  const cardX = PAD;
  const cardW = WIDTH - PAD * 2;
  roundRect(ctx, cardX, y, cardW, CARD_H, 18);
  ctx.fillStyle = COLOR.card;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = COLOR.cardLine;
  ctx.stroke();

  // 头像圆底
  const radius = AVATAR / 2;
  const cx = cardX + 16 + radius;
  const cy = y + CARD_H / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = pet.isShiny ? COLOR.shinySoft : COLOR.normalSoft;
  ctx.fill();

  if (avatar) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(avatar, cx - radius, cy - radius, AVATAR, AVATAR);
    ctx.restore();
  } else {
    ctx.fillStyle = pet.isShiny ? COLOR.shiny : COLOR.normal;
    ctx.font = font(800, 24);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((pet.name || '?').slice(0, 1), cx, cy + 1);
  }

  const textX = cardX + 16 + AVATAR + 16;
  const line1 = y + 27;
  const line2 = y + 56;
  const line3 = y + 83;

  // 第一行：名字 + 异色/原色
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = font(800, 24);
  ctx.fillStyle = COLOR.ink;
  ctx.fillText(pet.name, textX, line1);
  const nameWidth = ctx.measureText(pet.name).width;
  const badgeX = textX + nameWidth + 10;
  if (pet.isShiny) {
    drawPill(ctx, '异色', badgeX, line1, COLOR.shinySoft, COLOR.shiny, font(700, 13), 8, 24);
  } else {
    drawPill(ctx, '原色', badgeX, line1, COLOR.normalSoft, COLOR.normal, font(700, 13), 8, 24);
  }

  // 第二行：性格 + 三维
  let cursor = textX;
  ctx.font = font(500, 17);
  ctx.fillStyle = COLOR.muted;
  ctx.fillText('性格：', cursor, line2);
  cursor += ctx.measureText('性格：').width;
  ctx.font = font(700, 19);
  ctx.fillStyle = COLOR.ink;
  ctx.fillText(pet.nature || '—', cursor, line2);
  cursor += ctx.measureText(pet.nature || '—').width + 22;

  ctx.font = font(500, 16.5);
  ctx.fillStyle = COLOR.muted;
  ctx.fillText('三维：', cursor, line2);
  cursor += ctx.measureText('三维：').width;
  ctx.fillStyle = COLOR.soft;
  ctx.fillText(formatBlessingBonuses([...pet.bonuses]), cursor, line2);

  // 第三行：特长
  ctx.font = font(500, 17);
  ctx.fillStyle = COLOR.muted;
  ctx.fillText('特长：', textX, line3);
  const specLabelWidth = ctx.measureText('特长：').width;
  ctx.font = font(700, 19);
  ctx.fillStyle = COLOR.ink;
  ctx.fillText(pet.speciality || '无', textX + specLabelWidth, line3);
};

export interface PosterRenderOptions {
  date?: Date;
}

export async function renderBlessingPosterPng(
  groups: readonly PosterAccountGroup[],
  options: PosterRenderOptions = {},
): Promise<string> {
  const date = options.date ?? new Date();
  const layout = layoutPoster(groups);
  const totals = posterTotals(groups);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * SCALE;
  canvas.height = Math.round(layout.height * SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前环境不支持画布导出');
  ctx.scale(SCALE, SCALE);

  // 背景
  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, WIDTH, layout.height);

  // 顶部：标题 / 汇总 / 说明
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOR.ink;
  ctx.font = font(800, 44);
  ctx.fillText('可赐福精灵清单', PAD, 44 + 22);

  ctx.font = font(600, 20);
  ctx.fillStyle = COLOR.soft;
  ctx.fillText(
    `共 ${totals.total} 只 · 异色 ${totals.shiny} 只 · 原色 ${totals.normal} 只 · ${groups.length} 个账号 · ${posterDateLabel(date)}`,
    PAD,
    44 + 46 + 12 + 12,
  );

  ctx.font = font(500, 16);
  ctx.fillStyle = COLOR.muted;
  ctx.fillText(
    '异色精灵可赐福异色蛋（3 个祝福项坠） · 原色精灵可赐福普通蛋（1 个祝福项坠）',
    PAD,
    44 + 46 + 12 + 28 + 18,
  );

  ctx.strokeStyle = COLOR.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, 44 + 46 + 12 + 28 + 34);
  ctx.lineTo(WIDTH - PAD, 44 + 46 + 12 + 28 + 34);
  ctx.stroke();

  // 预加载头像（同 URL 只加载一次；失败返回 null 用首字占位）
  const avatarUrls = new Map<string, string | null>();
  for (const block of layout.groups) {
    for (const section of block.sections) {
      for (const row of section.rows) {
        avatarUrls.set(row.pet.name + ':' + row.pet.speciesId + ':' + (row.pet.isShiny ? 's' : 'n'), petAvatarUrl(row.pet.speciesId, row.pet.isShiny ? 'shiny' : 'normal'));
      }
    }
  }
  const loaded = new Map<string, HTMLImageElement | null>();
  await Promise.all([...avatarUrls.entries()].map(async ([key, url]) => {
    loaded.set(key, await loadImage(url));
  }));

  // 账号分组
  for (const block of layout.groups) {
    const { group, y } = block;
    // 序号 + 账号名 + UID
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = COLOR.ink;
    ctx.font = font(800, 30);
    ctx.fillText(`${group.seq}.`, PAD, y + 28);
    let x = PAD + ctx.measureText(`${group.seq}.`).width + 6;
    ctx.font = font(800, 30);
    ctx.fillText(group.account, x, y + 28);
    x += ctx.measureText(group.account).width + 12;
    if (group.uid) {
      drawPill(ctx, `UID ${group.uid}`, x, y + 28, '#e9e1d0', COLOR.soft, font(700, 15), 10, 26);
    }
    ctx.textAlign = 'right';
    ctx.font = font(700, 19);
    ctx.fillStyle = COLOR.soft;
    ctx.fillText(`共 ${group.total} 只`, WIDTH - PAD, y + 28);
    ctx.textAlign = 'left';

    for (const section of block.sections) {
      const isShiny = section.kind === 'shiny';
      const pets = isShiny ? group.shiny : group.normal;
      const color = isShiny ? COLOR.shiny : COLOR.normal;
      // 小圆点 + 组标题 + 只数
      ctx.beginPath();
      ctx.arc(PAD + 6, section.y + 14, 6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.font = font(800, 21);
      ctx.fillStyle = color;
      ctx.fillText(isShiny ? '异色精灵' : '原色精灵', PAD + 20, section.y + 15);
      const titleWidth = ctx.measureText(isShiny ? '异色精灵' : '原色精灵').width;
      ctx.font = font(600, 17);
      ctx.fillStyle = COLOR.muted;
      ctx.fillText(`· ${pets.length} 只`, PAD + 20 + titleWidth + 8, section.y + 15);

      ctx.textAlign = 'right';
      ctx.font = font(500, 15);
      ctx.fillStyle = COLOR.muted;
      ctx.fillText(
        isShiny ? '可赐福异色蛋 · 3 个祝福项坠' : '可赐福普通蛋 · 1 个祝福项坠',
        WIDTH - PAD,
        section.y + 15,
      );
      ctx.textAlign = 'left';

      for (const row of section.rows) {
        const avatar = loaded.get(row.pet.name + ':' + row.pet.speciesId + ':' + (row.pet.isShiny ? 's' : 'n')) ?? null;
        drawPetCard(ctx, row.pet, row.y, avatar);
      }
    }
  }

  // 底部
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(500, 15);
  ctx.fillStyle = COLOR.muted;
  ctx.fillText(`小布助手 · 精灵赐福 · 生成于 ${posterDateLabel(date)}`, WIDTH / 2, layout.height - 30);

  return canvas.toDataURL('image/png');
}
