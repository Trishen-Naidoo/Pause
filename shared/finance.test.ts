import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { toCoachHistory } from './coach.ts';
import { createEmptyState } from './emptyState.ts';
import { computeFinances, computeGoalSchedule, formatMoney, type ComputedFinances } from './finance.ts';
import type { BudgetPlan, SavingsGoal, Transaction } from './types.ts';

function tx(date: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    id: `${date}-${amount}-${extra.category ?? 'Food'}`,
    type: 'expense',
    category: 'Food',
    amount,
    description: 'test',
    date,
    paymentMethod: 'Card',
    createdAt: 0,
    ...extra,
  };
}

const salary = (date: string, amount: number): Transaction =>
  tx(date, amount, { type: 'income', category: 'Salary' });

const SPLIT = { savingsPct: 30, personalPct: 50, emergencyPct: 20 };

function finances(transactions: Transaction[], budget: Partial<BudgetPlan> = {}): ComputedFinances {
  const empty = createEmptyState();
  return computeFinances({
    ...empty,
    budget: { ...empty.budget, ...SPLIT, startingBalance: 1000, monthlyIncome: 10_000, ...budget },
    transactions,
  });
}

beforeEach(() => mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 15) }));
afterEach(() => mock.timers.reset());

describe('balances', () => {
  test('add salary for every month it was received', () => {
    const f = finances(
      ['2026-01', '2026-02', '2026-03'].flatMap((m) => [salary(`${m}-01`, 10_000), tx(`${m}-10`, 4000)]),
    );
    assert.equal(f.personalBalance, 1000 + 3 * (5000 - 4000));
    assert.equal(f.savingsBalance, 9000);
    assert.equal(f.emergencyBalance, 6000);
  });

  test('do not include income that is only expected', () => {
    assert.equal(finances([]).personalBalance, 1000);
  });

  test('take each expense from its chosen account', () => {
    const f = finances([
      salary('2026-03-01', 10_000),
      tx('2026-03-02', 100),
      tx('2026-03-02', 200, { debitAccount: 'savings' }),
      tx('2026-03-02', 300, { debitAccount: 'emergency' }),
    ]);
    assert.deepEqual([f.personalBalance, f.savingsBalance, f.emergencyBalance], [5900, 2800, 1700]);
  });
});

describe('monthly budget', () => {
  test('uses planned income before salary arrives, without counting it twice after', () => {
    assert.equal(finances([]).monthlyIncome, 10_000);
    assert.equal(finances([salary('2026-03-01', 10_000)]).monthlyIncome, 10_000);
    assert.equal(finances([salary('2026-03-01', 4000)]).monthlyIncome, 10_000);
    assert.equal(finances([salary('2026-03-01', 12_000)]).monthlyIncome, 12_000);
  });

  test('adds other income on top of planned income', () => {
    const other = tx('2026-03-05', 2000, { type: 'income', category: 'Freelance Income' as Transaction['category'] });
    assert.equal(finances([other]).monthlyIncome, 12_000);
  });
});

test('computeGoalSchedule works out weekly savings', () => {
  const goal: SavingsGoal = {
    id: 'g',
    name: 'x',
    targetAmount: 1000,
    currentAmount: 500,
    targetDate: '2026-04-12',
    category: 'Tech',
    createdAt: 0,
  };
  const s = computeGoalSchedule(goal);
  assert.deepEqual([s.pct, s.daysLeft, s.requiredWeekly], [50, 28, 125]);
});

test('formatMoney uses Indian digit grouping for rupees', () => {
  assert.match(formatMoney(150000, 'INR'), /1,50,000/);
});

test('toCoachHistory leaves out the welcome message and old chats', () => {
  const now = Date.UTC(2027, 0, 1);
  const history = toCoachHistory([
    { id: 'old', role: 'user', text: 'names', timestamp: Date.UTC(2026, 11, 25) },
    { id: 'welcome', role: 'assistant', text: 'hi', timestamp: now },
    { id: 'new', role: 'user', text: 'question', timestamp: now },
  ]);
  assert.deepEqual(history, [{ role: 'user', text: 'question' }]);
});
