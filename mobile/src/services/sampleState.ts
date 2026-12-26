import { createEmptyState } from '../../../shared/emptyState.ts';
import type { PauseState, Transaction } from '../../../shared/types.ts';

function dayOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function sampleTx(
  id: string,
  days: number,
  amount: number,
  category: Transaction['category'],
  description: string
): Transaction {
  return {
    id,
    type: category === 'Salary' || category === 'Freelance Income' ? 'income' : 'expense',
    category,
    amount,
    description,
    date: dayOffset(days),
    paymentMethod: 'Card',
    createdAt: Date.now() + days,
  };
}

/** Made-up data for the development preview (EXPO_PUBLIC_PREVIEW=1). It is never saved. */
export function createSampleState(): PauseState {
  const empty = createEmptyState();
  return {
    ...empty,
    currency: 'INR',
    budget: { ...empty.budget, startingBalance: 12000, startingSavings: 25000, monthlyIncome: 45000 },
    transactions: [
      sampleTx('s1', 0, 340, 'Food', 'Lunch with friends'),
      sampleTx('s2', -1, 1200, 'Transport', 'Metro card'),
      sampleTx('s3', -3, 2890, 'Shopping', 'Running shoes'),
      sampleTx('s4', -5, 45000, 'Salary', 'December salary'),
      sampleTx('s5', -6, 6500, 'Bills', 'Electricity and water'),
      sampleTx('s6', -8, 4000, 'Freelance Income', 'Logo design'),
      sampleTx('s7', -34, 45000, 'Salary', 'November salary'),
      sampleTx('s8', -36, 18200, 'Bills', 'Rent share'),
    ],
    goals: [
      {
        id: 'g1',
        name: 'New laptop',
        targetAmount: 80000,
        currentAmount: 32000,
        targetDate: dayOffset(150),
        category: 'Tech',
        createdAt: 0,
      },
      {
        id: 'g2',
        name: 'Goa trip',
        targetAmount: 20000,
        currentAmount: 15500,
        targetDate: dayOffset(60),
        category: 'Travel',
        createdAt: 0,
      },
    ],
    subscriptions: [
      {
        id: 'u1',
        name: 'Music plan',
        monthlyCost: 119,
        renewalDate: dayOffset(4),
        category: 'Music',
        active: true,
        usageRating: 'frequent',
      },
      {
        id: 'u2',
        name: 'Streaming plan',
        monthlyCost: 649,
        renewalDate: dayOffset(12),
        category: 'Entertainment',
        active: true,
        usageRating: 'rarely',
        notes: 'Compare with the mobile plan',
      },
    ],
    waiting: [
      {
        id: 'w1',
        item: 'Wireless headphones',
        price: 4500,
        essential: false,
        verdict: 'wait',
        reason: 'This equals several days of your daily allowance.',
        createdAt: Date.now() - 3_600_000,
        unlockAt: Date.now() + 82_800_000,
      },
    ],
  };
}
