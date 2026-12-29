import { useState } from 'react';
import {
  Download,
  Globe,
  Layers,
  LogOut,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import { APP_LANGUAGES, type AppLanguageCode } from '../../shared/languages.ts';
import { getUiCopy } from '../../shared/i18n.ts';
import { CURRENCIES, type CurrencyCode, type FinancialSnapshotPayload, type PauseState } from '../../shared/types.ts';
import { sanitizeModelLabel, type ServerHealth } from '../utils/api.ts';
import { exportTransactionsCSV } from '../utils/storage.ts';
import { LegalSection } from './LegalSection.tsx';
import { SarvamStackModal } from './SarvamStackModal.tsx';
import { WeeklySavingsAgentCard } from './WeeklySavingsAgentCard.tsx';

interface SettingsViewProps {
  state: PauseState;
  theme: 'light' | 'dark';
  language: AppLanguageCode;
  demoMode: boolean;
  health: ServerHealth | null;
  userEmail?: string | null;
  userName?: string | null;
  onChangeTheme: (theme: 'light' | 'dark') => void;
  onChangeCurrency: (currency: CurrencyCode) => void;
  onChangeLanguage: (language: AppLanguageCode) => void;
  onChangeDemoMode: (enabled: boolean) => void;
  onResetEmpty: () => void;
  onSignOut: () => void;
  finances?: FinancialSnapshotPayload;
  onPauseSubscription?: (subId: string) => void;
  onBoostGoal?: (goalId: string, amount: number) => void;
  onSweepAllowance?: (amount: number) => void;
}

export function SettingsView({
  state,
  theme,
  language,
  demoMode,
  health,
  userEmail,
  userName,
  onChangeTheme,
  onChangeCurrency,
  onChangeLanguage,
  onChangeDemoMode,
  onResetEmpty,
  onSignOut,
  finances,
  onPauseSubscription,
  onBoostGoal,
  onSweepAllowance,
}: SettingsViewProps) {
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [stackModalOpen, setStackModalOpen] = useState(false);
  const ui = getUiCopy(language);
  const s = ui.settings;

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

  const chatModel = sanitizeModelLabel(health?.models?.chat, 'sarvam-105b');
  const prismModel = sanitizeModelLabel(health?.models?.prism, 'sarvam-prism');
  const sttModel = sanitizeModelLabel(health?.models?.speechToText, 'saaras:v4');
  const dictateModel = sanitizeModelLabel(health?.models?.dictate, 'dictate-v1');
  const ttsModel = sanitizeModelLabel(health?.models?.tts, 'bulbul:v3');

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink tracking-tight">{s.title}</h1>
        <p className="text-sm text-ink-secondary">{s.subtitle}</p>
      </div>

      {/* Account & Cloud Sync */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-ink">{s.accountTitle}</h2>
            <p className="text-xs text-ink-muted mt-0.5">{s.accountDesc}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:bg-surface-muted text-sm font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{ui.header.signOut}</span>
          </button>
        </div>
        {(userEmail || userName) && (
          <div className="pt-3 border-t border-line text-sm">
            <p className="font-medium text-ink">{userName || userEmail}</p>
            {userName && userEmail && <p className="text-xs text-ink-muted">{userEmail}</p>}
          </div>
        )}
      </section>

      {/* Language & AI Preview */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink inline-flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-brand" />
              <span>{s.langTitle}</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">{s.langDesc}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="settings-language-select" className="block text-xs font-medium text-ink-secondary mb-1.5">
              {s.langFieldLabel}
            </label>
            <select
              id="settings-language-select"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as AppLanguageCode)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-line bg-canvas text-sm text-ink focus:outline-none focus:border-emerald-brand"
            >
              {APP_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label} — {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl bg-canvas border border-line px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-brand" />
                <span>{s.demoTitle}</span>
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">{s.demoDesc}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={demoMode}
              onClick={() => onChangeDemoMode(!demoMode)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                demoMode
                  ? 'bg-emerald-brand text-white'
                  : 'bg-surface border border-line text-ink-secondary hover:text-ink'
              }`}
            >
              {demoMode ? s.demoOn : s.demoOff}
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>
            {s.liveBackend}:{' '}
            <strong className="text-ink font-medium">
              {health
                ? health.sarvamConfigured
                  ? 'Sarvam AI Active'
                  : health.geminiConfigured
                    ? 'Gemini Backup Active'
                    : 'Local & Demo Preview Mode'
                : 'Checking server status...'}
            </strong>
          </span>
          {health?.models?.chat && (
            <span className="font-mono text-[11px]">
              Primary: {chatModel}
            </span>
          )}
        </div>
      </section>

      {/* Sarvam Stack & Architecture */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-ink inline-flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-brand" />
              <span>{s.stackTitle}</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">{s.stackDesc}</p>
          </div>
          <button
            type="button"
            onClick={() => setStackModalOpen(true)}
            className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:bg-surface-muted text-sm font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
          >
            <Layers className="w-4 h-4 text-emerald-brand" />
            <span>{s.viewArch}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-canvas border border-line px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="text-ink-secondary">Chat & Insights</span>
            <span className="font-medium text-ink sm:text-right break-all sm:break-normal">{chatModel}</span>
          </div>
          <div className="rounded-xl bg-canvas border border-line px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="text-ink-secondary">Pause Decision</span>
            <span className="font-medium text-ink sm:text-right break-all sm:break-normal">{prismModel}</span>
          </div>
          <div className="rounded-xl bg-canvas border border-line px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="text-ink-secondary">Voice In (STT)</span>
            <span className="font-medium text-ink sm:text-right break-all sm:break-normal">{sttModel} · {dictateModel}</span>
          </div>
          <div className="rounded-xl bg-canvas border border-line px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="text-ink-secondary">Voice Out (TTS)</span>
            <span className="font-medium text-ink sm:text-right break-all sm:break-normal">{ttsModel}</span>
          </div>
        </div>
      </section>

      {/* Appearance */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">{s.appearanceTitle}</h2>
          <p className="text-xs text-ink-muted">{s.appearanceDesc}</p>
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
            <span>{s.light}</span>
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
            <span>{s.dark}</span>
          </button>
        </div>
      </section>

      {/* Currency */}
      <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">{s.currencyTitle}</h2>
          <p className="text-xs text-ink-muted">{s.currencyDesc}</p>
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
            <h3 className="text-sm font-semibold text-ink">{s.exportTitle}</h3>
            <p className="text-xs text-ink-muted">{s.exportDesc}</p>
          </div>
          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[42px] px-4 rounded-xl bg-surface border border-line hover:bg-surface-muted text-sm font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{s.exportBtn}</span>
          </button>
        </div>

        <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">{s.clearTitle}</h3>
            <p className="text-xs text-ink-muted">{s.clearDesc}</p>
          </div>
          {!confirmEmpty ? (
            <button
              type="button"
              onClick={() => setConfirmEmpty(true)}
              className="min-h-[42px] px-4 rounded-xl bg-crimson-soft text-crimson-text text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{s.clearBtn}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmEmpty(false)}
                className="min-h-[40px] px-3 rounded-lg bg-surface-muted text-xs font-medium text-ink cursor-pointer"
              >
                {s.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetEmpty();
                  setConfirmEmpty(false);
                }}
                className="min-h-[40px] px-3 rounded-lg bg-crimson-brand text-white text-xs font-medium cursor-pointer"
              >
                {s.confirmClear}
              </button>
            </div>
          )}
        </div>
      </section>

      {finances && onPauseSubscription && onBoostGoal && onSweepAllowance && (
        <WeeklySavingsAgentCard
          finances={finances}
          subscriptions={state.subscriptions}
          goals={state.goals}
          waiting={state.waiting}
          streakDays={state.gamification.streakDays}
          skippedSavingsTotal={state.gamification.skippedSavingsTotal}
          skippedCount={state.gamification.skippedCount}
          currency={state.currency}
          language={language}
          demoMode={demoMode}
          onPauseSubscription={onPauseSubscription}
          onBoostGoal={onBoostGoal}
          onSweepAllowance={onSweepAllowance}
        />
      )}

      <LegalSection />

      <SarvamStackModal
        open={stackModalOpen}
        onClose={() => setStackModalOpen(false)}
        health={health}
        demoMode={demoMode}
        waiting={state.waiting}
        currency={state.currency}
      />
    </div>
  );
}
