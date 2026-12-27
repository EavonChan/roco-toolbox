/**
 * 不同账号在日历里用不同颜色：按快照里的账号顺序固定取色，账号再多也稳定。
 * 前两个色与 2026-12-26 确认的独立日历一致（哈基米橙、千度月紫）。
 */
const PALETTE = ['#d97a1f', '#7357d9', '#0f8f7a', '#c2417a', '#2f6fd0', '#8a6d1f', '#b5482f', '#4d7c0f'];

export function accountColor(name: string, accounts: readonly string[]): string {
  const index = accounts.indexOf(name);
  if (index >= 0) return PALETTE[index % PALETTE.length];
  // 没有账号列表（比如只渲染一条事件）时按名字做稳定哈希
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function tintOf(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#f1ece2';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const mix = (c: number) => Math.round(c * 0.14 + 255 * 0.86);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}
