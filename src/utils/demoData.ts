import type { PauseState } from '../types.ts';

function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function createEmptyState(): PauseState {
  const today = isoToday();
  return {
    currency: 'MUR',
    isDemoMode: false,
    budget: {
      startingBalance: 0,
      startingSavings: 0,
      monthlyIncome: 0,
      incomeSources: [],
      savingsPct: 30,
      essentialsPct: 0,
      personalPct: 50,
      emergencyPct: 20,
      allowanceRollover: 'carry_forward',
      sweptToSavings: 0,
    },
    transactions: [],
    goals: [],
    subscriptions: [],
    waiting: [],
    gamification: {
      streakDays: 0,
      lastCheckInDate: today,
      skippedSavingsTotal: 0,
      skippedCount: 0,
      challenges: [
        {
          id: 'ch-1',
          title: 'Two no-spend days this week',
          description: 'Skip discretionary purchases for 2 days to build momentum.',
          rewardLabel: '+15 score pts',
          type: 'no_spend',
          completed: false,
        },
        {
          id: 'ch-2',
          title: 'Log every expense for 3 days',
          description: 'Clarity on small cash purchases unlocks quick wins.',
          rewardLabel: 'Clarity badge',
          type: 'daily',
          completed: false,
        },
        {
          id: 'ch-3',
          title: 'Pause before any non-essential buy',
          description: 'Use Before You Buy before spending on wants.',
          rewardLabel: 'Mindful badge',
          type: 'weekly',
          completed: false,
        },
      ],
    },
    savedInsights: [],
    updatedAt: Date.now(),
  };
}
