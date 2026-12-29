import {
  CURRENCIES,
  ESSENTIAL_CATEGORIES,
  type BudgetPlan,
  type CurrencyCode,
  type FinancialSnapshotPayload,
  type PauseState,
  type SavingsGoal,
  type SubscriptionItem,
  type Transaction,
  type Verdict,
} from './types.ts';

export interface AllocationSplit {
  savings: number;
  essentials: number;
  personal: number;
  emergency: number;
}

export function getEffectiveSplitPcts(
  budget: Pick<BudgetPlan, 'savingsPct' | 'essentialsPct' | 'personalPct' | 'emergencyPct'>
): { savingsPct: number; personalPct: number; emergencyPct: number } {
  return {
    savingsPct: Math.max(0, budget.savingsPct || 0),
    personalPct: Math.max(0, (budget.personalPct || 0) + (budget.essentialsPct || 0)),
    emergencyPct: Math.max(0, budget.emergencyPct || 0),
  };
}

export function computeAllocationSplit(
  amount: number,
  budget: Pick<BudgetPlan, 'savingsPct' | 'essentialsPct' | 'personalPct' | 'emergencyPct'>
): AllocationSplit {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const pcts = getEffectiveSplitPcts(budget);
  return {
    savings: Math.round((safe * pcts.savingsPct) / 100),
    essentials: 0,
    personal: Math.round((safe * pcts.personalPct) / 100),
    emergency: Math.round((safe * pcts.emergencyPct) / 100),
  };
}

export function hasCustomTransactionSplit(tx: Transaction): boolean {
  return (
    tx.type === 'income' &&
    !tx.skipAllocation &&
    (typeof tx.customSavingsPct === 'number' ||
      typeof tx.customPersonalPct === 'number' ||
      typeof tx.customEmergencyPct === 'number')
  );
}

export function computeAllocationSplitForTransaction(
  tx: Transaction,
  budget: Pick<BudgetPlan, 'savingsPct' | 'essentialsPct' | 'personalPct' | 'emergencyPct'>
): AllocationSplit {
  const safe = Number.isFinite(tx.amount) ? Math.max(0, tx.amount) : 0;
  if (tx.skipAllocation) {
    const rounded = Math.round(safe);
    const target = tx.targetAccount ?? 'personal';
    return {
      savings: target === 'savings' ? rounded : 0,
      essentials: 0,
      personal: target === 'personal' ? rounded : 0,
      emergency: target === 'emergency' ? rounded : 0,
    };
  }
  if (hasCustomTransactionSplit(tx)) {
    return {
      savings: Math.round((safe * Math.max(0, tx.customSavingsPct ?? 0)) / 100),
      essentials: 0,
      personal: Math.round((safe * Math.max(0, tx.customPersonalPct ?? 0)) / 100),
      emergency: Math.round((safe * Math.max(0, tx.customEmergencyPct ?? 0)) / 100),
    };
  }
  return computeAllocationSplit(safe, budget);
}

export function getCurrencySymbol(code: CurrencyCode): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? 'Rs';
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode = 'MUR',
  options?: { compact?: boolean; decimals?: number }
): string {
  const symbol = getCurrencySymbol(currency);
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);

  if (options?.compact && abs >= 1000) {
    const k = abs / 1000;
    const label = k >= 10 ? `${Math.round(k)}k` : `${Math.round(k * 10) / 10}k`;
    return `${safe < 0 ? '-' : ''}${symbol} ${label}`;
  }

  const decimals = options?.decimals ?? (abs % 1 === 0 ? 0 : 2);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);
  const spacer = symbol.length > 1 ? ' ' : '';
  return `${safe < 0 ? '-' : ''}${symbol}${spacer}${formatted}`;
}

export function getTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function getCurrentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getMonthKey(dateISO: string): string {
  return dateISO.slice(0, 7);
}

export function isAutoFixedIncomeTx(tx: Pick<Transaction, 'id'>): boolean {
  return tx.id.startsWith('auto-salary-');
}

export function isPlannedSyncedMonthlyTx(tx: Pick<Transaction, 'id'>): boolean {
  return tx.id.startsWith('tx-rec-');
}

export function getRecurringIncomeDelta(
  prevTx: Transaction | undefined,
  nextTx: Transaction | undefined
): number {
  const prevIsManualMonthly =
    Boolean(prevTx) &&
    prevTx!.type === 'income' &&
    prevTx!.incomeFrequency === 'monthly' &&
    !isAutoFixedIncomeTx(prevTx!);
  const nextIsManualMonthly =
    Boolean(nextTx) &&
    nextTx!.type === 'income' &&
    nextTx!.incomeFrequency === 'monthly' &&
    !isAutoFixedIncomeTx(nextTx!);

  const prevAmt = prevIsManualMonthly && Number.isFinite(prevTx!.amount) ? Math.max(0, prevTx!.amount) : 0;
  const nextAmt = nextIsManualMonthly && Number.isFinite(nextTx!.amount) ? Math.max(0, nextTx!.amount) : 0;
  return Math.round((nextAmt - prevAmt) * 100) / 100;
}

export function applyRecurringIncomeDeltaToBudget(budget: BudgetPlan, delta: number): BudgetPlan {
  if (!Number.isFinite(delta) || delta === 0) return budget;
  const nextMonthlyIncome = Math.max(0, Math.round((budget.monthlyIncome + delta) * 100) / 100);
  const nextSources =
    nextMonthlyIncome > 0
      ? [{ id: 'inc-main', name: 'Monthly income', amount: nextMonthlyIncome, frequency: 'monthly' as const }]
      : [];
  return {
    ...budget,
    monthlyIncome: nextMonthlyIncome,
    incomeSources: nextSources,
  };
}

export function getEffectivePayday(paydayDay: number, year: number, monthIndex: number): number {
  const safeDay = Math.min(31, Math.max(1, Math.round(paydayDay)));
  const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
  return Math.min(safeDay, lastDayOfMonth);
}

export function formatOrdinalDay(day: number): string {
  const d = Math.min(31, Math.max(1, Math.round(day)));
  const mod100 = d % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${d}th`;
  switch (d % 10) {
    case 1:
      return `${d}st`;
    case 2:
      return `${d}nd`;
    case 3:
      return `${d}rd`;
    default:
      return `${d}th`;
  }
}

export function buildAutoFixedIncomeTransaction(
  budget: BudgetPlan,
  monthKey: string,
  now: Date = new Date()
): Transaction | null {
  const amount = Number.isFinite(budget.monthlyIncome) ? Math.max(0, budget.monthlyIncome) : 0;
  if (amount <= 0) return null;
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (!Number.isInteger(year) || monthIndex < 0 || monthIndex > 11) return null;

  const paydayDay =
    typeof budget.paydayDay === 'number' && Number.isFinite(budget.paydayDay)
      ? Math.min(31, Math.max(1, Math.round(budget.paydayDay)))
      : 1;
  const effectiveDay = getEffectivePayday(paydayDay, year, monthIndex);
  const date = `${monthKey}-${String(effectiveDay).padStart(2, '0')}`;

  return {
    id: `auto-salary-${monthKey}`,
    type: 'income',
    category: 'Salary',
    amount,
    description: `Fixed monthly income (${monthKey})`,
    date,
    paymentMethod: 'Bank transfer',
    incomeFrequency: 'monthly',
    ...(budget.splitMonthlyIncome
      ? {}
      : {
          skipAllocation: true,
          targetAccount: budget.paydayTargetAccount ?? 'personal',
        }),
    createdAt: now.getTime(),
  };
}

export function shouldAutoLogFixedIncome(state: PauseState, now: Date = new Date()): Transaction | null {
  const { budget, transactions } = state;
  if (budget.autoLogFixedIncome !== true) return null;
  if (typeof budget.paydayDay !== 'number' || !Number.isFinite(budget.paydayDay)) return null;
  const paydayDay = Math.round(budget.paydayDay);
  if (paydayDay < 1 || paydayDay > 31) return null;
  if (!Number.isFinite(budget.monthlyIncome) || budget.monthlyIncome <= 0) return null;

  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const currentMonthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const effectiveDay = getEffectivePayday(paydayDay, year, monthIndex);

  if (now.getDate() < effectiveDay) return null;
  if (budget.lastAutoPaydayMonth === currentMonthKey) return null;
  if (transactions.some((tx) => tx.id === `auto-salary-${currentMonthKey}`)) return null;

  return buildAutoFixedIncomeTransaction(budget, currentMonthKey, now);
}

export function getNextPaydayDateLabel(
  paydayDay: number,
  lastAutoPaydayMonth?: string,
  now: Date = new Date()
): string {
  const safeDay = Math.min(31, Math.max(1, Math.round(paydayDay)));
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const currentMonthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const effectiveThisMonth = getEffectivePayday(safeDay, year, monthIndex);
  const alreadyDoneThisMonth =
    lastAutoPaydayMonth === currentMonthKey || now.getDate() >= effectiveThisMonth;

  if (!alreadyDoneThisMonth) {
    const target = new Date(year, monthIndex, effectiveThisMonth);
    return target.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  }

  const nextMonthDate = new Date(year, monthIndex + 1, 1);
  const effectiveNext = getEffectivePayday(
    safeDay,
    nextMonthDate.getFullYear(),
    nextMonthDate.getMonth()
  );
  const target = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), effectiveNext);
  return target.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getDaysRemainingInMonth(): number {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.max(1, lastDay - now.getDate() + 1);
}

export function getDaysElapsedInMonth(): number {
  return Math.max(1, new Date().getDate());
}

export function getBucketForTransaction(tx: Transaction): 'essentials' | 'personal' {
  return ESSENTIAL_CATEGORIES.includes(tx.category) ? 'essentials' : 'personal';
}

export interface ComputedFinances {
  currentMonthKey: string;
  monthTransactions: Transaction[];
  monthlyIncome: number;
  txMonthlyIncome: number;
  txRecurringMonthlyIncome: number;
  txOneTimeIncome: number;
  monthlyExpenses: number;
  monthlyNetSavings: number;
  monthlySavingsRate: number;
  totalBalance: number;
  personalBalance: number;
  emergencyBalance: number;
  plannedIncome: number;
  allocationIncome: number;
  extraMonthlyIncome: number;
  budgetAmounts: AllocationSplit;
  actualEssentials: number;
  actualPersonal: number;
  remainingEssentials: number;
  remainingPersonal: number;
  remainingTotalSpending: number;
  overBudgetWarnings: {
    bucket: 'Essentials' | 'Personal spending';
    planned: number;
    actual: number;
    overBy: number;
  }[];
  daysRemaining: number;
  allowanceMode: 'auto' | 'weekly' | 'daily';
  autoWeeklyAllowance: number;
  autoDailyAllowance: number;
  weeklyAllowance: number;
  dailyAllowance: number;
  spentToday: number;
  remainingDailyAllowance: number;
  carryForwardUnused: number;
  categoryTotals: { category: string; amount: number }[];
  monthlyChartData: { label: string; income: number; expenses: number }[];
  activeSubscriptions: SubscriptionItem[];
  monthlySubscriptionsTotal: number;
  yearlySubscriptionsTotal: number;
  upcomingSubscriptionsTotal: number;
  reconsiderSubscriptions: SubscriptionItem[];
  totalGoalsSaved: number;
  totalGoalsTarget: number;
  savingsBalance: number;
  monthlySavingsScore: number;
  earnedBadges: { id: string; title: string; subtitle: string; earned: boolean }[];
}

export function computeFinances(state: PauseState): ComputedFinances {
  const today = getTodayISO();
  const currentMonthKey = getCurrentMonthKey();

  const monthTransactions = state.transactions.filter((tx) => getMonthKey(tx.date) === currentMonthKey);

  // Subscriptions (computed before expenses so active recurring bills affect monthly totals)
  const activeSubscriptions = state.subscriptions.filter((s) => s.active);
  const monthlySubscriptionsTotal = activeSubscriptions.reduce((s, sub) => s + sub.monthlyCost, 0);
  const yearlySubscriptionsTotal = monthlySubscriptionsTotal * 12;
  const upcomingSubscriptionsTotal = activeSubscriptions
    .filter((sub) => {
      const diff = (new Date(`${sub.renewalDate}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400_000;
      return diff >= 0 && diff <= 30;
    })
    .reduce((s, sub) => s + sub.monthlyCost, 0);

  // Avoid double-counting only when a Subscriptions transaction this month matches that subscription's name
  const loggedSubTxs = monthTransactions.filter(
    (tx) => tx.type === 'expense' && tx.category === 'Subscriptions'
  );
  const unbilledSubscriptionsTotal = activeSubscriptions.reduce((sum, sub) => {
    const needle = sub.name.trim().toLowerCase();
    const alreadyLogged =
      needle.length > 0 &&
      loggedSubTxs.some((tx) => tx.description.toLowerCase().includes(needle));
    return alreadyLogged ? sum : sum + sub.monthlyCost;
  }, 0);

  const monthIncomeTxs = monthTransactions.filter((tx) => tx.type === 'income');
  const txMonthlyIncome = monthIncomeTxs.reduce((sum, tx) => sum + tx.amount, 0);
  // Exclude auto-salary-* and tx-rec-* rows from manual recurring sum so plannedIncome is never doubled on Dashboard.
  const txRecurringMonthlyIncome = monthIncomeTxs
    .filter(
      (tx) =>
        tx.incomeFrequency === 'monthly' &&
        !isAutoFixedIncomeTx(tx) &&
        !isPlannedSyncedMonthlyTx(tx)
    )
    .reduce((sum, tx) => sum + tx.amount, 0);
  const syncedPlannedMonthlyThisMonth = monthIncomeTxs
    .filter((tx) => tx.incomeFrequency === 'monthly' && isPlannedSyncedMonthlyTx(tx))
    .reduce((sum, tx) => sum + tx.amount, 0);
  const txOneTimeIncome = monthIncomeTxs
    .filter((tx) => tx.incomeFrequency !== 'monthly')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const sourcesSum = state.budget.incomeSources.reduce((s, src) => s + Math.max(0, src.amount), 0);
  const plannedIncome = Math.max(0, state.budget.monthlyIncome > 0 ? state.budget.monthlyIncome : sourcesSum);

  // Dashboard Monthly income only counts fixed recurring monthly income (never one-time receipts).
  // One-time income still flows into account balances via Split / No split below.
  const monthlyIncome = plannedIncome + txRecurringMonthlyIncome;
  const extraMonthlyIncome = txRecurringMonthlyIncome;
  const allocationIncome = plannedIncome + txMonthlyIncome;

  const txMonthlyExpenses = monthTransactions
    .filter((tx) => tx.type === 'expense')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const monthlyExpenses = txMonthlyExpenses + unbilledSubscriptionsTotal;

  const monthlyNetSavings = Math.max(0, monthlyIncome - monthlyExpenses);
  const monthlySavingsRate =
    monthlyIncome > 0 ? Math.round(((monthlyIncome - monthlyExpenses) / monthlyIncome) * 100) : 0;

  const allTimePersonalExpenses = state.transactions
    .filter((tx) => tx.type === 'expense' && (tx.debitAccount ?? 'personal') === 'personal')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const allTimeSavingsExpenses = state.transactions
    .filter((tx) => tx.type === 'expense' && tx.debitAccount === 'savings')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const allTimeEmergencyExpenses = state.transactions
    .filter((tx) => tx.type === 'expense' && tx.debitAccount === 'emergency')
    .reduce((sum, tx) => sum + tx.amount, 0);

  // Split fixed income with Budget Planner % only when user chose Split (not No split).
  // When auto-log on payday is active (or any auto-salary-* tx exists), fixed income is credited
  // exclusively via those monthly payday transactions to prevent double-counting.
  const hasAutoFixedIncome =
    Boolean(state.budget.autoLogFixedIncome) || state.transactions.some(isAutoFixedIncomeTx);
  const uncountedPlannedIncome = Math.max(0, plannedIncome - syncedPlannedMonthlyThisMonth);
  const plannedSplit =
    state.budget.splitMonthlyIncome && !hasAutoFixedIncome
      ? computeAllocationSplit(uncountedPlannedIncome, state.budget)
      : { savings: 0, essentials: 0, personal: 0, emergency: 0 };
  const sumTxSplits = (txs: Transaction[]): AllocationSplit =>
    txs
      .filter((tx) => tx.type === 'income')
      .reduce<AllocationSplit>(
        (acc, tx) => {
          const s = computeAllocationSplitForTransaction(tx, state.budget);
          return {
            savings: acc.savings + s.savings,
            essentials: 0,
            personal: acc.personal + s.personal,
            emergency: acc.emergency + s.emergency,
          };
        },
        { savings: 0, essentials: 0, personal: 0, emergency: 0 }
      );

  const monthlyTxSplit = sumTxSplits(monthTransactions);
  const allTimeTxSplit = sumTxSplits(state.transactions);

  const budgetAmounts: AllocationSplit = {
    savings: plannedSplit.savings + monthlyTxSplit.savings,
    essentials: 0,
    personal: plannedSplit.personal + monthlyTxSplit.personal,
    emergency: plannedSplit.emergency + monthlyTxSplit.emergency,
  };
  const allTimeAllocated: AllocationSplit = {
    savings: plannedSplit.savings + allTimeTxSplit.savings,
    essentials: 0,
    personal: plannedSplit.personal + allTimeTxSplit.personal,
    emergency: plannedSplit.emergency + allTimeTxSplit.emergency,
  };

  const personalBalance =
    (state.budget.startingBalance || 0) +
    allTimeAllocated.personal -
    allTimePersonalExpenses -
    unbilledSubscriptionsTotal -
    state.budget.sweptToSavings;
  const emergencyBalance = Math.max(
    0,
    (state.budget.startingEmergency || 0) + allTimeAllocated.emergency - allTimeEmergencyExpenses
  );
  const totalBalance = Math.max(0, personalBalance);

  const monthlyPersonalExpenses =
    monthTransactions
      .filter((tx) => tx.type === 'expense' && (tx.debitAccount ?? 'personal') === 'personal')
      .reduce((sum, tx) => sum + tx.amount, 0) + unbilledSubscriptionsTotal;

  const actualEssentials = 0;
  const actualPersonal = monthlyPersonalExpenses;

  const remainingEssentials = 0;
  const remainingPersonal = budgetAmounts.personal - actualPersonal;
  const remainingTotalSpending = remainingPersonal;

  const overBudgetWarnings: ComputedFinances['overBudgetWarnings'] = [];
  if (budgetAmounts.personal > 0 && actualPersonal > budgetAmounts.personal) {
    overBudgetWarnings.push({
      bucket: 'Personal spending',
      planned: budgetAmounts.personal,
      actual: actualPersonal,
      overBy: actualPersonal - budgetAmounts.personal,
    });
  }

  const daysRemaining = getDaysRemainingInMonth();
  const spentToday = monthTransactions
    .filter((tx) => tx.type === 'expense' && (tx.debitAccount ?? 'personal') === 'personal' && tx.date === today)
    .reduce((s, tx) => s + tx.amount, 0);

  // Auto Daily Spending Allowance formula: (Personal spending balance / 4 weeks) / 7 days.
  // Use start-of-day personal balance (personalBalance + spentToday) so today's limit stays
  // steady as expenses are logged today and remainingDailyAllowance = dailyAllowance - spentToday.
  const personalBalanceStartOfDay = Math.max(0, personalBalance + spentToday);
  const autoWeeklyAllowance = Math.max(0, Math.round(personalBalanceStartOfDay / 4));
  const autoDailyAllowance = Math.max(0, Math.round(personalBalanceStartOfDay / 4 / 7));

  const rawMode = state.budget.allowanceMode;
  const allowanceMode: 'auto' | 'weekly' | 'daily' =
    rawMode === 'weekly' || rawMode === 'daily' ? rawMode : 'auto';
  const customRaw = Number(state.budget.customAllowanceAmount);
  const hasCustom = Number.isFinite(customRaw) && customRaw > 0;

  let weeklyAllowance = autoWeeklyAllowance;
  let dailyAllowance = autoDailyAllowance;

  if (allowanceMode === 'weekly' && hasCustom) {
    weeklyAllowance = Math.max(0, Math.round(customRaw));
    dailyAllowance = Math.max(0, Math.round(customRaw / 7));
  } else if (allowanceMode === 'daily' && hasCustom) {
    dailyAllowance = Math.max(0, Math.round(customRaw));
    weeklyAllowance = Math.max(0, Math.round(customRaw * 7));
  }

  const remainingDailyAllowance = dailyAllowance - spentToday;
  const carryForwardUnused = Math.max(0, Math.round(remainingDailyAllowance));

  // Expense category breakdown
  const catMap = new Map<string, number>();
  for (const tx of monthTransactions) {
    if (tx.type !== 'expense') continue;
    catMap.set(tx.category, (catMap.get(tx.category) ?? 0) + tx.amount);
  }
  if (unbilledSubscriptionsTotal > 0) {
    catMap.set('Subscriptions', (catMap.get('Subscriptions') ?? 0) + unbilledSubscriptionsTotal);
  }
  const categoryTotals = Array.from(catMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  // Last 2-4 months bar chart data (using real transactions + current month's unbilled subscriptions)
  const monthlyChartData: { label: string; income: number; expenses: number }[] = [];
  const now = new Date();
  for (let offset = -3; offset <= 0; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString([], { month: 'short' });
    const txs = state.transactions.filter((tx) => getMonthKey(tx.date) === key);
    if (txs.length === 0 && offset < -1) continue;
    monthlyChartData.push({
      label,
      income:
        offset === 0
          ? monthlyIncome
          : txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0),
      expenses:
        txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0) +
        (offset === 0 ? unbilledSubscriptionsTotal : 0),
    });
  }

  const reconsiderSubscriptions = activeSubscriptions.filter((sub) => {
    const highShare = budgetAmounts.personal > 0 && sub.monthlyCost >= budgetAmounts.personal * 0.25;
    return sub.usageRating === 'rarely' || (sub.usageRating === 'occasional' && highShare);
  });

  // Goals are tracked independently so "already saved" never inflates the live savings balance.
  const totalGoalsSaved = state.goals.reduce((s, g) => s + g.currentAmount, 0);
  const totalGoalsTarget = state.goals.reduce((s, g) => s + g.targetAmount, 0);
  const savingsBalance = Math.max(
    0,
    (state.budget.startingSavings || 0) +
      allTimeAllocated.savings +
      Math.max(0, state.budget.sweptToSavings) -
      allTimeSavingsExpenses
  );

  // Gamification score (0-100 based purely on real positive behavior)
  const completedChallenges = state.gamification.challenges.filter((c) => c.completed).length;
  const savingsComponent = Math.min(45, Math.max(0, Math.round(monthlySavingsRate * 1.1)));
  const budgetComponent = overBudgetWarnings.length === 0 && allocationIncome > 0 ? 25 : 10;
  const streakComponent = Math.min(15, state.gamification.streakDays * 1.5);
  const challengeComponent = Math.min(15, completedChallenges * 5);
  const monthlySavingsScore = Math.min(
    100,
    Math.round(savingsComponent + budgetComponent + streakComponent + challengeComponent)
  );

  const earnedBadges = [
    {
      id: 'b-streak',
      title: '7-Day Saver',
      subtitle: 'Keep a 7-day mindful spending streak',
      earned: state.gamification.streakDays >= 7,
    },
    {
      id: 'b-rate',
      title: '25%+ Saver',
      subtitle: 'Save at least 25% of monthly income',
      earned: monthlySavingsRate >= 25,
    },
    {
      id: 'b-pause',
      title: 'Impulse Breaker',
      subtitle: 'Skip 3+ purchases using Before You Buy',
      earned: state.gamification.skippedCount >= 3,
    },
    {
      id: 'b-goal',
      title: 'Halfway Hero',
      subtitle: 'Reach 50% on any savings goal',
      earned: state.goals.some((g) => g.targetAmount > 0 && g.currentAmount / g.targetAmount >= 0.5),
    },
    {
      id: 'b-budget',
      title: 'On-Track Budgeter',
      subtitle: 'Stay within every planned budget bucket',
      earned: allocationIncome > 0 && overBudgetWarnings.length === 0,
    },
  ];

  return {
    currentMonthKey,
    monthTransactions,
    monthlyIncome,
    txMonthlyIncome,
    txRecurringMonthlyIncome,
    txOneTimeIncome,
    monthlyExpenses,
    monthlyNetSavings,
    monthlySavingsRate,
    totalBalance,
    personalBalance,
    emergencyBalance,
    plannedIncome,
    allocationIncome,
    extraMonthlyIncome,
    budgetAmounts,
    actualEssentials,
    actualPersonal,
    remainingEssentials,
    remainingPersonal,
    remainingTotalSpending,
    overBudgetWarnings,
    daysRemaining,
    allowanceMode,
    autoWeeklyAllowance,
    autoDailyAllowance,
    weeklyAllowance,
    dailyAllowance,
    spentToday,
    remainingDailyAllowance,
    carryForwardUnused,
    categoryTotals,
    monthlyChartData,
    activeSubscriptions,
    monthlySubscriptionsTotal,
    yearlySubscriptionsTotal,
    upcomingSubscriptionsTotal,
    reconsiderSubscriptions,
    totalGoalsSaved,
    totalGoalsTarget,
    savingsBalance,
    monthlySavingsScore,
    earnedBadges,
  };
}

export function computeGoalSchedule(goal: SavingsGoal): {
  pct: number;
  remaining: number;
  daysLeft: number;
  requiredWeekly: number;
  requiredMonthly: number;
  milestone: number;
} {
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
  const pct = goal.targetAmount > 0 ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100)) : 0;
  const targetMs = new Date(`${goal.targetDate}T00:00:00`).getTime();
  const todayMs = new Date(`${getTodayISO()}T00:00:00`).getTime();
  const daysLeft = Number.isNaN(targetMs) ? 30 : Math.max(1, Math.ceil((targetMs - todayMs) / 86400_000));
  const weeksLeft = Math.max(1, daysLeft / 7);
  const monthsLeft = Math.max(1, daysLeft / 30.4375);

  const milestone = pct >= 100 ? 100 : pct >= 75 ? 75 : pct >= 50 ? 50 : pct >= 25 ? 25 : 0;

  return {
    pct,
    remaining,
    daysLeft,
    requiredWeekly: remaining > 0 ? Math.ceil(remaining / weeksLeft) : 0,
    requiredMonthly: remaining > 0 ? Math.ceil(remaining / monthsLeft) : 0,
    milestone,
  };
}

export function buildFinancialSnapshot(state: PauseState): FinancialSnapshotPayload {
  const f = computeFinances(state);
  const splitPcts = getEffectiveSplitPcts(state.budget);
  return {
    currency: state.currency,
    totalBalance: Math.round(f.totalBalance),
    personalBalance: Math.round(f.personalBalance),
    savingsBalance: Math.round(f.savingsBalance),
    emergencyBalance: Math.round(f.emergencyBalance),
    splitMonthlyIncome: Boolean(state.budget.splitMonthlyIncome),
    budgetSplitPcts: splitPcts,
    monthlyIncome: Math.round(f.monthlyIncome),
    monthlyExpenses: Math.round(f.monthlyExpenses),
    monthlySavings: Math.round(f.monthlyNetSavings),
    monthlySavingsRate: f.monthlySavingsRate,
    plannedIncome: Math.round(f.plannedIncome),
    budget: f.budgetAmounts,
    actualByBucket: {
      essentials: Math.round(f.actualEssentials),
      personal: Math.round(f.actualPersonal),
    },
    dailyAllowance: f.dailyAllowance,
    spentToday: Math.round(f.spentToday),
    remainingDailyAllowance: Math.round(f.remainingDailyAllowance),
    daysRemaining: f.daysRemaining,
    topCategories: f.categoryTotals.slice(0, 8),
    monthlyHistory: f.monthlyChartData,
    recentTransactions: [...state.transactions]
      .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt))
      .slice(0, 25)
      .map((t) => ({
        id: t.id,
        date: t.date,
        type: t.type,
        category: t.category,
        description: t.description,
        amount: t.amount,
        ...(t.type === 'expense' && t.debitAccount ? { debitAccount: t.debitAccount } : {}),
        ...(t.type === 'income' && t.incomeFrequency ? { incomeFrequency: t.incomeFrequency } : {}),
        ...(t.type === 'income' && t.skipAllocation ? { skipAllocation: true } : {}),
        ...(t.type === 'income' && t.skipAllocation && t.targetAccount
          ? { targetAccount: t.targetAccount }
          : {}),
      })),
    goals: state.goals.map((g) => ({
      name: g.name,
      currentAmount: g.currentAmount,
      targetAmount: g.targetAmount,
      targetDate: g.targetDate,
    })),
    subscriptions: state.subscriptions.map((s) => ({
      name: s.name,
      monthlyCost: s.monthlyCost,
      active: s.active,
      usageRating: s.usageRating,
    })),
    upcomingSubscriptionsTotal: Math.round(f.upcomingSubscriptionsTotal),
    monthlySubscriptionsTotal: Math.round(f.monthlySubscriptionsTotal),
    skippedSavingsTotal: Math.round(state.gamification.skippedSavingsTotal),
  };
}

export function evaluatePurchaseMath(
  snapshot: FinancialSnapshotPayload,
  price: number,
  essential: boolean
): {
  verdict: Verdict;
  daysOfAllowance: number;
  remainingPersonalAfter: number;
  remainingBalanceAfter: number;
  suggestedWeeklySave: number;
  weeksToSave: number;
} {
  const remainingPersonal = snapshot.budget.personal - snapshot.actualByBucket.personal;
  const remainingPersonalAfter = remainingPersonal - price;
  const remainingBalanceAfter = snapshot.totalBalance - price;
  const daysOfAllowance =
    snapshot.dailyAllowance > 0 ? Math.round((price / snapshot.dailyAllowance) * 10) / 10 : 99;

  // Determine verdict objectively from actual user numbers
  let verdict: Verdict = 'affordable';
  const monthlyDiscretionaryCapacity = Math.max(250, Math.round(snapshot.budget.personal * 0.45));

  if (essential) {
    if (remainingBalanceAfter < 0) verdict = 'not_recommended';
    else if (price > remainingPersonal) {
      verdict = 'wait';
    } else {
      verdict = 'affordable';
    }
  } else {
    if (
      remainingBalanceAfter < snapshot.upcomingSubscriptionsTotal ||
      price >= snapshot.budget.personal * 0.85 ||
      remainingPersonalAfter < 0
    ) {
      verdict = 'not_recommended';
    } else if (price >= snapshot.budget.personal * 0.35 || price > snapshot.remainingDailyAllowance * 3) {
      verdict = 'wait';
    } else {
      verdict = 'affordable';
    }
  }

  const safeMonthlySlice = Math.max(500, Math.min(monthlyDiscretionaryCapacity * 1.4, snapshot.plannedIncome * 0.1));
  const suggestedWeeklySave = Math.max(100, Math.round(safeMonthlySlice / 4 / 25) * 25);
  const weeksToSave = Math.max(1, Math.ceil(price / suggestedWeeklySave));

  return {
    verdict,
    daysOfAllowance,
    remainingPersonalAfter: Math.round(remainingPersonalAfter),
    remainingBalanceAfter: Math.round(remainingBalanceAfter),
    suggestedWeeklySave,
    weeksToSave,
  };
}

export function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return 'Ready to decide';
  const totalMinutes = Math.ceil(msRemaining / 60_000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h <= 0) return `${m}m left`;
  return m === 0 ? `${h}h left` : `${h}h ${m}m left`;
}

export function formatShortDate(dateISO: string): string {
  const d = new Date(`${dateISO}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateISO;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function daysUntilDate(dateISO: string): number {
  const target = new Date(`${dateISO}T00:00:00`).getTime();
  const today = new Date(`${getTodayISO()}T00:00:00`).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.ceil((target - today) / 86400_000);
}
