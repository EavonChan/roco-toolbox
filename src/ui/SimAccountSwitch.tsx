import { useState } from 'react';

/**
 * 收集页右侧标题栏的「当前账号」切换（2026-12-06 用户口径）：
 * 仿真背包上方不再有自己的账号栏，账号统一在这里点开选择。
 *
 * 与 `AccountFilterBar` 的区别：这里**单选**——点哪个号就切到哪个号，
 * 不会把其余账号从全局筛选里排除掉。
 */
export function SimAccountSwitch({
  accounts,
  value,
  onChange,
}: {
  accounts: readonly string[];
  value: string;
  onChange: (account: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (accounts.length === 0) return null;

  return (
    <section className="relative min-w-0" data-testid="sim-account-switch">
      <button
        type="button"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`当前账号 ${value}`}
        title={`当前账号 ${value}`}
        data-testid="sim-account-switch-btn"
        className={`flex min-h-[30px] w-full min-w-0 items-center justify-center gap-0.5 rounded-lg border px-1 text-[10px] text-slate-700 shadow-sm hover:border-emerald-300 ${
          open ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-white'
        }`}
      >
        <span className="min-w-0 flex-1 truncate text-left leading-tight">{value}</span>
        <span aria-hidden className="shrink-0 text-[10px] text-slate-400">
          {open ? '⌃' : '⌄'}
        </span>
      </button>
      {open ? (
        <div
          className="sim-account-switch-options absolute top-full z-30 mt-1 w-52 max-w-[80vw] rounded-xl border border-slate-100 bg-slate-50/95 p-2 shadow-lg"
          role="listbox"
          aria-label="当前账号"
          data-testid="sim-account-switch-options"
        >
          <div className="flex flex-col gap-1">
            {accounts.map((account) => (
              <button
                key={account}
                type="button"
                role="option"
                aria-selected={account === value}
                onClick={() => {
                  onChange(account);
                  setOpen(false);
                }}
                className={`min-h-[32px] min-w-0 w-full truncate rounded-lg border px-2 text-left text-xs ${
                  account === value
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500'
                }`}
                data-testid={`sim-account-option-${account}`}
              >
                {account}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
