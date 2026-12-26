import type { PauseState } from '../../shared/types.ts';
import { createEmptyState } from '../../shared/emptyState.ts';

const STATE_KEY = 'pause_fintech_state_v2';

export function loadLocalState(): PauseState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as Partial<PauseState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.budget || !Array.isArray(parsed.transactions)) {
      return createEmptyState();
    }
    const base = createEmptyState();
    return {
      currency: parsed.currency ?? base.currency,
      isDemoMode: false,
      budget: {
        ...base.budget,
        ...parsed.budget,
        startingBalance: typeof parsed.budget.startingBalance === 'number' && Number.isFinite(parsed.budget.startingBalance)
          ? Math.max(0, parsed.budget.startingBalance)
          : 0,
        startingSavings: typeof parsed.budget.startingSavings === 'number' && Number.isFinite(parsed.budget.startingSavings)
          ? Math.max(0, parsed.budget.startingSavings)
          : 0,
        incomeSources: Array.isArray(parsed.budget.incomeSources) ? parsed.budget.incomeSources : [],
      },
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      waiting: Array.isArray(parsed.waiting) ? parsed.waiting : [],
      gamification: parsed.gamification
        ? {
            ...base.gamification,
            ...parsed.gamification,
            challenges: Array.isArray(parsed.gamification.challenges)
              ? parsed.gamification.challenges
              : base.gamification.challenges,
          }
        : base.gamification,
      savedInsights: Array.isArray(parsed.savedInsights) ? parsed.savedInsights : [],
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return createEmptyState();
  }
}

export function saveLocalState(state: PauseState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function exportTransactionsCSV(state: PauseState): string {
  const header = ['Date', 'Type', 'Category', 'Description', 'Payment Method', `Amount (${state.currency})`];
  const rows = state.transactions.map((tx) => [
    tx.date,
    tx.type,
    tx.category,
    `"${tx.description.replace(/"/g, '""')}"`,
    tx.paymentMethod,
    String(tx.amount),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
