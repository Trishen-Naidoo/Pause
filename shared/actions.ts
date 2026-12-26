import type {
  BeforeYouBuyResult,
  PauseState,
  SavingsGoal,
  Transaction,
  WaitingItem,
} from './types.ts';
import { getTodayISO } from './finance.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SweepEntry {
  amount: number;
  goalId: string | null;
  /** The day of the sweep, as YYYY-MM-DD. Older entries do not have it. */
  date?: string;
}

export interface SweepResult {
  state: PauseState;
  /** The goal whose saved amount changed, if any. */
  goal: SavingsGoal | null;
  amount: number;
  history: SweepEntry[];
}

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Replaces the item with the same ID, or adds it to the front. */
export function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [item, ...items];
}

export function removeById<T extends { id: string }>(items: T[], id: string | undefined): T[] {
  return items.filter((item) => item.id !== id);
}

export function applyQuickSetup(
  state: PauseState,
  startingBalance: number,
  startingSavings: number,
  monthlyIncome: number
): PauseState {
  const clean = (n: number) => Math.max(0, Number.isFinite(n) ? n : 0);
  const income = clean(monthlyIncome);
  return {
    ...state,
    budget: {
      ...state.budget,
      startingBalance: clean(startingBalance),
      startingSavings: clean(startingSavings),
      monthlyIncome: income,
      incomeSources:
        income > 0 ? [{ id: 'inc-main', name: 'Monthly income', amount: income, frequency: 'monthly' }] : [],
    },
  };
}

export function skipPurchase(state: PauseState, price: number, fromWaitingId?: string): PauseState {
  const { gamification } = state;
  return {
    ...state,
    waiting: removeById(state.waiting, fromWaitingId),
    gamification: {
      ...gamification,
      streakDays: gamification.streakDays + 1,
      lastCheckInDate: getTodayISO(),
      skippedSavingsTotal: gamification.skippedSavingsTotal + price,
      skippedCount: gamification.skippedCount + 1,
    },
  };
}

export function createWaitingItem(result: BeforeYouBuyResult, now = Date.now()): WaitingItem {
  return {
    id: createId('wait'),
    item: result.item,
    price: result.price,
    essential: result.essential,
    verdict: result.verdict,
    reason: result.explanation,
    createdAt: now,
    unlockAt: now + DAY_MS,
  };
}

export function createPurchase(item: string, price: number, essential: boolean): Transaction {
  return {
    id: createId('tx'),
    type: 'expense',
    category: essential ? 'Bills' : 'Shopping',
    amount: price,
    description: item,
    date: getTodayISO(),
    paymentMethod: 'Card',
    createdAt: Date.now(),
  };
}

export function toggleChallenge(state: PauseState, id: string): PauseState {
  return {
    ...state,
    gamification: {
      ...state.gamification,
      challenges: state.gamification.challenges.map((c) =>
        c.id === id ? { ...c, completed: !c.completed } : c
      ),
    },
  };
}

function moveSwept(state: PauseState, change: number, goal: SavingsGoal | null): PauseState {
  return {
    ...state,
    budget: { ...state.budget, sweptToSavings: Math.max(0, state.budget.sweptToSavings + change) },
    gamification: {
      ...state.gamification,
      skippedSavingsTotal: Math.max(0, state.gamification.skippedSavingsTotal + change),
    },
    goals: goal ? upsertById(state.goals, goal) : state.goals,
  };
}

/** How much of today's allowance is still free to move, after what was already moved today. */
export function getSweepable(remainingAllowance: number, history: SweepEntry[], today = getTodayISO()): number {
  const alreadyMoved = history.filter((entry) => entry.date === today).reduce((sum, entry) => sum + entry.amount, 0);
  return Math.max(0, Math.round(remainingAllowance) - alreadyMoved);
}

/** Moves today's unused allowance into savings, and into the first goal if there is one. */
export function sweepUnused(
  state: PauseState,
  remainingAllowance: number,
  history: SweepEntry[]
): SweepResult | null {
  const today = getTodayISO();
  const amount = getSweepable(remainingAllowance, history, today);
  if (amount <= 0) return null;
  const first = state.goals[0];
  const goal = first ? { ...first, currentAmount: first.currentAmount + amount } : null;
  return {
    state: moveSwept(state, amount, goal),
    goal,
    amount,
    history: [...history, { amount, goalId: goal?.id ?? null, date: today }],
  };
}

/** Undoes the last sweep. Without a saved history, it undoes everything that was swept. */
export function revertSweep(state: PauseState, history: SweepEntry[]): SweepResult | null {
  const swept = Math.max(0, state.budget.sweptToSavings);
  const last = history.at(-1);
  const amount = last ? Math.min(swept, Math.max(0, Math.round(last.amount))) : swept;
  if (amount <= 0) return null;

  const target = last ? state.goals.find((g) => g.id === last.goalId) : state.goals[0];
  const goal = target ? { ...target, currentAmount: Math.max(0, target.currentAmount - amount) } : null;
  return {
    state: moveSwept(state, -amount, goal),
    goal,
    amount,
    history: last && swept > amount ? history.slice(0, -1) : [],
  };
}
