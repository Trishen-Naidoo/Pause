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
import type { AppLanguageCode } from '../../shared/languages.ts';
import { getUiCopy } from '../../shared/i18n.ts';
import type {
  AIInsight,
  AiProviderSource,
  AllowanceMode,
  BudgetPlan,
  CoachAction,
  CoachChatThread,
  DebitAccount,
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
import { formatProviderAttribution, postApi } from '../utils/api.ts';
import { QuickCoachCard } from './QuickCoachCard.tsx';

interface DashboardViewProps {
  state: PauseState;
  finances: ComputedFinances;
  snapshot: FinancialSnapshotPayload;
  language?: AppLanguageCode;
  demoMode?: boolean;
  onNavigate: (section: SectionId) => void;
  onOpenAddTx: () => void;
  onSweepUnused: (amount?: number) => void;
  onRevertSweep: (amount?: number) => void;
  onChangeBudget: (budget: BudgetPlan) => void;
  onToggleChallenge: (id: string) => void;
  onSaveInsights: (insights: AIInsight[]) => void;
  onQuickSetup: (options: {
    startingBalance: number;
    startingSavings: number;
    monthlyIncome: number;
    splitMonthlyIncome: boolean;
    savingsPct?: number;
    personalPct?: number;
    emergencyPct?: number;
  }) => void;
  onExecuteCoachAction: (action: CoachAction) => CoachAction | null;
  onUndoCoachAction: (action: CoachAction) => boolean;
  onSwitchCoachTxAccount: (action: CoachAction, account: DebitAccount) => CoachAction | null;
  onSwitchCoachIncomeMode?: (action: CoachAction, mode: 'split' | DebitAccount) => CoachAction | null;
  onOpenCoachWithThread: (thread: CoachChatThread) => void;
}

export function DashboardView({
  state,
  finances,
  snapshot,
  language = 'en-IN',
  demoMode = false,
  onNavigate,
  onOpenAddTx,
  onSweepUnused,
  onRevertSweep,
  onChangeBudget,
  onToggleChallenge,
  onSaveInsights,
  onQuickSetup,
  onExecuteCoachAction,
  onUndoCoachAction,
  onSwitchCoachTxAccount,
  onSwitchCoachIncomeMode,
  onOpenCoachWithThread,
}: DashboardViewProps) {
  const [insights, setInsights] = useState<AIInsight[]>(state.savedInsights);
  const d = getUiCopy(language).dashboard;
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [insightsSource, setInsightsSource] = useState<AiProviderSource | undefined>(undefined);
  const [insightsModel, setInsightsModel] = useState<string | undefined>(undefined);
  const [setupBalance, setSetupBalance] = useState('');
  const [setupSavings, setSetupSavings] = useState('');
  const [setupIncome, setSetupIncome] = useState('');
  const cur = state.currency;
  const splitPcts = getEffectiveSplitPcts(state.budget);
  const [setupSplitMode, setSetupSplitMode] = useState<'none' | 'split'>('none');
  const [setupSavingsPct, setSetupSavingsPct] = useState(String(splitPcts.savingsPct));
  const [setupPersonalPct, setSetupPersonalPct] = useState(String(splitPcts.personalPct));
  const [setupEmergencyPct, setSetupEmergencyPct] = useState(String(splitPcts.emergencyPct));
  const [setupError, setSetupError] = useState<string | null>(null);

  // Allowance pacing editor state
  const [showAllowanceEditor, setShowAllowanceEditor] = useState(false);
  const [draftAllowanceMode, setDraftAllowanceMode] = useState<AllowanceMode>(finances.allowanceMode);
  const [draftAllowanceAmount, setDraftAllowanceAmount] = useState('');

  // Sweep / revert inline transfer state
  const [sweepPanel, setSweepPanel] = useState<'sweep' | 'revert' | null>(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferError, setTransferError] = useState<string | null>(null);

  const needsSetup =
    state.budget.startingBalance === 0 &&
    (state.budget.startingSavings || 0) === 0 &&
    (state.budget.startingEmergency || 0) === 0 &&
    finances.plannedIncome === 0 &&
    state.transactions.length === 0;

  function openAllowanceEditor() {
    if (showAllowanceEditor) {
      setShowAllowanceEditor(false);
      return;
    }
    const mode = finances.allowanceMode;
    setDraftAllowanceMode(mode);
    if (mode === 'weekly') {
      setDraftAllowanceAmount(String(finances.weeklyAllowance));
    } else if (mode === 'daily') {
      setDraftAllowanceAmount(String(finances.dailyAllowance));
    } else {
      setDraftAllowanceAmount(String(finances.autoWeeklyAllowance));
    }
    setSweepPanel(null);
    setShowAllowanceEditor(true);
  }

  function saveAllowanceSettings() {
    if (draftAllowanceMode === 'auto') {
      onChangeBudget({
        ...state.budget,
        allowanceMode: 'auto',
        customAllowanceAmount: 0,
      });
      setShowAllowanceEditor(false);
      return;
    }
    const parsed = Math.max(0, Math.round(Number(draftAllowanceAmount) || 0));
    if (parsed <= 0) {
      onChangeBudget({
        ...state.budget,
        allowanceMode: 'auto',
        customAllowanceAmount: 0,
      });
    } else {
      onChangeBudget({
        ...state.budget,
        allowanceMode: draftAllowanceMode,
        customAllowanceAmount: parsed,
      });
    }
    setShowAllowanceEditor(false);
  }

  function openSweepPanel(tab: 'sweep' | 'revert') {
    if (sweepPanel === tab) {
      setSweepPanel(null);
      setTransferError(null);
      return;
    }
    setShowAllowanceEditor(false);
    setTransferError(null);
    setSweepPanel(tab);
    if (tab === 'sweep') {
      const def =
        finances.remainingDailyAllowance > 0
          ? Math.min(Math.round(finances.personalBalance), Math.round(finances.remainingDailyAllowance))
          : '';
      setTransferAmount(def ? String(def) : '');
    } else {
      setTransferAmount(
        state.budget.sweptToSavings > 0 ? String(Math.round(state.budget.sweptToSavings)) : ''
      );
    }
  }

  async function fetchInsights() {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const data = await postApi<{
        insights?: unknown;
        source?: AiProviderSource;
        model?: string;
      }>('/api/insights', { snapshot, language, demoMode });
      const list = Array.isArray(data.insights) ? (data.insights as AIInsight[]) : [];
      setInsights(list);
      setInsightsSource(data.source);
      setInsightsModel(data.model);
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
              if (setupSplitMode === 'split') {
                const sPct = Math.round(Number(setupSavingsPct) || 0);
                const pPct = Math.round(Number(setupPersonalPct) || 0);
                const ePct = Math.round(Number(setupEmergencyPct) || 0);
                if (sPct < 0 || pPct < 0 || ePct < 0 || sPct > 100 || pPct > 100 || ePct > 100) {
                  setSetupError('Split percentages must be between 0 and 100.');
                  return;
                }
                if (sPct + pPct + ePct !== 100) {
                  setSetupError(`Split percentages must total 100% (currently ${sPct + pPct + ePct}%).`);
                  return;
                }
                setSetupError(null);
                onQuickSetup({
                  startingBalance: b,
                  startingSavings: sav,
                  monthlyIncome: inc,
                  splitMonthlyIncome: true,
                  savingsPct: sPct,
                  personalPct: pPct,
                  emergencyPct: ePct,
                });
                return;
              }

              setSetupError(null);
              onQuickSetup({
                startingBalance: b,
                startingSavings: sav,
                monthlyIncome: inc,
                splitMonthlyIncome: false,
              });
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                  Total savings account ({cur})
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
                  Fixed monthly income ({cur})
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
            </div>

            {(() => {
              const incNum = Math.max(0, Number(setupIncome) || 0);
              const sPct = Math.max(0, Math.round(Number(setupSavingsPct) || 0));
              const pPct = Math.max(0, Math.round(Number(setupPersonalPct) || 0));
              const ePct = Math.max(0, Math.round(Number(setupEmergencyPct) || 0));
              const totalSetupPct = sPct + pPct + ePct;

              return (
                <div className="rounded-xl bg-canvas/70 border border-line p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-ink">
                        Do you want to break down your monthly income?
                      </p>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        {setupSplitMode === 'none'
                          ? 'Saves your monthly income in Monthly income without breaking it down yet.'
                          : 'Your percentages will also be saved in Budget Planner for future breakdowns.'}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSetupSplitMode('none');
                          setSetupError(null);
                        }}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          setupSplitMode === 'none'
                            ? 'bg-surface text-ink shadow-sm'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        No split
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetupSplitMode('split');
                          setSetupError(null);
                        }}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          setupSplitMode === 'split'
                            ? 'bg-surface text-ink shadow-sm'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                      >
                        Split
                      </button>
                    </div>
                  </div>

                  {setupSplitMode === 'split' && (
                    <div className="space-y-2.5 pt-2 border-t border-line">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label htmlFor="setup-pct-sav" className="block text-[11px] font-medium text-ink-secondary mb-1">
                            Savings (%)
                          </label>
                          <input
                            id="setup-pct-sav"
                            type="number"
                            min={0}
                            max={100}
                            value={setupSavingsPct}
                            onChange={(e) => {
                              setSetupSavingsPct(e.target.value);
                              setSetupError(null);
                            }}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-surface border border-line text-sm tabular-nums"
                          />
                          {incNum > 0 && (
                            <p className="mt-1 text-[11px] text-emerald-text tabular-nums">
                              {formatMoney(Math.round((incNum * sPct) / 100), cur)}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="setup-pct-per" className="block text-[11px] font-medium text-ink-secondary mb-1">
                            Personal spending (%)
                          </label>
                          <input
                            id="setup-pct-per"
                            type="number"
                            min={0}
                            max={100}
                            value={setupPersonalPct}
                            onChange={(e) => {
                              setSetupPersonalPct(e.target.value);
                              setSetupError(null);
                            }}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-surface border border-line text-sm tabular-nums"
                          />
                          {incNum > 0 && (
                            <p className="mt-1 text-[11px] text-ink-secondary tabular-nums">
                              {formatMoney(Math.round((incNum * pPct) / 100), cur)}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="setup-pct-em" className="block text-[11px] font-medium text-ink-secondary mb-1">
                            Emergency funds (%)
                          </label>
                          <input
                            id="setup-pct-em"
                            type="number"
                            min={0}
                            max={100}
                            value={setupEmergencyPct}
                            onChange={(e) => {
                              setSetupEmergencyPct(e.target.value);
                              setSetupError(null);
                            }}
                            className="w-full min-h-[38px] px-3 rounded-lg bg-surface border border-line text-sm tabular-nums"
                          />
                          {incNum > 0 && (
                            <p className="mt-1 text-[11px] text-amber-text tabular-nums">
                              {formatMoney(Math.round((incNum * ePct) / 100), cur)}
                            </p>
                          )}
                        </div>
                      </div>
                      <p
                        className={`text-xs font-semibold tabular-nums ${
                          totalSetupPct === 100 ? 'text-emerald-text' : 'text-amber-text'
                        }`}
                      >
                        Total: {totalSetupPct}% {totalSetupPct === 100 ? '(Balanced)' : '(Adjust to 100%)'}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}

            {setupError && (
              <p role="alert" className="text-sm text-crimson-brand font-medium">
                {setupError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[44px] px-6 rounded-xl bg-emerald-brand hover:bg-emerald-hover text-white text-sm font-medium whitespace-nowrap cursor-pointer"
              >
                Save numbers
              </button>
            </div>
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
              <p className="text-sm font-medium text-emerald-text">{d.savingsBalance}</p>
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
              <p className="text-sm text-slate-300">{d.personalBalance}</p>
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
                {state.budget.startingBalance > 0
                  ? `${splitPcts.personalPct}% of income + ${formatMoney(state.budget.startingBalance, cur)} past`
                  : `${splitPcts.personalPct}% of income minus expenses`}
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
              <p className="text-sm font-medium text-amber-text">{d.emergencyBalance}</p>
              <ShieldCheck className="w-4 h-4 text-amber-brand shrink-0" />
            </div>
            <div className="mt-3">
              <p className="font-display text-2xl sm:text-[1.75rem] font-bold text-amber-text tracking-tight tabular-nums">
                {formatMoney(finances.emergencyBalance, cur)}
              </p>
              <p className="mt-1 text-xs text-amber-text/80 tabular-nums">
                {(state.budget.startingEmergency ?? 0) > 0
                  ? `${splitPcts.emergencyPct}% of income + ${formatMoney(state.budget.startingEmergency ?? 0, cur)} past`
                  : `${splitPcts.emergencyPct}% of income reserved →`}
              </p>
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-surface border border-line p-5 flex flex-col justify-between min-h-[120px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-ink-secondary">{d.monthlyIncome}</p>
              <ArrowUpRight className="w-4 h-4 text-emerald-brand shrink-0" />
            </div>
            <div className="mt-3">
              <p className="font-display text-2xl font-bold text-ink tracking-tight tabular-nums">
                {formatMoney(finances.monthlyIncome, cur)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">Fixed recurring income</p>
            </div>
          </div>

          <div className="rounded-2xl bg-surface border border-line p-5 flex flex-col justify-between min-h-[120px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-ink-secondary">{d.monthlyExpenses}</p>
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

      {/* Inline Quick AI Coach: log/edit transactions right from the dashboard */}
      <QuickCoachCard
        snapshot={snapshot}
        language={language}
        demoMode={demoMode}
        onExecuteAction={onExecuteCoachAction}
        onUndoAction={onUndoCoachAction}
        onSwitchTxAccount={onSwitchCoachTxAccount}
        onSwitchIncomeMode={onSwitchCoachIncomeMode}
        onContinueInFullChat={onOpenCoachWithThread}
      />

      {/* Row 2: Daily Allowance + AI Financial Insight Card */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.35fr] gap-5 items-stretch">
        {/* Daily Spending Allowance */}
        <section className="rounded-2xl bg-surface border border-line p-4 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-ink">{d.dailyAllowance}</h2>
                <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                  {finances.allowanceMode === 'weekly'
                    ? `${formatMoney(finances.weeklyAllowance, cur)}/week ÷ 7 days (Custom weekly)`
                    : finances.allowanceMode === 'daily'
                      ? `${formatMoney(finances.dailyAllowance, cur)}/day · ${formatMoney(finances.weeklyAllowance, cur)}/week (Custom daily)`
                      : `${formatMoney(finances.weeklyAllowance, cur)}/week ÷ 7 days (Personal balance ÷ 4 ÷ 7)`}
                </p>
              </div>
              <button
                type="button"
                onClick={openAllowanceEditor}
                className="text-xs font-medium text-emerald-brand hover:text-emerald-hover whitespace-nowrap cursor-pointer"
              >
                {showAllowanceEditor ? 'Close' : 'Customize'}
              </button>
            </div>

            {showAllowanceEditor && (
              <div className="mt-4 rounded-xl bg-canvas border border-line p-3.5 space-y-3">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-muted">
                  {([
                    { id: 'auto', label: 'Auto' },
                    { id: 'weekly', label: 'Per week' },
                    { id: 'daily', label: 'Per day' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setDraftAllowanceMode(opt.id);
                        if (opt.id === 'weekly') {
                          setDraftAllowanceAmount(String(finances.weeklyAllowance || finances.autoWeeklyAllowance));
                        } else if (opt.id === 'daily') {
                          setDraftAllowanceAmount(String(finances.dailyAllowance || finances.autoDailyAllowance));
                        }
                      }}
                      className={`min-h-[32px] px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        draftAllowanceMode === opt.id
                          ? 'bg-surface text-ink shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {draftAllowanceMode === 'auto' ? (
                  <p className="text-xs text-ink-secondary tabular-nums">
                    Uses your personal balance ÷ 4 ÷ 7:{' '}
                    <strong className="text-ink">{formatMoney(finances.autoWeeklyAllowance, cur)}/week</strong>{' '}
                    ({formatMoney(finances.autoDailyAllowance, cur)}/day).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <label htmlFor="custom-allowance-input" className="block text-[11px] font-medium text-ink-secondary">
                      {draftAllowanceMode === 'weekly'
                        ? `Weekly spending limit (${cur})`
                        : `Daily spending limit (${cur})`}
                    </label>
                    <input
                      id="custom-allowance-input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={draftAllowanceAmount}
                      onChange={(e) => setDraftAllowanceAmount(e.target.value)}
                      placeholder={
                        draftAllowanceMode === 'weekly'
                          ? String(finances.autoWeeklyAllowance)
                          : String(finances.autoDailyAllowance)
                      }
                      className="w-full min-h-[38px] px-3 rounded-lg bg-surface border border-line text-sm tabular-nums text-ink"
                    />
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      {draftAllowanceMode === 'weekly'
                        ? `Daily limit: ${formatMoney(Math.round((Number(draftAllowanceAmount) || 0) / 7), cur)}/day`
                        : `Weekly limit: ${formatMoney(Math.round((Number(draftAllowanceAmount) || 0) * 7), cur)}/week`}
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAllowanceEditor(false)}
                    className="min-h-[34px] px-3 rounded-lg border border-line hover:bg-surface-muted text-xs font-medium text-ink-secondary cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveAllowanceSettings}
                    className="min-h-[34px] px-3.5 rounded-lg bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-medium cursor-pointer"
                  >
                    Save limit
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span
                className={`font-display text-3xl sm:text-4xl font-bold tracking-tight tabular-nums ${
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

            <div className="mt-4 grid grid-cols-3 gap-1.5 sm:gap-3 text-center pt-4 border-t border-line">
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs text-ink-muted">Today’s limit</p>
                <p className="mt-0.5 text-xs sm:text-sm font-semibold text-ink tabular-nums break-words">
                  {formatMoney(finances.dailyAllowance, cur)}
                </p>
              </div>
              <div className="border-x border-line px-1 min-w-0">
                <p className="text-[10px] sm:text-xs text-ink-muted">Spent today</p>
                <p className="mt-0.5 text-xs sm:text-sm font-semibold text-ink tabular-nums break-words">
                  {formatMoney(finances.spentToday, cur)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs text-ink-muted">Saved pauses</p>
                <p className="mt-0.5 text-xs sm:text-sm font-semibold text-emerald-brand tabular-nums break-words">
                  {formatMoney(state.gamification.skippedSavingsTotal, cur)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-line space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('buy')}
                className="min-h-[40px] px-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Before You Buy
              </button>
              {(finances.personalBalance > 0 || state.budget.sweptToSavings > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  {finances.personalBalance > 0 && (
                    <button
                      type="button"
                      onClick={() => openSweepPanel('sweep')}
                      className="min-h-[40px] px-3 rounded-xl bg-emerald-soft hover:bg-emerald-100 text-emerald-text text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Sweep to savings
                    </button>
                  )}
                  {state.budget.sweptToSavings > 0 && (
                    <button
                      type="button"
                      onClick={() => openSweepPanel('revert')}
                      title={`Swept total: ${formatMoney(state.budget.sweptToSavings, cur)}`}
                      aria-label="Revert swept savings back to Personal spending"
                      className="min-h-[40px] px-3 rounded-xl border border-line hover:bg-surface-muted text-ink-secondary text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Revert ({formatMoney(state.budget.sweptToSavings, cur)})</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {sweepPanel && (
              <div className="rounded-xl bg-canvas border border-line p-3.5 space-y-3">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-muted">
                  <button
                    type="button"
                    disabled={finances.personalBalance <= 0}
                    onClick={() => {
                      setSweepPanel('sweep');
                      setTransferError(null);
                      const def =
                        finances.remainingDailyAllowance > 0
                          ? Math.min(Math.round(finances.personalBalance), Math.round(finances.remainingDailyAllowance))
                          : '';
                      setTransferAmount(def ? String(def) : '');
                    }}
                    className={`min-h-[32px] px-2 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      sweepPanel === 'sweep'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Sweep to savings
                  </button>
                  <button
                    type="button"
                    disabled={state.budget.sweptToSavings <= 0}
                    onClick={() => {
                      setSweepPanel('revert');
                      setTransferError(null);
                      setTransferAmount(
                        state.budget.sweptToSavings > 0 ? String(Math.round(state.budget.sweptToSavings)) : ''
                      );
                    }}
                    className={`min-h-[32px] px-2 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      sweepPanel === 'revert'
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Revert to personal
                  </button>
                </div>

                <p className="text-[11px] text-ink-muted tabular-nums">
                  {sweepPanel === 'sweep'
                    ? `Available in Personal spending: ${formatMoney(finances.personalBalance, cur)}`
                    : `Currently swept to Total savings account: ${formatMoney(state.budget.sweptToSavings, cur)}`}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={
                      sweepPanel === 'sweep'
                        ? Math.max(0, Math.round(finances.personalBalance))
                        : Math.max(0, Math.round(state.budget.sweptToSavings))
                    }
                    value={transferAmount}
                    onChange={(e) => {
                      setTransferAmount(e.target.value);
                      setTransferError(null);
                    }}
                    placeholder={`Amount (${cur})`}
                    aria-label={sweepPanel === 'sweep' ? 'Amount to sweep to savings' : 'Amount to revert to personal spending'}
                    className="flex-1 min-w-[120px] min-h-[38px] px-3 rounded-lg bg-surface border border-line text-sm tabular-nums text-ink"
                  />
                  {sweepPanel === 'sweep' && finances.remainingDailyAllowance > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTransferAmount(
                          String(
                            Math.min(
                              Math.round(finances.personalBalance),
                              Math.round(finances.remainingDailyAllowance)
                            )
                          )
                        );
                        setTransferError(null);
                      }}
                      className="min-h-[38px] px-2.5 rounded-lg border border-line hover:bg-surface-muted text-xs font-medium text-ink-secondary whitespace-nowrap cursor-pointer"
                    >
                      Unused today
                    </button>
                  )}
                </div>

                {transferError && (
                  <p role="alert" className="text-xs text-crimson-brand font-medium">
                    {transferError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSweepPanel(null);
                      setTransferError(null);
                    }}
                    className="min-h-[34px] px-3 rounded-lg border border-line hover:bg-surface-muted text-xs font-medium text-ink-secondary cursor-pointer"
                  >
                    Cancel
                  </button>
                  {sweepPanel === 'revert' && state.budget.sweptToSavings > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onRevertSweep(state.budget.sweptToSavings);
                        setSweepPanel(null);
                        setTransferAmount('');
                        setTransferError(null);
                      }}
                      className="min-h-[34px] px-3 rounded-lg border border-emerald-brand/40 bg-emerald-soft hover:bg-emerald-100 text-emerald-text text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Revert all ({formatMoney(state.budget.sweptToSavings, cur)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const amt = Math.round(Number(transferAmount) || 0);
                      const maxAllowed =
                        sweepPanel === 'sweep'
                          ? Math.max(0, Math.round(finances.personalBalance))
                          : Math.max(0, Math.round(state.budget.sweptToSavings));
                      if (amt <= 0) {
                        setTransferError('Enter an amount greater than 0.');
                        return;
                      }
                      if (amt > maxAllowed) {
                        setTransferError(`Maximum allowed is ${formatMoney(maxAllowed, cur)}.`);
                        return;
                      }
                      if (sweepPanel === 'sweep') {
                        onSweepUnused(amt);
                      } else {
                        onRevertSweep(amt);
                      }
                      setSweepPanel(null);
                      setTransferAmount('');
                      setTransferError(null);
                    }}
                    className="min-h-[34px] px-3.5 rounded-lg bg-emerald-brand hover:bg-emerald-hover text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    {sweepPanel === 'sweep' ? 'Sweep amount' : 'Revert amount'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* AI Financial Insights Card */}
        <section className="rounded-2xl bg-surface border border-line p-4 sm:p-6 flex flex-col">
          <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-line">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-soft text-emerald-brand flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-ink">{d.aiInsights}</h2>
                <p className="text-xs text-ink-muted">
                  {d.insightsSub}
                  {formatProviderAttribution(insightsSource, insightsModel)
                    ? ` · ${formatProviderAttribution(insightsSource, insightsModel)}`
                    : ''}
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
              <span>{d.refresh}</span>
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
                  Tap refresh to analyse your income, expenses, and goals with Sarvam AI and Google Gemini backup.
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

          <div className="mt-4 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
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
        <section className="rounded-2xl bg-surface border border-line p-4 sm:p-6">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 mb-5">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink">{d.incomeVsExpenses}</h2>
              <p className="text-xs text-ink-muted">Monthly comparison in {cur}</p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-ink-secondary shrink-0">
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
              <h2 className="text-base font-semibold text-ink">{d.topCategories}</h2>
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
            <h2 className="text-base font-semibold text-ink">{d.savingsGoals}</h2>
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
            <h2 className="text-base font-semibold text-ink">{d.recentTx}</h2>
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
            <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 mb-4">
              <h2 className="text-base font-semibold text-ink">{d.savingsMomentum}</h2>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-text tabular-nums shrink-0">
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
