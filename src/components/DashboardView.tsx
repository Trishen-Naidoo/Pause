import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Flame,
  Trophy,
  Plus,
  Loader2,
  ShieldCheck,
  Sparkles,
  Check,
  PiggyBank,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import type {
  AIInsight,
  FinancialSnapshotPayload,
  PauseState,
  SectionId,
} from '../types.ts';
import {
  computeGoalSchedule,
  formatMoney,
  formatShortDate,
  getEffectiveSplitPcts,
  type ComputedFinances,
} from '../utils/finance.ts';

interface DashboardViewProps {
  state: PauseState;
  finances: ComputedFinances;
  snapshot: FinancialSnapshotPayload;
  onNavigate: (section: SectionId) => void;
  onOpenAddTx: () => void;
  onSweepUnused: () => void;
  onRevertSweep: () => void;
  onToggleChallenge: (id: string) => void;
  onSaveInsights: (insights: AIInsight[]) => void;
  onQuickSetup: (startingBalance: number, startingSavings: number, monthlyIncome: number) => void;
}

export function DashboardView({
  state,
  finances,
  snapshot,
  onNavigate,
  onOpenAddTx,
  onSweepUnused,
  onRevertSweep,
  onToggleChallenge,
  onSaveInsights,
  onQuickSetup,
}: DashboardViewProps) {
  const [insights, setInsights] = useState<AIInsight[]>(state.savedInsights);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [setupBalance, setSetupBalance] = useState('');
  const [setupSavings, setSetupSavings] = useState('');
  const [setupIncome, setSetupIncome] = useState('');
  const cur = state.currency;
  const splitPcts = getEffectiveSplitPcts(state.budget);
  const needsSetup =
    state.budget.startingBalance === 0 &&
    (state.budget.startingSavings || 0) === 0 &&
    finances.plannedIncome === 0 &&
    state.transactions.length === 0;

  async function fetchInsights() {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Could not load AI insights.');
      }
      const list = Array.isArray(data.insights) ? (data.insights as AIInsight[]) : [];
      setInsights(list);
      onSaveInsights(list);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : 'Unable to reach AI insights right now.');
    } finally {
      setInsightsLoading(false);
    }
  }

  useEffect(() => {
    if (state.savedInsights.length === 0 && finances.monthTransactions.length > 0 && !insightsLoading && !insightsError) {
      void fetchInsights();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recentTxs = [...state.transactions]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 5);

  const dailyPctUsed =
    finances.dailyAllowance > 0
      ? Math.min(100, Math.round((finances.spentToday / finances.dailyAllowance) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Quick setup card for brand-new accounts */}
      {needsSetup && (
        <section className="rounded-2xl bg-surface border border-emerald-brand/35 p-6 space-y-4">
          <div>
            <h1 className="font-display text-xl font-bold text-ink">
              Welcome to PAUSE — enter your numbers
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Add your current balance and monthly income to calculate your daily spending allowance, then log your real income and expenses.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const b = Math.max(0, Number(setupBalance) || 0);
              const sav = Math.max(0, Number(setupSavings) || 0);
              const inc = Math.max(0, Number(setupIncome) || 0);
              onQuickSetup(b, sav, inc);
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end"
          >
            <div>
              <label htmlFor="setup-bal" className="block text-xs font-medium text-ink-secondary mb-1.5">
                Spending account ({cur})
              </label>
              <input
                id="setup-bal"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={setupBalance}
                onChange={(e) => setSetupBalance(e.target.value)}
                placeholder="e.g. 12000"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="setup-sav" className="block text-xs font-medium text-ink-secondary mb-1.5">
                Savings account ({cur})
              </label>
              <input
                id="setup-sav"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={setupSavings}
                onChange={(e) => setSetupSavings(e.target.value)}
                placeholder="e.g. 25000"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="setup-inc" className="block text-xs font-medium text-ink-secondary mb-1.5">
                Monthly income ({cur})
              </label>
              <input
                id="setup-inc"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={setupIncome}
                onChange={(e) => setSetupIncome(e.target.value)}
                placeholder="e.g. 15000"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              Save numbers
            </button>
          </form>
        </section>
      )}

      {/* Top KPI Grid: 3 bucket balance cards + 3 monthly flow cards */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Savings balance card */}
          <button
            type="button"
            onClick={() => onNavigate('goals')}
            className="text-left rounded-2xl bg-emerald-soft border border-emerald-brand/30 hover:border-emerald-brand/60 p-5 sm:p-6 flex flex-col justify-between min-h-[132px] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-emerald-text">Savings balance</p>
              <PiggyBank className="w-4 h-4 text-emerald-brand shrink-0" />
            </div>
            <div className="mt-3">
              <p className="font-display text-2xl sm:text-[1.75rem] font-bold text-emerald-text tracking-tight tabular-nums">
                {formatMoney(finances.savingsBalance, cur)}
              </p>
              <p className="mt-1 text-xs text-emerald-text/80 tabular-nums">
                {state.budget.startingSavings > 0
                  ? `${splitPcts.savingsPct}% of income + ${formatMoney(state.budget.startingSavings, cur)} past`
                  : `${splitPcts.savingsPct}% of income · View goals →`}
              </p>
            </div>
          </button>

          {/* Personal spending balance card */}
          <div className="rounded-2xl bg-navy-900 text-white p-5 sm:p-6 flex flex-col justify-between min-h-[132px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-slate-300">Personal spending balance</p>
              <Wallet className="w-4 h-4 text-blue-400 shrink-0" />
            </div>
            <div className="mt-3">
              <p
                className={`font-display text-2xl sm:text-[1.75rem] font-bold tracking-tight tabular-nums ${
                  finances.personalBalance < 0 ? 'text-red-400' : 'text-white'
                }`}
              >
                {formatMoney(finances.personalBalance, cur)}
              </p>
              <p className="mt-1 text-xs text-slate-400 tabular-nums">
                {splitPcts.personalPct}% of income minus expenses
              </p>
            </div>
          </div>

          {/* Emergency fund balance card */}
          <button
            type="button"
            onClick={() => onNavigate('budget')}
            className="text-left rounded-2xl bg-amber-soft border border-amber-brand/30 hover:border-amber-brand/60 p-5 sm:p-6 flex flex-col justify-between min-h-[132px] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-amber-text">Emergency fund balance</p>
              <ShieldCheck className="w-4 h-4 text-amber-brand shrink-0" />
            </div>
            <div className="mt-3">
              <p className="font-display text-2xl sm:text-[1.75rem] font-bold text-amber-text tracking-tight tabular-nums">
                {formatMoney(finances.emergencyBalance, cur)}
              </p>
              <p className="mt-1 text-xs text-amber-text/80 tabular-nums">
                {splitPcts.emergencyPct}% of income reserved →
              </p>
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-surface border border-line p-5 flex flex-col justify-between min-h-[120px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-ink-secondary">Monthly income (Total Income)</p>
              <ArrowUpRight className="w-4 h-4 text-emerald-brand shrink-0" />
            </div>
            <div className="mt-3">
              <p className="font-display text-2xl font-bold text-ink tracking-tight tabular-nums">
                {formatMoney(finances.monthlyIncome, cur)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">Current month</p>
            </div>
          </div>

          <div className="rounded-2xl bg-surface border border-line p-5 flex flex-col justify-between min-h-[120px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-ink-secondary">Monthly expenses</p>
              <ArrowDownRight className="w-4 h-4 text-crimson-brand shrink-0" />
            </div>
            <div className="mt-3">
              <p className="font-display text-2xl font-bold text-ink tracking-tight tabular-nums">
                {formatMoney(finances.monthlyExpenses, cur)}
              </p>
              <p className="mt-1 text-xs text-ink-muted tabular-nums">
                {finances.overBudgetWarnings.length > 0
                  ? `${finances.overBudgetWarnings.length} budget alert`
                  : finances.monthlySubscriptionsTotal > 0
                    ? `Incl. ${formatMoney(finances.monthlySubscriptionsTotal, cur)} subscriptions`
                    : 'Within planned limits'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Daily Allowance + AI Financial Insight Card */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.35fr] gap-5 items-stretch">
        {/* Daily Spending Allowance */}
        <section className="rounded-2xl bg-surface border border-line p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-ink">Daily spending allowance</h2>
                <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                  {finances.daysRemaining} days remaining this month
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('budget')}
                className="text-xs font-medium text-emerald-brand hover:text-emerald-hover whitespace-nowrap cursor-pointer"
              >
                Adjust plan
              </button>
            </div>

            <div className="mt-5 flex items-baseline gap-2.5">
              <span
                className={`font-display text-4xl font-bold tracking-tight tabular-nums ${
                  finances.remainingDailyAllowance < 0 ? 'text-crimson-brand' : 'text-ink'
                }`}
              >
                {formatMoney(finances.remainingDailyAllowance, cur)}
              </span>
              <span className="text-sm text-ink-muted">left today</span>
            </div>

            <div className="mt-4 h-2.5 w-full rounded-full bg-surface-muted overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  finances.remainingDailyAllowance < 0 ? 'bg-crimson-brand' : 'bg-emerald-brand'
                }`}
                style={{ width: `${dailyPctUsed}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 text-center pt-4 border-t border-line">
              <div>
                <p className="text-xs text-ink-muted">Today’s limit</p>
                <p className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
                  {formatMoney(finances.dailyAllowance, cur)}
                </p>
              </div>
              <div className="border-x border-line px-1">
                <p className="text-xs text-ink-muted">Spent today</p>
                <p className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
                  {formatMoney(finances.spentToday, cur)}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">Saved pauses</p>
                <p className="mt-0.5 text-sm font-semibold text-emerald-brand tabular-nums">
                  {formatMoney(state.gamification.skippedSavingsTotal, cur)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('buy')}
              className="min-h-[40px] px-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Before You Buy
            </button>
            {(finances.remainingDailyAllowance > 0 || state.budget.sweptToSavings > 0) && (
              <div className="flex flex-wrap items-center gap-2">
                {finances.remainingDailyAllowance > 0 && (
                  <button
                    type="button"
                    onClick={onSweepUnused}
                    className="min-h-[40px] px-3 rounded-xl bg-emerald-soft hover:bg-emerald-100 text-emerald-text text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Sweep unused to savings
                  </button>
                )}
                {state.budget.sweptToSavings > 0 && (
                  <button
                    type="button"
                    onClick={onRevertSweep}
                    title={`Revert swept allowance (${formatMoney(state.budget.sweptToSavings, cur)} swept)`}
                    aria-label="Revert swept savings back to available balance"
                    className="min-h-[40px] px-3 rounded-xl border border-line hover:bg-surface-muted text-ink-secondary text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Revert</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* AI Financial Insights Card */}
        <section className="rounded-2xl bg-surface border border-line p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-line">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-soft text-emerald-brand flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-ink">AI Financial Insights</h2>
                <p className="text-xs text-ink-muted">
                  Personalised analysis of your real spending and goals
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void fetchInsights()}
              disabled={insightsLoading}
              className="min-h-[38px] px-3 rounded-lg border border-line hover:bg-surface-muted text-xs font-medium text-ink-secondary inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {insightsLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Refresh</span>
            </button>
          </div>

          <div className="mt-4 flex-1 flex flex-col justify-center">
            {insightsLoading && insights.length === 0 ? (
              <div className="space-y-3 py-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-surface-muted animate-pulse" />
                ))}
              </div>
            ) : insightsError && insights.length === 0 ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-sm text-ink-secondary">{insightsError}</p>
                <button
                  type="button"
                  onClick={() => void fetchInsights()}
                  className="min-h-[40px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-medium cursor-pointer"
                >
                  Retry analysis
                </button>
              </div>
            ) : insights.length === 0 ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-sm text-ink-secondary">
                  Tap refresh to analyse your income, expenses, and goals with Sarvam AI.
                </p>
                <button
                  type="button"
                  onClick={() => void fetchInsights()}
                  className="min-h-[40px] px-4 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-medium cursor-pointer"
                >
                  Generate insights
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {insights.map((ins, idx) => (
                  <li key={idx} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-2 text-xs mb-1">
                      <span
                        className={`font-semibold ${
                          ins.tone === 'positive'
                            ? 'text-emerald-text'
                            : ins.tone === 'caution'
                              ? 'text-amber-text'
                              : 'text-navy-700'
                        }`}
                      >
                        {ins.tone === 'positive'
                          ? 'Progress'
                          : ins.tone === 'caution'
                            ? 'Watch'
                            : 'Recommendation'}
                      </span>
                      <span className="text-ink-muted" aria-hidden="true">·</span>
                      <span className="font-semibold text-ink">{ins.title}</span>
                    </div>
                    <p className="text-sm text-ink-secondary leading-snug">{ins.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-line flex items-center justify-between">
            <span className="text-xs text-ink-muted">
              Ask follow-up questions with your real data
            </span>
            <button
              type="button"
              onClick={() => onNavigate('coach')}
              className="text-xs font-semibold text-emerald-brand hover:text-emerald-hover whitespace-nowrap cursor-pointer"
            >
              Open AI Coach →
            </button>
          </div>
        </section>
      </div>

      {/* Row 3: Monthly Spending Chart + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5 items-stretch">
        <section className="rounded-2xl bg-surface border border-line p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-ink">Income vs Expenses</h2>
              <p className="text-xs text-ink-muted">Monthly comparison in {cur}</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-brand" aria-hidden="true" />
                Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[var(--color-bar-expense)]" aria-hidden="true" />
                Expenses
              </span>
            </div>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={finances.monthlyChartData} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-line)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--color-ink-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: 'var(--color-ink-muted)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatMoney(Number(v), cur, { compact: true })}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => formatMoney(Number(value), cur)}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid var(--color-line)',
                    backgroundColor: 'var(--color-surface)',
                    color: 'var(--color-ink)',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.16)',
                    fontSize: '13px',
                  }}
                />
                <Bar dataKey="income" name="Income" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={40} />
                <Bar dataKey="expenses" name="Expenses" fill="var(--color-bar-expense)" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Top Spending Categories */}
        <section className="rounded-2xl bg-surface border border-line p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-ink">Top categories</h2>
              <p className="text-xs text-ink-muted">This month’s spending mix</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-emerald-brand hover:text-emerald-hover cursor-pointer"
            >
              View all
            </button>
          </div>

          {finances.categoryTotals.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-muted">No expenses logged this month yet.</p>
          ) : (
            <ul className="space-y-4">
              {finances.categoryTotals.slice(0, 5).map((cat) => {
                const share =
                  finances.monthlyExpenses > 0
                    ? Math.round((cat.amount / finances.monthlyExpenses) * 100)
                    : 0;
                return (
                  <li key={cat.category}>
                    <div className="flex items-baseline justify-between text-sm mb-1.5">
                      <span className="font-medium text-ink">{cat.category}</span>
                      <span className="tabular-nums text-ink-secondary">
                        <strong className="text-ink font-semibold">{formatMoney(cat.amount, cur)}</strong>
                        <span className="ml-1.5 text-xs text-ink-muted">{share}%</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-navy-900"
                        style={{ width: `${Math.max(4, share)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Row 4: Goals + Recent Transactions + Gamification */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* Savings Goals Preview */}
        <section className="rounded-2xl bg-surface border border-line p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-base font-semibold text-ink">Savings goals</h2>
            <button
              type="button"
              onClick={() => onNavigate('goals')}
              className="text-xs font-medium text-emerald-brand hover:text-emerald-hover cursor-pointer"
            >
              Manage →
            </button>
          </div>
          {state.goals.length === 0 ? (
            <p className="py-8 text-sm text-ink-muted text-center">No goals created yet.</p>
          ) : (
            <ul className="space-y-4">
              {state.goals.slice(0, 3).map((g) => {
                const sched = computeGoalSchedule(g);
                return (
                  <li key={g.id}>
                    <div className="flex items-baseline justify-between text-sm mb-1">
                      <span className="font-medium text-ink truncate pr-2">{g.name}</span>
                      <span className="text-xs font-semibold text-emerald-text tabular-nums">
                        {sched.pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-brand transition-all duration-300"
                        style={{ width: `${sched.pct}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted tabular-nums">
                      {formatMoney(g.currentAmount, cur)} of {formatMoney(g.targetAmount, cur)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent Transactions */}
        <section className="rounded-2xl bg-surface border border-line p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-base font-semibold text-ink">Recent transactions</h2>
            <button
              type="button"
              onClick={onOpenAddTx}
              className="min-h-[32px] px-2.5 rounded-lg bg-surface-muted hover:bg-line text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
          {recentTxs.length === 0 ? (
            <p className="py-8 text-sm text-ink-muted text-center">Add your first transaction to begin.</p>
          ) : (
            <ul className="divide-y divide-line">
              {recentTxs.map((tx) => (
                <li key={tx.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{tx.description}</p>
                    <p className="text-xs text-ink-muted">
                      {tx.category}
                      <span className="mx-1" aria-hidden="true">·</span>
                      {formatShortDate(tx.date)}
                    </p>
                  </div>
                  <span
                    className={`text-sm font-semibold tabular-nums shrink-0 ${
                      tx.type === 'income' ? 'text-emerald-brand' : 'text-ink'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}{formatMoney(tx.amount, cur)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Gamification Card */}
        <section className="rounded-2xl bg-surface border border-line p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-semibold text-ink">Savings momentum</h2>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-text tabular-nums">
                <Trophy className="w-3.5 h-3.5" />
                Score {finances.monthlySavingsScore}/100
              </span>
            </div>

            <div className="flex items-center gap-3 pb-4 border-b border-line">
              <div className="w-10 h-10 rounded-xl bg-amber-soft text-amber-brand flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <p className="text-lg font-bold text-ink tabular-nums leading-tight">
                  {state.gamification.streakDays}-day streak
                </p>
                <p className="text-xs text-ink-muted">
                  {finances.earnedBadges.filter((b) => b.earned).length} of {finances.earnedBadges.length} badges earned
                </p>
              </div>
            </div>

            <ul className="mt-4 space-y-2.5">
              {state.gamification.challenges.slice(0, 3).map((ch) => (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => onToggleChallenge(ch.id)}
                    className="w-full flex items-start gap-2.5 text-left group cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        ch.completed
                          ? 'bg-emerald-brand border-emerald-brand text-white'
                          : 'border-slate-300 group-hover:border-emerald-brand'
                      }`}
                    >
                      {ch.completed && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-sm font-medium leading-tight ${
                          ch.completed ? 'line-through text-ink-muted' : 'text-ink'
                        }`}
                      >
                        {ch.title}
                      </span>
                      <span className="text-xs text-ink-muted">{ch.rewardLabel}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
