import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { toCoachHistory } from './coach.ts';
import { createEmptyState } from './emptyState.ts';
import {
  applyRecurringIncomeDeltaToBudget,
  buildAutoFixedIncomeTransaction,
  computeFinances,
  computeGoalSchedule,
  formatMoney,
  getEffectivePayday,
  getRecurringIncomeDelta,
  shouldAutoLogFixedIncome,
  type ComputedFinances,
} from './finance.ts';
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
    budget: {
      ...empty.budget,
      ...SPLIT,
      startingBalance: 1000,
      monthlyIncome: 10_000,
      splitMonthlyIncome: false,
      ...budget,
    },
    transactions,
  });
}

beforeEach(() => mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 15) }));
afterEach(() => mock.timers.reset());

describe('balances and split allocation', () => {
  test('splits logged salary across accounts and respects starting balance', () => {
    const f = finances(
      ['2026-01', '2026-02', '2026-03'].flatMap((m) => [salary(`${m}-01`, 10_000), tx(`${m}-10`, 4000)])
    );
    assert.equal(f.personalBalance, 1000 + 3 * (5000 - 4000));
    assert.equal(f.savingsBalance, 9000);
    assert.equal(f.emergencyBalance, 6000);
  });

  test('splits planned monthly income only when splitMonthlyIncome is enabled', () => {
    const noSplit = finances([]);
    assert.deepEqual([noSplit.personalBalance, noSplit.savingsBalance, noSplit.emergencyBalance], [1000, 0, 0]);

    const withSplit = finances([], { splitMonthlyIncome: true });
    assert.deepEqual([withSplit.personalBalance, withSplit.savingsBalance, withSplit.emergencyBalance], [6000, 3000, 2000]);
  });

  test('debits expenses from their selected account', () => {
    const f = finances([
      salary('2026-03-01', 10_000),
      tx('2026-03-02', 100),
      tx('2026-03-02', 200, { debitAccount: 'savings' }),
      tx('2026-03-02', 300, { debitAccount: 'emergency' }),
    ]);
    assert.deepEqual([f.personalBalance, f.savingsBalance, f.emergencyBalance], [5900, 2800, 1700]);
  });

  test('includes startingEmergency in emergencyBalance independently of personal and savings', () => {
    const f = finances(
      [tx('2026-03-02', 500, { debitAccount: 'emergency' })],
      { startingEmergency: 5000, startingSavings: 3000, monthlyIncome: 0 }
    );
    assert.deepEqual([f.personalBalance, f.savingsBalance, f.emergencyBalance], [1000, 3000, 4500]);
  });

  test('computes auto daily allowance as personal / 4 / 7 and supports custom limits', () => {
    const f = finances([], { startingBalance: 4000, monthlyIncome: 0 });
    assert.equal(f.autoWeeklyAllowance, 1000);
    assert.equal(f.autoDailyAllowance, 143);

    const customDaily = finances([], {
      startingBalance: 4000,
      monthlyIncome: 0,
      allowanceMode: 'daily',
      customAllowanceAmount: 250,
    });
    assert.equal(customDaily.dailyAllowance, 250);
    assert.equal(customDaily.weeklyAllowance, 1750);
  });

  test('one-time income updates account balances without changing fixed monthlyIncome', () => {
    const f = finances(
      [
        tx('2026-03-05', 5000, {
          type: 'income',
          category: 'Freelance Income',
          incomeFrequency: 'one_time',
          skipAllocation: true,
          targetAccount: 'savings',
        }),
        tx('2026-03-10', 2000, {
          type: 'income',
          category: 'Salary',
          incomeFrequency: 'monthly',
        }),
      ],
      { monthlyIncome: 10_000, splitMonthlyIncome: false }
    );
    // Dashboard monthlyIncome = fixed 10,000 + monthly-frequency 2,000 (ignores 5,000 one-time)
    assert.equal(f.monthlyIncome, 12_000);
    assert.equal(f.txOneTimeIncome, 5000);
    assert.equal(f.txRecurringMonthlyIncome, 2000);
    // One-time 5,000 still credited to Total savings account + 30% of 2,000 = 5,600
    assert.equal(f.savingsBalance, 5600);
    // Personal = starting 1,000 + 50% of 2,000 = 2,000
    assert.equal(f.personalBalance, 2000);
  });
});

describe('auto-log fixed recurring income on payday', () => {
  test('clamps payday to the last day of shorter months and leap years', () => {
    assert.equal(getEffectivePayday(31, 2026, 1), 28); // Feb 2026
    assert.equal(getEffectivePayday(31, 2028, 1), 29); // Leap Feb 2028
    assert.equal(getEffectivePayday(31, 2026, 3), 30); // Apr 2026
    assert.equal(getEffectivePayday(15, 2026, 2), 15); // Mar 2026
  });

  test('triggers once on or after payday and skips before payday or after logging', () => {
    const empty = createEmptyState();
    const baseState = {
      ...empty,
      budget: {
        ...empty.budget,
        ...SPLIT,
        monthlyIncome: 10_000,
        splitMonthlyIncome: true,
        autoLogFixedIncome: true,
        paydayDay: 25,
      },
    };

    // Before payday (Mar 24)
    assert.equal(shouldAutoLogFixedIncome(baseState, new Date(2026, 2, 24)), null);

    // On payday (Mar 25)
    const logged = shouldAutoLogFixedIncome(baseState, new Date(2026, 2, 25));
    assert.ok(logged);
    assert.equal(logged.id, 'auto-salary-2026-03');
    assert.equal(logged.date, '2026-03-25');
    assert.equal(logged.amount, 10_000);
    assert.equal(logged.incomeFrequency, 'monthly');
    assert.equal(logged.skipAllocation, undefined);

    // Already logged this month via transaction ID
    assert.equal(
      shouldAutoLogFixedIncome({ ...baseState, transactions: [logged] }, new Date(2026, 2, 28)),
      null
    );

    // Already logged this month via lastAutoPaydayMonth (even if manually deleted)
    assert.equal(
      shouldAutoLogFixedIncome(
        { ...baseState, budget: { ...baseState.budget, lastAutoPaydayMonth: '2026-03' } },
        new Date(2026, 2, 28)
      ),
      null
    );

    // Disabled or zero income never logs
    assert.equal(
      shouldAutoLogFixedIncome(
        { ...baseState, budget: { ...baseState.budget, autoLogFixedIncome: false } },
        new Date(2026, 2, 28)
      ),
      null
    );
    assert.equal(
      shouldAutoLogFixedIncome(
        { ...baseState, budget: { ...baseState.budget, monthlyIncome: 0 } },
        new Date(2026, 2, 28)
      ),
      null
    );
  });

  test('never double-counts monthlyIncome or balances across months', () => {
    const empty = createEmptyState();
    const budget: Partial<BudgetPlan> = {
      ...SPLIT,
      startingBalance: 0,
      monthlyIncome: 10_000,
      splitMonthlyIncome: true,
      autoLogFixedIncome: true,
      paydayDay: 10,
    };

    // Before payday: Dashboard shows fixed 10,000; balances wait for payday tx (0)
    const before = finances([], budget);
    assert.equal(before.monthlyIncome, 10_000);
    assert.deepEqual([before.personalBalance, before.savingsBalance, before.emergencyBalance], [0, 0, 0]);

    // After 2 monthly auto-logs (Feb + Mar): balances are exact 2x split, Dashboard monthlyIncome stays 1x (10,000)
    const febTx = buildAutoFixedIncomeTransaction({ ...empty.budget, ...budget }, '2026-02', new Date(2026, 1, 10))!;
    const marTx = buildAutoFixedIncomeTransaction({ ...empty.budget, ...budget }, '2026-03', new Date(2026, 2, 10))!;
    const after = finances([febTx, marTx], budget);
    assert.equal(after.monthlyIncome, 10_000);
    assert.deepEqual(
      [after.personalBalance, after.savingsBalance, after.emergencyBalance],
      [10_000, 6000, 4000]
    );
  });

  test('never auto-repeats one-time income and honors paydayTargetAccount when unsplit', () => {
    const empty = createEmptyState();
    const state = {
      ...empty,
      budget: {
        ...empty.budget,
        ...SPLIT,
        monthlyIncome: 8000,
        splitMonthlyIncome: false,
        autoLogFixedIncome: true,
        paydayDay: 15,
        paydayTargetAccount: 'savings' as const,
      },
      transactions: [
        tx('2026-03-05', 50_000, {
          type: 'income',
          category: 'Freelance Income',
          incomeFrequency: 'one_time',
          skipAllocation: true,
          targetAccount: 'personal',
        }),
      ],
    };

    const autoTx = shouldAutoLogFixedIncome(state, new Date(2026, 2, 15));
    assert.ok(autoTx);
    assert.equal(autoTx.amount, 8000); // only fixed monthlyIncome, never 50,000 one-time
    assert.equal(autoTx.skipAllocation, true);
    assert.equal(autoTx.targetAccount, 'savings');

    const f = finances([...state.transactions, autoTx], state.budget);
    assert.equal(f.monthlyIncome, 8000);
    assert.equal(f.savingsBalance, 8000);
    assert.equal(f.personalBalance, 50_000); // startingBalance 0 + 50,000 one-time
  });

  test('syncs manual recurring income transactions into Planned monthly income with zero double-counting', () => {
    const empty = createEmptyState();
    const initialBudget: BudgetPlan = {
      ...empty.budget,
      ...SPLIT,
      startingBalance: 0,
      monthlyIncome: 10_000,
      splitMonthlyIncome: true,
    };

    // Add a recurring monthly income tx (tx-rec-*) for 5,000
    const recTx = tx('2026-03-10', 5000, {
      id: 'tx-rec-1',
      type: 'income',
      category: 'Salary',
      incomeFrequency: 'monthly',
    });
    const deltaAdd = getRecurringIncomeDelta(undefined, recTx);
    assert.equal(deltaAdd, 5000);
    const budgetAfterAdd = applyRecurringIncomeDeltaToBudget(initialBudget, deltaAdd);
    assert.equal(budgetAfterAdd.monthlyIncome, 15_000);

    const fAdd = finances([recTx], budgetAfterAdd);
    // Dashboard monthlyIncome is exact 15,000 (not 20,000)
    assert.equal(fAdd.monthlyIncome, 15_000);
    // Balances reflect exact 50/30/20 split of 15,000 (not 20,000)
    assert.deepEqual(
      [fAdd.personalBalance, fAdd.savingsBalance, fAdd.emergencyBalance],
      [7500, 4500, 3000]
    );

    // Edit amount 5,000 -> 8,000
    const recEdited = { ...recTx, amount: 8000 };
    const deltaEdit = getRecurringIncomeDelta(recTx, recEdited);
    assert.equal(deltaEdit, 3000);
    const budgetAfterEdit = applyRecurringIncomeDeltaToBudget(budgetAfterAdd, deltaEdit);
    assert.equal(budgetAfterEdit.monthlyIncome, 18_000);

    // Switch to one-time income
    const asOneTime = { ...recEdited, incomeFrequency: 'one_time' as const };
    const deltaSwitch = getRecurringIncomeDelta(recEdited, asOneTime);
    assert.equal(deltaSwitch, -8000);
    const budgetAfterSwitch = applyRecurringIncomeDeltaToBudget(budgetAfterEdit, deltaSwitch);
    assert.equal(budgetAfterSwitch.monthlyIncome, 10_000);

    // Deleting an auto-salary-* tx must NEVER reduce Planned monthly income
    const autoTx = buildAutoFixedIncomeTransaction(budgetAfterSwitch, '2026-03', new Date(2026, 2, 1))!;
    assert.equal(getRecurringIncomeDelta(autoTx, undefined), 0);
  });
});

test('computeGoalSchedule works out weekly savings independently of savings balance', () => {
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
