import { useState } from 'react';
import { Download, LogOut, Moon, RotateCcw, Sun } from 'lucide-react';
import { CURRENCIES, type CurrencyCode, type PauseState } from '../../shared/types.ts';
import { exportTransactionsCSV } from '../utils/storage.ts';

interface SettingsViewProps {
  state: PauseState;
  theme: 'light' | 'dark';
  userEmail?: string | null;
  userName?: string | null;
  onChangeTheme: (theme: 'light' | 'dark') => void;
  onChangeCurrency: (currency: CurrencyCode) => void;
  onResetEmpty: () => void;
  onSignOut: () => void;
}

export function SettingsView({
  state,
  theme,
  userEmail,
  userName,
  onChangeTheme,
  onChangeCurrency,
  onResetEmpty,
  onSignOut,
}: SettingsViewProps) {
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  function handleExportCSV() {
    const csv = exportTransactionsCSV(state);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pause-transactions-${state.currency.toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink tracking-tight">Settings</h1>
        <p className="text-sm text-ink-secondary">
          Manage your private account, currency, exports, and data.
        </p>
      </div>

      {/* Account & Cloud Sync */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Account & privacy</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Your balance, transactions, goals, and subscriptions are synced privately to your Google account.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:bg-surface-muted text-sm font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
        {(userEmail || userName) && (
          <div className="pt-3 border-t border-line text-sm">
            <p className="font-medium text-ink">{userName || userEmail}</p>
            {userName && userEmail && <p className="text-xs text-ink-muted">{userEmail}</p>}
          </div>
        )}
      </section>

      {/* Appearance */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">Appearance</h2>
          <p className="text-xs text-ink-muted">Choose light or dark mode for PAUSE on this device.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
              theme === 'light'
                ? 'bg-emerald-brand text-white'
                : 'bg-canvas border border-line text-ink-secondary hover:text-ink'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
              theme === 'dark'
                ? 'bg-emerald-brand text-white'
                : 'bg-canvas border border-line text-ink-secondary hover:text-ink'
            }`}
          >
            <Moon className="w-4 h-4" />
            <span>Dark</span>
          </button>
        </div>
      </section>

      {/* Currency */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">Display currency</h2>
          <p className="text-xs text-ink-muted">Default is Mauritian Rupees (MUR / Rs).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {CURRENCIES.map((c) => {
            const active = state.currency === c.code;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => onChangeCurrency(c.code)}
                className={`min-h-[42px] px-4 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-brand text-white'
                    : 'bg-canvas border border-line text-ink-secondary hover:text-ink'
                }`}
              >
                {c.symbol} · {c.code}
              </button>
            );
          })}
        </div>
      </section>

      {/* Export & Clear data */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">Export transactions</h3>
            <p className="text-xs text-ink-muted">Download your transaction history as a CSV file.</p>
          </div>
          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:bg-surface-muted text-sm font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">Clear all data</h3>
            <p className="text-xs text-ink-muted">Reset your balance to zero and remove all entries from your account.</p>
          </div>
          {!confirmEmpty ? (
            <button
              type="button"
              onClick={() => setConfirmEmpty(true)}
              className="min-h-[42px] px-4 rounded-xl bg-crimson-soft text-crimson-text text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Clear data</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmEmpty(false)}
                className="min-h-[40px] px-3 rounded-lg bg-surface-muted text-xs font-medium text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetEmpty();
                  setConfirmEmpty(false);
                }}
                className="min-h-[40px] px-3 rounded-lg bg-crimson-brand text-white text-xs font-medium cursor-pointer"
              >
                Confirm clear
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
