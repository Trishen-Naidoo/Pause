import { useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Plus, Trash2, AlertTriangle, CalendarCheck } from 'lucide-react';
import { getUiCopy } from '../../shared/i18n.ts';
import type { AppLanguageCode } from '../../shared/languages.ts';
import {
  formatOrdinalDay,
  getCurrentMonthKey,
  getNextPaydayDateLabel,
} from '../../shared/finance.ts';
import type { BudgetPlan, CurrencyCode, DebitAccount, IncomeSource } from '../types.ts';
import {
  computeAllocationSplitForTransaction,
  formatMoney,
  formatShortDate,
  getEffectiveSplitPcts,
  hasCustomTransactionSplit,
  type ComputedFinances,
} from '../utils/finance.ts';

interface BudgetPlannerViewProps {
  budget: BudgetPlan;
  finances: ComputedFinances;
  currency: CurrencyCode;
  onChangeBudget: (next: BudgetPlan) => void;
  onLogPaydayNow?: () => void;
  language?: AppLanguageCode;
}

const BUCKET_COLORS = {
  savings: '#059669',
  personal: '#2563eb',
  emergency: '#d97706',
};

export function BudgetPlannerView({
  budget,
  finances,
  currency,
  onChangeBudget,
  onLogPaydayNow,
  language = 'en-IN',
}: BudgetPlannerViewProps) {
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceAmount, setNewSourceAmount] = useState('');
  const [newSourceFreq, setNewSourceFreq] = useState<'monthly' | 'irregular'>('irregular');

  const splitPcts = getEffectiveSplitPcts(budget);
  const totalPct = splitPcts.savingsPct + splitPcts.personalPct + splitPcts.emergencyPct;

  const pieData = [
    { name: 'Total savings account', value: finances.budgetAmounts.savings, color: BUCKET_COLORS.savings },
    { name: 'Personal spending', value: finances.budgetAmounts.personal, color: BUCKET_COLORS.personal },
    { name: 'Emergency funds', value: finances.budgetAmounts.emergency, color: BUCKET_COLORS.emergency },
  ].filter((d) => d.value > 0);

  function updatePct(key: 'savingsPct' | 'personalPct' | 'emergencyPct', value: number) {
    const safe = Math.min(100, Math.max(0, Math.round(value)));
    onChangeBudget({
      ...budget,
      savingsPct: splitPcts.savingsPct,
      essentialsPct: 0,
      personalPct: splitPcts.personalPct,
      emergencyPct: splitPcts.emergencyPct,
      [key]: safe,
    });
  }

  function addIncomeSource() {
    const amt = Number(newSourceAmount);
    const name = newSourceName.trim();
    if (!name || !Number.isFinite(amt) || amt <= 0) return;
    const src: IncomeSource = {
      id: `inc-${Date.now().toString(36)}`,
      name: name.slice(0, 60),
      amount: Math.round(amt),
      frequency: newSourceFreq,
    };
    const nextSources = [...budget.incomeSources, src];
    onChangeBudget({
      ...budget,
      incomeSources: nextSources,
      monthlyIncome: Math.max(0, budget.monthlyIncome + src.amount),
    });
    setNewSourceName('');
    setNewSourceAmount('');
  }

  function removeIncomeSource(id: string) {
    const target = budget.incomeSources.find((s) => s.id === id);
    const nextSources = budget.incomeSources.filter((s) => s.id !== id);
    onChangeBudget({
      ...budget,
      incomeSources: nextSources,
      monthlyIncome: target
        ? Math.max(0, budget.monthlyIncome - target.amount)
        : nextSources.reduce((s, x) => s + x.amount, 0),
    });
  }

  function updateAmountFromInput(key: 'savingsPct' | 'personalPct' | 'emergencyPct', rsAmount: number) {
    if (finances.allocationIncome <= 0 || !Number.isFinite(rsAmount)) return;
    const pct = Math.min(100, Math.max(0, Math.round((rsAmount / finances.allocationIncome) * 100)));
    updatePct(key, pct);
  }

  const monthlyIncomeTxs = finances.monthTransactions
    .filter((tx) => tx.type === 'income')
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const rows: {
    key: 'savingsPct' | 'personalPct' | 'emergencyPct';
    label: string;
    pct: number;
    amount: number;
    actual?: number;
    color: string;
  }[] = [
    { key: 'savingsPct', label: 'Total savings account', pct: splitPcts.savingsPct, amount: finances.budgetAmounts.savings, color: BUCKET_COLORS.savings },
    { key: 'personalPct', label: 'Personal spending', pct: splitPcts.personalPct, amount: finances.budgetAmounts.personal, actual: finances.actualPersonal, color: BUCKET_COLORS.personal },
    { key: 'emergencyPct', label: 'Emergency funds', pct: splitPcts.emergencyPct, amount: finances.budgetAmounts.emergency, color: BUCKET_COLORS.emergency },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
          {getUiCopy(language).pages.budget.title}
        </h1>
        <p className="text-sm text-ink-secondary">
          {getUiCopy(language).pages.budget.subtitle}
        </p>
      </div>

      {/* Starting Accounts & Planned Monthly Income */}
      <section className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink">Starting account balances</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Keep your spending account and savings account separate by entering existing balances for each.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="bp-starting-balance" className="block text-xs font-medium text-ink-secondary mb-1.5">
              Past available balance ({currency})
            </label>
            <input
              id="bp-starting-balance"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={budget.startingBalance === 0 ? '' : budget.startingBalance}
              onChange={(e) => {
                const v = e.target.value === '' ? 0 : Number(e.target.value);
                if (Number.isFinite(v)) onChangeBudget({ ...budget, startingBalance: Math.max(0, v) });
              }}
              placeholder="0"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums"
            />
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              Spending account · Personal: {formatMoney(finances.personalBalance, currency)}
            </p>
          </div>
          <div>
            <label htmlFor="bp-starting-savings" className="block text-xs font-medium text-ink-secondary mb-1.5">
              Past savings balance ({currency})
            </label>
            <input
              id="bp-starting-savings"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={budget.startingSavings === 0 ? '' : budget.startingSavings}
              onChange={(e) => {
                const v = e.target.value === '' ? 0 : Number(e.target.value);
                if (Number.isFinite(v)) onChangeBudget({ ...budget, startingSavings: Math.max(0, v) });
              }}
              placeholder="0"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums"
            />
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              Total savings account · Live: {formatMoney(finances.savingsBalance, currency)}
            </p>
          </div>
          <div>
            <label htmlFor="bp-starting-emergency" className="block text-xs font-medium text-ink-secondary mb-1.5">
              Past emergency fund ({currency})
            </label>
            <input
              id="bp-starting-emergency"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={(budget.startingEmergency ?? 0) === 0 ? '' : budget.startingEmergency}
              onChange={(e) => {
                const v = e.target.value === '' ? 0 : Number(e.target.value);
                if (Number.isFinite(v)) onChangeBudget({ ...budget, startingEmergency: Math.max(0, v) });
              }}
              placeholder="0"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums"
            />
            <p className="mt-1 text-xs text-ink-muted tabular-nums">
              Emergency safety net · Live: {formatMoney(finances.emergencyBalance, currency)}
            </p>
          </div>
          <div>
            <label htmlFor="bp-monthly-income" className="block text-xs font-medium text-ink-secondary mb-1.5">
              Planned monthly income ({currency})
            </label>
            <input
              id="bp-monthly-income"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={budget.monthlyIncome === 0 ? '' : budget.monthlyIncome}
              onChange={(e) => {
                const v = e.target.value === '' ? 0 : Number(e.target.value);
                if (Number.isFinite(v)) onChangeBudget({ ...budget, monthlyIncome: Math.max(0, v) });
              }}
              placeholder="0"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink tabular-nums"
            />
            <p className="mt-1 text-xs text-ink-muted">
              Used for budget buckets &amp; daily allowance.
            </p>
          </div>
        </div>
      </section>

      {/* Auto-log fixed recurring monthly income on payday */}
      {(() => {
        const autoOn = Boolean(budget.autoLogFixedIncome);
        const currentMonthKey = getCurrentMonthKey();
        const paydayDay =
          typeof budget.paydayDay === 'number' && budget.paydayDay >= 1 && budget.paydayDay <= 31
            ? Math.round(budget.paydayDay)
            : 1;
        const alreadyLoggedThisMonth =
          budget.lastAutoPaydayMonth === currentMonthKey ||
          finances.monthTransactions.some((tx) => tx.id === `auto-salary-${currentMonthKey}`);
        const targetAccount: DebitAccount = budget.paydayTargetAccount ?? 'personal';
        const nextPaydayLabel = getNextPaydayDateLabel(paydayDay, budget.lastAutoPaydayMonth);

        return (
          <section className="rounded-2xl bg-surface border border-line p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-xl bg-emerald-soft text-emerald-text inline-flex items-center justify-center shrink-0 mt-0.5">
                  <CalendarCheck className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-ink">Auto-log fixed income on payday</h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Automatically logs and {budget.splitMonthlyIncome ? 'splits' : 'adds'} your fixed monthly income once every month on payday.{' '}
                    <strong className="text-ink-secondary">ONLY for fixed recurring monthly income</strong> — one-time income is never repeated.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeBudget({ ...budget, autoLogFixedIncome: false })}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    !autoOn ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Off
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeBudget({
                      ...budget,
                      autoLogFixedIncome: true,
                      paydayDay: budget.paydayDay ?? 1,
                    })
                  }
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    autoOn ? 'bg-emerald-brand text-white shadow-sm' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  On
                </button>
              </div>
            </div>

            {autoOn && (
              <div className="pt-3 border-t border-line space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label htmlFor="bp-payday-day" className="block text-xs font-medium text-ink-secondary">
                      Payday of the month
                    </label>
                    <select
                      id="bp-payday-day"
                      value={paydayDay}
                      onChange={(e) =>
                        onChangeBudget({
                          ...budget,
                          paydayDay: Math.min(31, Math.max(1, Math.round(Number(e.target.value)))),
                        })
                      }
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink cursor-pointer"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                        <option key={day} value={day}>
                          {day === 31 ? '31st (or last day of month)' : `Every ${formatOrdinalDay(day)} of the month`}
                        </option>
                      ))}
                    </select>
                    <div className="flex flex-wrap gap-1.5">
                      {([
                        { day: 1, label: '1st' },
                        { day: 15, label: '15th' },
                        { day: 25, label: '25th' },
                        { day: 31, label: 'Last day' },
                      ] as const).map((chip) => (
                        <button
                          key={chip.day}
                          type="button"
                          onClick={() => onChangeBudget({ ...budget, paydayDay: chip.day })}
                          className={`min-h-[30px] px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            paydayDay === chip.day
                              ? 'border-emerald-brand bg-emerald-soft text-emerald-text'
                              : 'border-line bg-canvas text-ink-secondary hover:text-ink'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!budget.splitMonthlyIncome && (
                    <div className="space-y-2">
                      <label htmlFor="bp-payday-target" className="block text-xs font-medium text-ink-secondary">
                        Destination account (since Split is off)
                      </label>
                      <select
                        id="bp-payday-target"
                        value={targetAccount}
                        onChange={(e) =>
                          onChangeBudget({
                            ...budget,
                            paydayTargetAccount: e.target.value as DebitAccount,
                          })
                        }
                        className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas border border-line text-sm font-medium text-ink cursor-pointer"
                      >
                        <option value="personal">Personal spending (100%)</option>
                        <option value="savings">Total savings account (100%)</option>
                        <option value="emergency">Emergency funds (100%)</option>
                      </select>
                      <p className="text-[11px] text-ink-muted">
                        Turn on Split below to divide payday across all three accounts automatically.
                      </p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-canvas border border-line px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    {budget.monthlyIncome <= 0 ? (
                      <p className="text-amber-text font-medium">
                        Enter your Planned monthly income above so payday knows how much to log.
                      </p>
                    ) : (
                      <>
                        <p className="text-ink font-medium tabular-nums">
                          {alreadyLoggedThisMonth
                            ? `Already logged for ${currentMonthKey} (${formatMoney(budget.monthlyIncome, currency)})`
                            : `Next scheduled auto-log: ${nextPaydayLabel} (${formatMoney(budget.monthlyIncome, currency)})`}
                        </p>
                        <p className="text-ink-muted">
                          {alreadyLoggedThisMonth
                            ? `Next payday: ${nextPaydayLabel} · Won’t double-count in Dashboard Monthly income.`
                            : `Balances credit automatically on payday (short months use their last day).`}
                        </p>
                      </>
                    )}
                  </div>
                  {budget.monthlyIncome > 0 && !alreadyLoggedThisMonth && onLogPaydayNow && (
                    <button
                      type="button"
                      onClick={onLogPaydayNow}
                      className="min-h-[36px] px-3.5 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      Log now for this month
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })()}

      {/* Over-budget warnings */}
      {finances.overBudgetWarnings.length > 0 && (
        <div className="rounded-2xl bg-crimson-soft border border-crimson-brand/30 p-4 space-y-2">
          {finances.overBudgetWarnings.map((w) => (
            <div key={w.bucket} className="flex items-start gap-2.5 text-sm">
              <AlertTriangle className="w-4 h-4 text-crimson-brand shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-crimson-text">
                  {w.bucket} is over budget by {formatMoney(w.overBy, currency)}
                </p>
                <p className="text-xs text-crimson-text/85 mt-0.5">
                  Spent {formatMoney(w.actual, currency)} of {formatMoney(w.planned, currency)}. Try pausing non-urgent spending this week.
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main split */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-6 items-start">
        <section className="rounded-2xl bg-surface border border-line p-6 space-y-6">
          <div className="space-y-4 pb-4 border-b border-line">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">Allocation breakdown</h2>
                <p className="text-xs text-ink-muted tabular-nums">
                  {!budget.splitMonthlyIncome && finances.plannedIncome > 0
                    ? finances.txMonthlyIncome > 0
                      ? `Fixed ${formatMoney(finances.plannedIncome, currency)} not split · ${formatMoney(finances.txMonthlyIncome, currency)} logged`
                      : `Fixed ${formatMoney(finances.plannedIncome, currency)} saved in Monthly income (No split)`
                    : finances.txMonthlyIncome > 0 && finances.plannedIncome > 0
                      ? `Fixed ${formatMoney(finances.monthlyIncome, currency)} + ${formatMoney(finances.txOneTimeIncome, currency)} one-time`
                      : finances.plannedIncome === 0 && finances.txMonthlyIncome > 0
                        ? `Based on ${formatMoney(finances.txMonthlyIncome, currency)} income logged this month`
                        : `Based on ${formatMoney(finances.monthlyIncome, currency)} fixed monthly income`}
                </p>
              </div>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  totalPct === 100 ? 'text-emerald-text' : 'text-amber-text'
                }`}
              >
                Total: {totalPct}% {totalPct === 100 ? '(Balanced)' : '(Adjust to 100%)'}
              </span>
            </div>

            <div className="rounded-xl bg-canvas border border-line p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink">Break down planned monthly income</p>
                <p className="text-[11px] text-ink-muted">
                  {budget.splitMonthlyIncome
                    ? 'Applies these percentages to your planned monthly income and future Auto transactions.'
                    : 'Planned monthly income stays unsplit in Monthly income; percentages below apply to future Auto breakdowns.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeBudget({ ...budget, splitMonthlyIncome: false })}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    !budget.splitMonthlyIncome ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  No split
                </button>
                <button
                  type="button"
                  onClick={() => onChangeBudget({ ...budget, splitMonthlyIncome: true })}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    budget.splitMonthlyIncome ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Split
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-5">
            {rows.map((r) => {
              const actualRatio = r.actual !== undefined && r.amount > 0 ? Math.min(100, Math.round((r.actual / r.amount) * 100)) : 0;
              const isOver = r.actual !== undefined && r.actual > r.amount && r.amount > 0;
              return (
                <div key={r.key} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: r.color }} aria-hidden="true" />
                      <span className="text-sm font-medium text-ink">{r.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        aria-label={`${r.label} percentage`}
                        min={0}
                        max={100}
                        value={r.pct}
                        onChange={(e) => updatePct(r.key, Number(e.target.value))}
                        className="w-16 min-h-[36px] px-2 rounded-lg bg-canvas border border-line text-sm text-right tabular-nums"
                      />
                      <span className="text-xs text-ink-muted">%</span>
                      <input
                        type="number"
                        aria-label={`${r.label} amount`}
                        min={0}
                        value={r.amount}
                        onChange={(e) => updateAmountFromInput(r.key, Number(e.target.value))}
                        className="w-24 min-h-[36px] px-2.5 rounded-lg bg-canvas border border-line text-sm text-right tabular-nums font-medium"
                      />
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={1}
                    value={r.pct}
                    onChange={(e) => updatePct(r.key, Number(e.target.value))}
                    className="pause-slider"
                  />
                  {r.actual !== undefined && (
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs tabular-nums">
                      <span className={isOver ? 'text-crimson-brand font-medium' : 'text-ink-muted'}>
                        Actual spent: {formatMoney(r.actual, currency)} ({actualRatio}%)
                      </span>
                      <span className="text-ink-muted">
                        {isOver ? `Over by ${formatMoney(r.actual - r.amount, currency)}` : `${formatMoney(r.amount - r.actual, currency)} left`}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Daily Allowance Rollover Mode */}
          <div className="pt-5 border-t border-line flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-ink">Unused daily allowance</p>
              <p className="text-xs text-ink-muted">Choose what happens when you spend less than your daily limit.</p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-muted">
              <button
                type="button"
                onClick={() => onChangeBudget({ ...budget, allowanceRollover: 'carry_forward' })}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  budget.allowanceRollover === 'carry_forward' ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary'
                }`}
              >
                Carry forward
              </button>
              <button
                type="button"
                onClick={() => onChangeBudget({ ...budget, allowanceRollover: 'sweep_to_savings' })}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  budget.allowanceRollover === 'sweep_to_savings' ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary'
                }`}
              >
                Save unused
              </button>
            </div>
          </div>

          {/* Flexible Spending Allowance Pacing */}
          <div className="pt-5 border-t border-line space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">Spending allowance pacing</p>
                <p className="text-xs text-ink-muted">
                  Use the automatic formula (Personal balance ÷ 4 ÷ 7) or set your own weekly/daily limit.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-muted">
                {([
                  { id: 'auto', label: 'Auto' },
                  { id: 'weekly', label: 'Per week' },
                  { id: 'daily', label: 'Per day' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeBudget({
                        ...budget,
                        allowanceMode: opt.id,
                        customAllowanceAmount:
                          opt.id === 'auto'
                            ? 0
                            : opt.id === 'weekly'
                              ? finances.weeklyAllowance || finances.autoWeeklyAllowance
                              : finances.dailyAllowance || finances.autoDailyAllowance,
                      })
                    }
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      (budget.allowanceMode ?? 'auto') === opt.id
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {(budget.allowanceMode ?? 'auto') === 'auto' ? (
              <p className="text-xs text-ink-muted tabular-nums">
                Auto rate: <strong className="text-ink">{formatMoney(finances.autoWeeklyAllowance, currency)}/week</strong>{' '}
                · {formatMoney(finances.autoDailyAllowance, currency)}/day
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    aria-label={budget.allowanceMode === 'weekly' ? 'Custom weekly spending limit' : 'Custom daily spending limit'}
                    min={0}
                    step="any"
                    value={budget.customAllowanceAmount ? budget.customAllowanceAmount : ''}
                    onChange={(e) => {
                      const v = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                      if (Number.isFinite(v)) {
                        onChangeBudget({ ...budget, customAllowanceAmount: Math.round(v) });
                      }
                    }}
                    placeholder={
                      budget.allowanceMode === 'weekly'
                        ? String(finances.autoWeeklyAllowance)
                        : String(finances.autoDailyAllowance)
                    }
                    className="w-32 min-h-[38px] px-3 rounded-lg bg-canvas border border-line text-sm tabular-nums text-ink"
                  />
                  <span className="text-xs text-ink-muted">
                    {currency} / {budget.allowanceMode === 'weekly' ? 'week' : 'day'}
                  </span>
                </div>
                <span className="text-xs text-emerald-text tabular-nums">
                  {budget.allowanceMode === 'weekly'
                    ? `= ${formatMoney(finances.dailyAllowance, currency)}/day`
                    : `= ${formatMoney(finances.weeklyAllowance, currency)}/week`}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Donut Chart + Income Sources */}
        <div className="space-y-6">
          <section className="rounded-2xl bg-surface border border-line p-6">
            <h2 className="text-base font-semibold text-ink mb-4">Visual split</h2>
            <div className="h-56 w-full">
              {pieData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-ink-muted text-center px-4">
                  Add planned income or log an income transaction to see your breakdown.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={58}
                      outerRadius={88}
                      paddingAngle={3}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatMoney(Number(val), currency)} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {pieData.map((d) => (
                <div key={d.name} className="flex items-center justify-between gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary min-w-0 truncate">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: d.color }} aria-hidden="true" />
                    <span className="truncate">{d.name}</span>
                  </span>
                  <span className="font-semibold text-ink tabular-nums shrink-0">{formatMoney(d.value, currency)}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Multiple / Irregular Income Sources */}
          <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Income sources</h2>
              <p className="text-xs text-ink-muted">Supports salaries, stipends, and irregular freelance income.</p>
            </div>

            <ul className="divide-y divide-line">
              {budget.incomeSources.map((src) => (
                <li key={src.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{src.name}</p>
                    <p className="text-xs text-ink-muted capitalize">{src.frequency}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-semibold text-emerald-brand tabular-nums">
                      {formatMoney(src.amount, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeIncomeSource(src.id)}
                      aria-label={`Remove ${src.name}`}
                      className="min-h-[34px] min-w-[34px] rounded-lg text-ink-muted hover:text-crimson-brand inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="pt-3 border-t border-line space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-2">
                <input
                  type="text"
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                  placeholder="Source (e.g. Tutoring)"
                  className="min-h-[40px] px-3 rounded-xl bg-canvas border border-line text-sm text-ink"
                />
                <input
                  type="number"
                  min={1}
                  value={newSourceAmount}
                  onChange={(e) => setNewSourceAmount(e.target.value)}
                  placeholder="Amount"
                  className="min-h-[40px] px-3 rounded-xl bg-canvas border border-line text-sm text-ink tabular-nums"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  aria-label="Income frequency"
                  value={newSourceFreq}
                  onChange={(e) => setNewSourceFreq(e.target.value as 'monthly' | 'irregular')}
                  className="min-h-[38px] min-w-0 flex-1 sm:flex-none px-3 rounded-xl bg-canvas border border-line text-xs text-ink"
                >
                  <option value="monthly">Regular monthly</option>
                  <option value="irregular">Irregular / freelance</option>
                </select>
                <button
                  type="button"
                  onClick={addIncomeSource}
                  className="min-h-[38px] px-4 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add source</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Per-transaction income split breakdown */}
      {monthlyIncomeTxs.length > 0 && (
        <section className="rounded-2xl bg-surface border border-line p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-line">
            <div>
              <h2 className="text-base font-semibold text-ink">Income transaction breakdown</h2>
              <p className="text-xs text-ink-muted">
                Every income logged this month automatically follows your custom percentage split.
              </p>
            </div>
            <span className="text-xs font-semibold text-emerald-brand tabular-nums">
              {formatMoney(finances.txMonthlyIncome, currency)} total logged
            </span>
          </div>

          <div className="divide-y divide-line">
            {monthlyIncomeTxs.map((tx) => {
              const split = computeAllocationSplitForTransaction(tx, budget);
              const isCustom = hasCustomTransactionSplit(tx);
              const noSplitTarget = tx.targetAccount ?? 'personal';
              const sPct = tx.skipAllocation
                ? noSplitTarget === 'savings' ? 100 : 0
                : isCustom ? Math.max(0, tx.customSavingsPct ?? 0) : splitPcts.savingsPct;
              const pPct = tx.skipAllocation
                ? noSplitTarget === 'personal' ? 100 : 0
                : isCustom ? Math.max(0, tx.customPersonalPct ?? 0) : splitPcts.personalPct;
              const ePct = tx.skipAllocation
                ? noSplitTarget === 'emergency' ? 100 : 0
                : isCustom ? Math.max(0, tx.customEmergencyPct ?? 0) : splitPcts.emergencyPct;
              const noSplitLabel =
                noSplitTarget === 'savings'
                  ? 'Total savings account'
                  : noSplitTarget === 'emergency'
                    ? 'Emergency funds'
                    : 'Personal spending';
              return (
                <div key={tx.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{tx.description}</p>
                      <p className="text-xs text-ink-muted">
                        {formatShortDate(tx.date)} · {tx.category} · {tx.incomeFrequency === 'monthly' ? 'Monthly income' : 'One-time income'}
                        {tx.skipAllocation ? ` · No split (${noSplitLabel})` : isCustom ? ' · Custom split' : ''}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-emerald-brand tabular-nums shrink-0">
                      +{formatMoney(tx.amount, currency)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="rounded-xl bg-canvas border border-line px-3 py-2">
                      <p className="text-ink-muted">Total savings account ({sPct}%)</p>
                      <p className="font-semibold text-emerald-brand tabular-nums mt-0.5">
                        {formatMoney(split.savings, currency)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-canvas border border-line px-3 py-2">
                      <p className="text-ink-muted">Personal spending ({pPct}%)</p>
                      <p className="font-semibold text-ink tabular-nums mt-0.5">
                        {formatMoney(split.personal, currency)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-canvas border border-line px-3 py-2">
                      <p className="text-ink-muted">Emergency funds ({ePct}%)</p>
                      <p className="font-semibold text-ink tabular-nums mt-0.5">
                        {formatMoney(split.emergency, currency)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
