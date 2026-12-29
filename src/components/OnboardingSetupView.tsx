import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogOut,
  Moon,
  PiggyBank,
  ShieldAlert,
  Sun,
  Wallet,
} from 'lucide-react';
import { CURRENCIES, type CurrencyCode, type DebitAccount } from '../../shared/types.ts';
import { formatMoney, formatOrdinalDay, getCurrencySymbol } from '../../shared/finance.ts';
import { AppGuideContent } from './AppGuideContent.tsx';

export interface OnboardingSetupPayload {
  currency: CurrencyCode;
  monthlyIncome: number;
  startingBalance: number;
  startingSavings: number;
  startingEmergency: number;
  splitMonthlyIncome: boolean;
  personalPct: number;
  savingsPct: number;
  emergencyPct: number;
  autoLogFixedIncome?: boolean;
  paydayDay?: number;
  paydayTargetAccount?: DebitAccount;
}

interface OnboardingSetupViewProps {
  initialCurrency: CurrencyCode;
  userName?: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onComplete: (payload: OnboardingSetupPayload) => Promise<void>;
  onSignOut: () => void;
}

function parseNonNegative(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function parsePct(raw: string): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

export function OnboardingSetupView({
  initialCurrency,
  userName,
  theme,
  onToggleTheme,
  onComplete,
  onSignOut,
}: OnboardingSetupViewProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [paydayDay, setPaydayDay] = useState('');
  const [spendingMoney, setSpendingMoney] = useState('');
  const [savingsMoney, setSavingsMoney] = useState('');
  const [emergencyFund, setEmergencyFund] = useState('');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [noSplitTarget, setNoSplitTarget] = useState<DebitAccount>('personal');
  const [personalPct, setPersonalPct] = useState('50');
  const [savingsPct, setSavingsPct] = useState('30');
  const [emergencyPct, setEmergencyPct] = useState('20');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const symbol = getCurrencySymbol(currency);
  const incomeNum = parseNonNegative(monthlyIncome);
  const spendingNum = parseNonNegative(spendingMoney);
  const savingsNum = parseNonNegative(savingsMoney);
  const emergencyNum = parseNonNegative(emergencyFund);

  const pPct = parsePct(personalPct);
  const sPct = parsePct(savingsPct);
  const ePct = parsePct(emergencyPct);
  const totalPct = pPct + sPct + ePct;
  const isSplitValid = totalPct === 100;

  const incomeToPersonal = splitEnabled
    ? Math.round((incomeNum * pPct) / 100)
    : noSplitTarget === 'personal'
      ? incomeNum
      : 0;
  const incomeToSavings = splitEnabled
    ? Math.round((incomeNum * sPct) / 100)
    : noSplitTarget === 'savings'
      ? incomeNum
      : 0;
  const incomeToEmergency = splitEnabled
    ? Math.round((incomeNum * ePct) / 100)
    : noSplitTarget === 'emergency'
      ? incomeNum
      : 0;

  const finalPersonal = spendingNum + incomeToPersonal;
  const finalSavings = savingsNum + incomeToSavings;
  const finalEmergency = emergencyNum + incomeToEmergency;

  function handleContinueToGuide(e: React.FormEvent) {
    e.preventDefault();
    if (splitEnabled && !isSplitValid) {
      setError(`Your percentages must add up to 100% (currently ${totalPct}%).`);
      return;
    }
    setError(null);
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleFinish() {
    if (splitEnabled && !isSplitValid) {
      setStep(1);
      setError(`Your percentages must add up to 100% (currently ${totalPct}%).`);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const parsedPayday =
        paydayDay !== '' && Number.isFinite(Number(paydayDay))
          ? Math.min(31, Math.max(1, Math.round(Number(paydayDay))))
          : undefined;
      await onComplete({
        currency,
        monthlyIncome: incomeNum,
        startingBalance: spendingNum,
        startingSavings: savingsNum,
        startingEmergency: emergencyNum,
        splitMonthlyIncome: true,
        personalPct: splitEnabled ? pPct : noSplitTarget === 'personal' ? 100 : 0,
        savingsPct: splitEnabled ? sPct : noSplitTarget === 'savings' ? 100 : 0,
        emergencyPct: splitEnabled ? ePct : noSplitTarget === 'emergency' ? 100 : 0,
        autoLogFixedIncome: parsedPayday !== undefined,
        ...(parsedPayday !== undefined ? { paydayDay: parsedPayday } : {}),
        paydayTargetAccount: noSplitTarget,
      });
    } catch {
      setError('Could not save your setup right now. Please try again.');
      setSubmitting(false);
    }
  }

  const firstName = userName?.trim().split(/\s+/)[0];

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col">
      {/* Top minimal bar */}
      <header className="sticky top-0 z-20 h-14 sm:h-16 bg-surface/95 backdrop-blur-md border-b border-line">
        <div className="max-w-4xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-ink shrink-0">PAUSE</span>
            <span className="text-xs font-medium text-ink-muted truncate">
              Step {step} of 2 · {step === 1 ? 'Get Started' : 'Quick Guide'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[38px] min-w-[38px] rounded-xl border border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[38px] px-3 rounded-xl border border-line bg-surface hover:bg-surface-muted text-ink-secondary hover:text-ink text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        {/* Progress indicator */}
        <div className="grid grid-cols-2 gap-2 max-w-md">
          <div
            className={`h-1.5 rounded-full transition-colors ${
              step >= 1 ? 'bg-emerald-brand' : 'bg-line'
            }`}
          />
          <div
            className={`h-1.5 rounded-full transition-colors ${
              step >= 2 ? 'bg-emerald-brand' : 'bg-line'
            }`}
          />
        </div>

        {step === 1 ? (
          <form onSubmit={handleContinueToGuide} className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight">
                  {firstName ? `Welcome to PAUSE, ${firstName}` : 'Welcome to PAUSE'}
                </h1>
                <p className="text-sm text-ink-secondary">
                  Let&apos;s set up your starting numbers in plain English. You can update them anytime in Budget Planner.
                </p>
              </div>
              <div className="shrink-0">
                <label
                  htmlFor="ob-currency"
                  className="block text-[11px] font-medium text-ink-muted mb-1"
                >
                  Currency
                </label>
                <select
                  id="ob-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="min-h-[40px] px-3 rounded-xl bg-surface border border-line text-sm font-medium text-ink cursor-pointer"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Part A: Core Financial Setup Form */}
            <section className="rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* 1. Monthly Income */}
                <div>
                  <label
                    htmlFor="ob-monthly-income"
                    className="block text-sm font-semibold text-ink mb-1"
                  >
                    Fixed Monthly Income
                  </label>
                  <p className="text-xs text-ink-muted mb-2 leading-relaxed">
                    Your recurring monthly income after taxes. One-time income can be logged later without changing this.
                  </p>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-ink-muted pointer-events-none">
                      {symbol}
                    </span>
                    <input
                      id="ob-monthly-income"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={monthlyIncome}
                      onChange={(e) => setMonthlyIncome(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[46px] pl-11 pr-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums focus:outline-none focus:border-emerald-brand"
                    />
                  </div>
                  <div className="mt-3 space-y-1">
                    <label
                      htmlFor="ob-payday-day"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Payday of the month (optional)
                    </label>
                    <select
                      id="ob-payday-day"
                      value={paydayDay}
                      onChange={(e) => setPaydayDay(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-canvas border border-line text-xs font-medium text-ink focus:outline-none focus:border-emerald-brand cursor-pointer"
                    >
                      <option value="">Skip for now (no auto-log)</option>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                        <option key={day} value={String(day)}>
                          {day === 31
                            ? '31st (or last day of month)'
                            : `Every ${formatOrdinalDay(day)} of the month`}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-ink-muted">
                      Auto-logs &amp; splits ONLY your fixed monthly income on payday — never one-time income.
                    </p>
                  </div>
                </div>

                {/* 2. Spending Money */}
                <div>
                  <label
                    htmlFor="ob-spending-money"
                    className="block text-sm font-semibold text-ink mb-1"
                  >
                    Spending Money
                  </label>
                  <p className="text-xs text-ink-muted mb-2 leading-relaxed">
                    The money you currently have which you&apos;re willing to spend on day-to-day life and personal things this month.
                  </p>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-ink-muted pointer-events-none">
                      {symbol}
                    </span>
                    <input
                      id="ob-spending-money"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={spendingMoney}
                      onChange={(e) => setSpendingMoney(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[46px] pl-11 pr-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums focus:outline-none focus:border-emerald-brand"
                    />
                  </div>
                </div>

                {/* 3. Savings Money */}
                <div>
                  <label
                    htmlFor="ob-savings-money"
                    className="block text-sm font-semibold text-ink mb-1"
                  >
                    Total savings account
                  </label>
                  <p className="text-xs text-ink-muted mb-2 leading-relaxed">
                    Your total savings balance, including any past savings plus money set aside for future goals.
                  </p>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-ink-muted pointer-events-none">
                      {symbol}
                    </span>
                    <input
                      id="ob-savings-money"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={savingsMoney}
                      onChange={(e) => setSavingsMoney(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[46px] pl-11 pr-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums focus:outline-none focus:border-emerald-brand"
                    />
                  </div>
                </div>

                {/* 4. Emergency Fund */}
                <div>
                  <label
                    htmlFor="ob-emergency-fund"
                    className="block text-sm font-semibold text-ink mb-1"
                  >
                    Emergency Fund
                  </label>
                  <p className="text-xs text-ink-muted mb-2 leading-relaxed">
                    A safety net of money kept aside strictly for unexpected events like medical bills, car repairs, or sudden loss of income.
                  </p>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-ink-muted pointer-events-none">
                      {symbol}
                    </span>
                    <input
                      id="ob-emergency-fund"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={emergencyFund}
                      onChange={(e) => setEmergencyFund(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[46px] pl-11 pr-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums focus:outline-none focus:border-emerald-brand"
                    />
                  </div>
                </div>
              </div>

              {/* 5. Monthly Income Split Option (Optional) */}
              <div className="pt-5 border-t border-line space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      Do you want to automatically split your monthly income by percentage?
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {splitEnabled
                        ? 'Your monthly income will be split by percentage and added on top of your starting balances above.'
                        : 'Choose one account below to receive 100% of your monthly income on top of your starting balances above.'}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted shrink-0 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setSplitEnabled(false);
                        setError(null);
                      }}
                      className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        !splitEnabled
                          ? 'bg-surface text-ink shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      No
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSplitEnabled(true);
                        setError(null);
                      }}
                      className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        splitEnabled
                          ? 'bg-emerald-brand text-white shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      Yes
                    </button>
                  </div>
                </div>

                {!splitEnabled ? (
                  <div className="rounded-xl bg-canvas border border-line p-4 sm:p-5 space-y-3.5">
                    <div>
                      <p className="text-xs font-semibold text-ink">
                        Where should 100% of your monthly income go?
                      </p>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Your starting Spending, Total savings account, and Emergency balances entered above will all be kept too.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            id: 'personal',
                            label: 'Personal Spending',
                            icon: Wallet,
                            total: finalPersonal,
                            activeClass: 'border-emerald-brand bg-emerald-soft/60 text-emerald-text',
                          },
                          {
                            id: 'savings',
                            label: 'Total savings account',
                            icon: PiggyBank,
                            total: finalSavings,
                            activeClass: 'border-emerald-brand bg-emerald-soft/60 text-emerald-text',
                          },
                          {
                            id: 'emergency',
                            label: 'Emergency Fund',
                            icon: ShieldAlert,
                            total: finalEmergency,
                            activeClass: 'border-amber-brand bg-amber-soft/70 text-amber-text',
                          },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = noSplitTarget === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setNoSplitTarget(opt.id);
                              setError(null);
                            }}
                            className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer flex flex-col gap-1.5 ${
                              active
                                ? opt.activeClass
                                : 'border-line bg-surface hover:border-emerald-brand/40 text-ink'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-xs font-semibold">
                                <Icon className="w-4 h-4 shrink-0" />
                                {opt.label}
                              </span>
                              {active && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                            </div>
                            <p className="text-[11px] opacity-80 tabular-nums">
                              {active && incomeNum > 0
                                ? `+${formatMoney(incomeNum, currency)} income → ${formatMoney(opt.total, currency)}`
                                : `Dashboard total: ${formatMoney(opt.total, currency)}`}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-canvas border border-line p-4 sm:p-5 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-secondary">
                        Adjust how your monthly income is divided
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${
                          isSplitValid ? 'text-emerald-text' : 'text-amber-text'
                        }`}
                      >
                        {isSplitValid ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        Total: {totalPct}% {isSplitValid ? '(Ready)' : '(Must equal 100%)'}
                      </span>
                    </div>

                    <div className="space-y-4">
                      {/* Personal Spending (%) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
                          <label htmlFor="ob-pct-personal" className="text-sm font-medium text-ink">
                            Personal Spending (%)
                          </label>
                          <div className="flex items-center gap-2.5">
                            <span className="text-xs font-semibold text-ink-secondary tabular-nums">
                              +{formatMoney(incomeToPersonal, currency)}
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                id="ob-pct-personal"
                                type="number"
                                min={0}
                                max={100}
                                value={personalPct}
                                onChange={(e) => {
                                  setPersonalPct(e.target.value);
                                  setError(null);
                                }}
                                className="w-16 min-h-[36px] px-2 rounded-lg bg-surface border border-line text-sm text-right tabular-nums text-ink"
                              />
                              <span className="text-xs text-ink-muted">%</span>
                            </div>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          aria-label="Personal Spending percentage slider"
                          value={pPct}
                          onChange={(e) => {
                            setPersonalPct(e.target.value);
                            setError(null);
                          }}
                          className="pause-slider"
                        />
                        {spendingNum > 0 && (
                          <p className="text-[11px] text-ink-muted tabular-nums">
                            {formatMoney(spendingNum, currency)} starting + {formatMoney(incomeToPersonal, currency)} income ={' '}
                            <strong className="text-ink">{formatMoney(finalPersonal, currency)}</strong>
                          </p>
                        )}
                      </div>

                      {/* Savings (%) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
                          <label htmlFor="ob-pct-savings" className="text-sm font-medium text-ink">
                            Total savings account (%)
                          </label>
                          <div className="flex items-center gap-2.5">
                            <span className="text-xs font-semibold text-emerald-brand tabular-nums">
                              +{formatMoney(incomeToSavings, currency)}
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                id="ob-pct-savings"
                                type="number"
                                min={0}
                                max={100}
                                value={savingsPct}
                                onChange={(e) => {
                                  setSavingsPct(e.target.value);
                                  setError(null);
                                }}
                                className="w-16 min-h-[36px] px-2 rounded-lg bg-surface border border-line text-sm text-right tabular-nums text-ink"
                              />
                              <span className="text-xs text-ink-muted">%</span>
                            </div>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          aria-label="Savings percentage slider"
                          value={sPct}
                          onChange={(e) => {
                            setSavingsPct(e.target.value);
                            setError(null);
                          }}
                          className="pause-slider"
                        />
                        {savingsNum > 0 && (
                          <p className="text-[11px] text-ink-muted tabular-nums">
                            {formatMoney(savingsNum, currency)} starting + {formatMoney(incomeToSavings, currency)} income ={' '}
                            <strong className="text-emerald-brand">{formatMoney(finalSavings, currency)}</strong>
                          </p>
                        )}
                      </div>

                      {/* Emergency Fund (%) */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
                          <label htmlFor="ob-pct-emergency" className="text-sm font-medium text-ink">
                            Emergency Fund (%)
                          </label>
                          <div className="flex items-center gap-2.5">
                            <span className="text-xs font-semibold text-amber-text tabular-nums">
                              +{formatMoney(incomeToEmergency, currency)}
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                id="ob-pct-emergency"
                                type="number"
                                min={0}
                                max={100}
                                value={emergencyPct}
                                onChange={(e) => {
                                  setEmergencyPct(e.target.value);
                                  setError(null);
                                }}
                                className="w-16 min-h-[36px] px-2 rounded-lg bg-surface border border-line text-sm text-right tabular-nums text-ink"
                              />
                              <span className="text-xs text-ink-muted">%</span>
                            </div>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          aria-label="Emergency Fund percentage slider"
                          value={ePct}
                          onChange={(e) => {
                            setEmergencyPct(e.target.value);
                            setError(null);
                          }}
                          className="pause-slider"
                        />
                        {emergencyNum > 0 && (
                          <p className="text-[11px] text-ink-muted tabular-nums">
                            {formatMoney(emergencyNum, currency)} starting + {formatMoney(incomeToEmergency, currency)} income ={' '}
                            <strong className="text-amber-text">{formatMoney(finalEmergency, currency)}</strong>
                          </p>
                        )}
                      </div>
                    </div>

                    {!isSplitValid && (
                      <div className="rounded-xl bg-amber-soft px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-text">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Your split totals <strong>{totalPct}%</strong>. Please adjust the three
                          percentages so they add up to exactly <strong>100%</strong>.
                        </span>
                      </div>
                    )}

                    {incomeNum === 0 ? (
                      <p className="text-xs text-ink-muted">
                        Tip: enter your Fixed Monthly Income above to preview how much gets added to each account.
                      </p>
                    ) : (
                      <p className="text-xs text-ink-muted">
                        Each percentage split is added on top of the starting balances you entered above.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-xl bg-crimson-soft border border-crimson-brand/30 px-4 py-3 text-sm text-crimson-text">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end pt-2">
                <button
                  type="submit"
                  className="min-h-[46px] px-6 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <span>Continue to App Guide</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          </form>
        ) : (
          <div className="space-y-6">
            <div className="space-y-1">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink tracking-tight">
                Quick guide to PAUSE
              </h1>
              <p className="text-sm text-ink-secondary">
                Here&apos;s what each tab does. You can revisit this anytime from the{' '}
                <strong className="text-ink">How to Use</strong> tab in the menu.
              </p>
            </div>

            {/* Compact read-only preview of what will appear on the Home Dashboard */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-surface border border-line px-4 py-3">
                <p className="text-[11px] font-medium text-ink-muted">Monthly Income</p>
                <p className="text-sm font-bold text-ink tabular-nums mt-0.5">
                  {formatMoney(incomeNum, currency)}
                </p>
                <p className="text-[10px] text-ink-muted mt-0.5">
                  {splitEnabled
                    ? `Split ${pPct}/${sPct}/${ePct}%`
                    : `100% → ${
                        noSplitTarget === 'savings'
                          ? 'Total savings account'
                          : noSplitTarget === 'emergency'
                            ? 'Emergency'
                            : 'Personal'
                      }`}
                </p>
              </div>
              <div className="rounded-xl bg-surface border border-line px-4 py-3">
                <p className="text-[11px] font-medium text-ink-muted">Personal Spending</p>
                <p className="text-sm font-bold text-ink tabular-nums mt-0.5">
                  {formatMoney(finalPersonal, currency)}
                </p>
                {incomeToPersonal > 0 && (
                  <p className="text-[10px] text-ink-muted tabular-nums mt-0.5">
                    {spendingNum > 0
                      ? `${formatMoney(spendingNum, currency)} + ${formatMoney(incomeToPersonal, currency)}`
                      : `From income`}
                  </p>
                )}
              </div>
              <div className="rounded-xl bg-surface border border-line px-4 py-3">
                <p className="text-[11px] font-medium text-ink-muted">Total savings account</p>
                <p className="text-sm font-bold text-emerald-brand tabular-nums mt-0.5">
                  {formatMoney(finalSavings, currency)}
                </p>
                {incomeToSavings > 0 && (
                  <p className="text-[10px] text-ink-muted tabular-nums mt-0.5">
                    {savingsNum > 0
                      ? `${formatMoney(savingsNum, currency)} + ${formatMoney(incomeToSavings, currency)}`
                      : `From income`}
                  </p>
                )}
              </div>
              <div className="rounded-xl bg-surface border border-line px-4 py-3">
                <p className="text-[11px] font-medium text-ink-muted">Emergency Fund</p>
                <p className="text-sm font-bold text-amber-text tabular-nums mt-0.5">
                  {formatMoney(finalEmergency, currency)}
                </p>
                {incomeToEmergency > 0 && (
                  <p className="text-[10px] text-ink-muted tabular-nums mt-0.5">
                    {emergencyNum > 0
                      ? `${formatMoney(emergencyNum, currency)} + ${formatMoney(incomeToEmergency, currency)}`
                      : `From income`}
                  </p>
                )}
              </div>
            </div>

            {/* Part B: Quick App Guide */}
            <AppGuideContent />

            {error && (
              <div className="rounded-xl bg-crimson-soft border border-crimson-brand/30 px-4 py-3 text-sm text-crimson-text">
                {error}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(1)}
                className="min-h-[46px] px-5 rounded-xl border border-line bg-surface hover:bg-surface-muted text-ink text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to edit numbers</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinish()}
                className="min-h-[46px] px-6 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-70 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Finish Setup &amp; Go to Dashboard</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
