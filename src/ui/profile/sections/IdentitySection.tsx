import { useState } from 'react';
import { AccountPanel } from '../../AccountPanel';
import { ImportOutcomeNotice } from '../../ImportOutcomeNotice';
import { ProfileHeader } from '../../ProfileHeader';
import type { SectionProps } from '../types';

/**
 * 身份区块（2026-11-29 我的页 Phase 1.5，按原型 v2 修订版重做）。
 *
 * 身份卡只负责展示（账号名 / 角色 chips / 四个动作）；点动作在卡下就地展开，
 * 不跳页（原型 `identity-card` + `account-form-card` 的 expand）：
 * - 未登录 → 注册 / 登录：展开现有账号表单（AccountPanel 无壳形态）；
 * - 已登录 → 同步 / 切换账号：展开现有同步面板 / 身份面板；
 * - 角色超过 2 个 → 「+N 账号 ▾」展开完整角色列表（昵称 + UID）。
 */
type IdentityAction = 'register' | 'login' | 'sync' | 'switch' | 'roles' | null;

const EXPAND_CARD = 'mt-2.5 rounded-card border border-line bg-surface p-s3 shadow-card';

function RoleList({ ctx }: SectionProps) {
  return (
    <div data-testid="profile-role-list-card" className={EXPAND_CARD}>
      <h3 className="text-body font-semibold text-ink-strong">
        我的角色（{ctx.snapshots.length}）
      </h3>
      <ul className="mt-s2 divide-y divide-line">
        {ctx.snapshots.map((role) => (
          <li
            key={`${role.gameId}-${role.accountName}`}
            className="flex min-h-10 items-center gap-s2"
          >
            <span className="min-w-0 flex-1 truncate text-body text-ink">{role.accountName}</span>
            <span className="shrink-0 text-meta text-ink-muted">UID {role.gameId}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function IdentitySection({ ctx }: SectionProps) {
  const [action, setAction] = useState<IdentityAction>(null);
  const toggle = (next: Exclude<IdentityAction, null>) =>
    setAction((current) => (current === next ? null : next));

  const accountPanel = (
    <div data-testid="profile-account-form-card" className={EXPAND_CARD}>
      {action === 'sync' ? (
        <AccountPanel
          section="sync"
          bare
          autoConflict={ctx.autoConflict}
          onAutoConflictHandled={ctx.onAutoConflictHandled}
        />
      ) : (
        <AccountPanel
          // 点的是哪一颗就从哪一档起：换 key 让表单按新档重挂
          key={action ?? 'register'}
          section="identity"
          bare
          initialMode={action === 'login' ? 'login' : 'register'}
          autoConflict={ctx.autoConflict}
          onAutoConflictHandled={ctx.onAutoConflictHandled}
        />
      )}
    </div>
  );

  return (
    <div data-section="identity">
      <ProfileHeader
        snapshots={ctx.snapshots}
        accountId={ctx.accountId}
        accountName={ctx.accountName}
        avatar={ctx.avatar}
        onAvatarClick={ctx.onOpenAvatar}
        onGoIdentity={ctx.onGoIdentity}
        onRegister={() => toggle('register')}
        onLogin={() => toggle('login')}
        onSync={() => toggle('sync')}
        onSwitchAccount={() => toggle('switch')}
        onOpenRoles={() => toggle('roles')}
        activeAction={action}
        notice={
          // 原型 identity-notice：导入结果在身份卡内部收成一行细提示（2026-11-29 Phase 1.5）
          <ImportOutcomeNotice
            onOpenGroups={ctx.onOpenGroups}
            onOpenSync={() => toggle('sync')}
          />
        }
      />

      {action === 'sync' || action === 'register' || action === 'login' || action === 'switch'
        ? accountPanel
        : null}
      {action === 'roles' ? <RoleList ctx={ctx} /> : null}

      {ctx.avatarNotice ? (
        <p
          role="status"
          data-testid="profile-avatar-notice"
          className={`mt-s1 text-caption ${
            ctx.avatarNotice.tone === 'error' ? 'text-danger' : 'text-ink-muted'
          }`}
        >
          {ctx.avatarNotice.text}
        </p>
      ) : null}
    </div>
  );
}
