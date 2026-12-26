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

  const txMonthlyIncome = monthTransactions
    .filter((tx) => tx.type === 'income')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const sourcesSum = state.budget.incomeSources.reduce((s, src) => s + Math.max(0, src.amount), 0);
  const plannedIncome = Math.max(0, state.budget.monthlyIncome > 0 ? state.budget.monthlyIncome : sourcesSum);

  // Salary that has arrived replaces the planned amount, so it is not counted twice
  const salaryReceived = monthTransactions
    .filter((tx) => tx.type === 'income' && tx.category === 'Salary')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const expectedIncome = Math.max(0, plannedIncome - salaryReceived);

  // Income to budget with this month = received so far + still expected
  const monthlyIncome = txMonthlyIncome + expectedIncome;
  const extraMonthlyIncome = txMonthlyIncome;
  const allocationIncome = monthlyIncome;

  const txMonthlyExpenses = monthTransactions
    .filter((tx) => tx.type === 'expense')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const monthlyExpenses = txMonthlyExpenses + unbilledSubscriptionsTotal;

  const monthlyNetSavings = Math.max(0, monthlyIncome - monthlyExpenses);
  const monthlySavingsRate =
    monthlyIncome > 0 ? Math.round(((monthlyIncome - monthlyExpenses) / monthlyIncome) * 100) : 0;

  const allTimeIncome = state.transactions
    .filter((tx) => tx.type === 'income')
    .reduce((sum, tx) => sum + tx.amount, 0);

  const allTimePersonalExpenses = state.transactions
    .filter((tx) => tx.type === 'expense' && (tx.debitAccount ?? 'personal') === 'personal')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const allTimeSavingsExpenses = state.transactions
    .filter((tx) => tx.type === 'expense' && tx.debitAccount === 'savings')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const allTimeEmergencyExpenses = state.transactions
    .filter((tx) => tx.type === 'expense' && tx.debitAccount === 'emergency')
    .reduce((sum, tx) => sum + tx.amount, 0);

  // Split expected income with Budget Planner % and each logged income with its own mode (auto / no split / custom)
  const expectedSplit = computeAllocationSplit(expectedIncome, state.budget);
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

  const budgetAmounts: AllocationSplit = {
    savings: expectedSplit.savings + monthlyTxSplit.savings,
    essentials: 0,
    personal: expectedSplit.personal + monthlyTxSplit.personal,
    emergency: expectedSplit.emergency + monthlyTxSplit.emergency,
  };
  // Balances use only money that has actually arrived. Expected income is for planning.
  const allTimeAllocated = sumTxSplits(state.transactions);

  const personalBalance =
    (state.budget.startingBalance || 0) +
    allTimeAllocated.personal -
    allTimePersonalExpenses -
    unbilledSubscriptionsTotal -
    state.budget.sweptToSavings;
  const emergencyBalance = Math.max(0, allTimeAllocated.emergency - allTimeEmergencyExpenses);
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
  const totalSpendingBudget = budgetAmounts.personal;
  const spentBeforeToday =
    monthTransactions
      .filter((tx) => tx.type === 'expense' && (tx.debitAccount ?? 'personal') === 'personal' && tx.date < today)
      .reduce((s, tx) => s + tx.amount, 0) + unbilledSubscriptionsTotal;
  const spentToday = monthTransactions
    .filter((tx) => tx.type === 'expense' && (tx.debitAccount ?? 'personal') === 'personal' && tx.date === today)
    .reduce((s, tx) => s + tx.amount, 0);

  // Daily Spending Allowance formula: Available personal spending budget / Remaining days
  const availableBeforeToday = Math.max(0, totalSpendingBudget - spentBeforeToday);
  const baseDailyFromPersonal = Math.max(0, budgetAmounts.personal - spentBeforeToday) / daysRemaining;

  const dailyAllowance =
    state.budget.allowanceRollover === 'carry_forward'
      ? Math.max(0, Math.round(availableBeforeToday / daysRemaining))
      : Math.max(0, Math.round(Math.min(availableBeforeToday / daysRemaining, totalSpendingBudget / 30)));

  // Unused allowance available to sweep into savings today
  const carryForwardUnused = Math.max(0, Math.round(baseDailyFromPersonal - spentToday));
  const remainingDailyAllowance = dailyAllowance - spentToday;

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

  // Goals totals & Savings balance (past savings account + automatic savings split + goals + unallocated sweeps)
  const totalGoalsSaved = state.goals.reduce((s, g) => s + g.currentAmount, 0);
  const totalGoalsTarget = state.goals.reduce((s, g) => s + g.targetAmount, 0);
  const savingsBalance = Math.max(
    0,
    (state.budget.startingSavings || 0) +
      allTimeAllocated.savings +
      totalGoalsSaved +
      (state.goals.length === 0 ? Math.max(0, state.budget.sweptToSavings) : 0) -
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
  return {
    currency: state.currency,
    totalBalance: Math.round(f.totalBalance),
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
    topCategories: f.categoryTotals.slice(0, 6),
    recentTransactions: [...state.transactions]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 12)
      .map((t) => ({
        date: t.date,
        type: t.type,
        category: t.category,
        amount: t.amount,
      })),
    goals: state.goals.map((g) => ({
      category: g.category,
      currentAmount: g.currentAmount,
      targetAmount: g.targetAmount,
      targetDate: g.targetDate,
    })),
    subscriptions: state.subscriptions.map((s) => ({
      category: s.category,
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
    // Non-essential purchase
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

  // Savings plan that protects existing savings & emergency fund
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
