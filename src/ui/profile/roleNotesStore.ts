import { createModuleStore } from '../createModuleStore';

/**
 * 角色备注名（2026-11-29 Phase 1.5，原型 `FORMS.roles` 的「备注 / 改备注」）。
 *
 * 本机快照里只有账号名与游戏 UID，没有「备注」这个字段；备注是给自己认人用的，
 * 所以只存本机 localStorage，按游戏 UID 记账，不写回快照、不上云。
 */
export const ROLE_NOTES_KEY = 'roco.roleNotes';

export type RoleNotes = Record<string, string>;

function normalize(raw: unknown): RoleNotes {
  if (!raw || typeof raw !== 'object') return {};
  const out: RoleNotes = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string' && value.trim()) out[key] = value.trim().slice(0, 20);
  }
  return out;
}

const store = createModuleStore<RoleNotes>({}, {
  persistKey: ROLE_NOTES_KEY,
  migrate: (loaded) => normalize(loaded),
});

export function readRoleNotes(): RoleNotes {
  return store.get();
}

export function useRoleNotes(): RoleNotes {
  return store.use();
}

export function roleNoteOf(notes: RoleNotes, gameId: number | string): string {
  return notes[String(gameId)] ?? '';
}

export function setRoleNote(gameId: number | string, note: string): void {
  const key = String(gameId);
  const next = { ...store.get() };
  const value = note.trim().slice(0, 20);
  if (value) next[key] = value;
  else delete next[key];
  store.set(next);
}

/** 测试用：清空备注。 */
export function resetRoleNotesForTest(): void {
  store.set({});
}
