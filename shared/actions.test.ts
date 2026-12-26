import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  applyQuickSetup,
  createPurchase,
  createWaitingItem,
  revertSweep,
  skipPurchase,
  sweepUnused,
  toggleChallenge,
  upsertById,
} from './actions.ts';
import { parseAmount } from './amount.ts';
import { exportTransactionsCSV } from './csv.ts';
import { createEmptyState } from './emptyState.ts';
import type { BeforeYouBuyResult, PauseState, SavingsGoal } from './types.ts';

const goal: SavingsGoal = {
  id: 'g1',
  name: 'Laptop',
  targetAmount: 1000,
  currentAmount: 100,
  targetDate: '2027-01-01',
  category: 'Tech',
  createdAt: 0,
};

const withGoal = (): PauseState => ({ ...createEmptyState(), goals: [goal] });

describe('sweeping unused allowance', () => {
  test('moves money into savings and the first goal, and can be undone', () => {
    const start = withGoal();
    const swept = sweepUnused(start, 49.6, []);
    assert.equal(swept?.amount, 50);
    assert.equal(swept?.state.budget.sweptToSavings, 50);
    assert.equal(swept?.goal?.currentAmount, 150);

    const undone = revertSweep(swept!.state, swept!.history);
    assert.deepEqual(undone?.state, start);
    assert.deepEqual(undone?.history, []);
  });

  test('undoes only the last of several sweeps', () => {
    const one = sweepUnused(withGoal(), 50, [])!;
    const two = sweepUnused(one.state, 70, one.history)!;
    assert.equal(two.amount, 20);
    const undone = revertSweep(two.state, two.history)!;
    assert.equal(undone.state.budget.sweptToSavings, 50);
    assert.deepEqual(undone.history, one.history);
  });

  test('does not change a goal that did not receive the sweep', () => {
    const swept = sweepUnused(createEmptyState(), 50, [])!;
    const undone = revertSweep({ ...swept.state, goals: [goal] }, swept.history)!;
    assert.equal(undone.goal, null);
    assert.equal(undone.state.goals[0].currentAmount, 100);
  });

  test('does not move the same allowance twice in one day', () => {
    const one = sweepUnused(withGoal(), 50, [])!;
    assert.equal(sweepUnused(one.state, 50, one.history), null);
    const yesterday = [{ amount: 50, goalId: null, date: '2020-01-01' }];
    assert.equal(sweepUnused(withGoal(), 50, yesterday)?.amount, 50);
  });

  test('does nothing when there is nothing to move', () => {
    assert.equal(sweepUnused(withGoal(), -5, []), null);
    assert.equal(revertSweep(withGoal(), []), null);
  });
});

describe('purchase decisions', () => {
  const result = {
    item: 'Shoes',
    price: 80,
    essential: false,
    verdict: 'wait',
    explanation: 'Pause first.',
  } as BeforeYouBuyResult;

  test('skipping a waiting item removes it and adds to the streak and savings', () => {
    const item = createWaitingItem(result, 1000);
    const state = skipPurchase({ ...createEmptyState(), waiting: [item] }, 80, item.id);
    assert.deepEqual(state.waiting, []);
    assert.deepEqual(
      [state.gamification.streakDays, state.gamification.skippedCount, state.gamification.skippedSavingsTotal],
      [1, 1, 80]
    );
  });

  test('a waiting item unlocks after 24 hours', () => {
    assert.equal(createWaitingItem(result, 1000).unlockAt, 1000 + 86_400_000);
  });

  test('buying records an expense in the matching category', () => {
    assert.equal(createPurchase('Shoes', 80, false).category, 'Shopping');
    assert.equal(createPurchase('Rent', 80, true).category, 'Bills');
  });
});

test('applyQuickSetup ignores negative and unreadable numbers', () => {
  const { budget } = applyQuickSetup(createEmptyState(), 500, -10, NaN);
  assert.deepEqual([budget.startingBalance, budget.startingSavings, budget.monthlyIncome], [500, 0, 0]);
  assert.deepEqual(budget.incomeSources, []);
});

test('upsertById replaces an existing item and adds a new one first', () => {
  const list = [{ id: 'a', n: 1 }];
  assert.deepEqual(upsertById(list, { id: 'a', n: 2 }), [{ id: 'a', n: 2 }]);
  assert.deepEqual(upsertById(list, { id: 'b', n: 3 }).map((x) => x.id), ['b', 'a']);
});

test('toggleChallenge switches only the chosen challenge', () => {
  const completed = toggleChallenge(createEmptyState(), 'ch-2').gamification.challenges.map((c) => c.completed);
  assert.deepEqual(completed, [false, true, false]);
});

test('parseAmount reads the number formats people type', () => {
  const cases: [string, number][] = [
    ['1500', 1500],
    ['1,500.50', 1500.5],
    ['1,50,000', 150000],
    ['12,5', 12.5],
    [' 20 ', 20],
  ];
  for (const [text, expected] of cases) assert.equal(parseAmount(text), expected);
  for (const bad of ['', 'abc', '1.2.3']) assert.ok(Number.isNaN(parseAmount(bad)));
});

test('CSV export escapes quotes and disarms formulas', () => {
  const tx = createPurchase('=HYPERLINK("x")', 5, false);
  const csv = exportTransactionsCSV({ ...createEmptyState(), transactions: [tx] });
  assert.match(csv.split('\n')[1], /"'=HYPERLINK\(""x""\)"/);
});
