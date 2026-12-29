import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  getCardSpending,
  getPaidThisMonth,
  getPayoffMonth,
  getPurchaseImpact,
  getRecentPurchases,
  orderDebts,
  planPayoff,
  validateDebt,
  type Debt,
} from './debt.ts';
import type { Transaction } from './types.ts';

const debt = (change: Partial<Debt> = {}): Debt => ({
  id: 'a',
  name: 'Blue card',
  kind: 'card',
  balance: 1000,
  annualRate: 0,
  minimumPayment: 100,
  ...change,
});

const tx = (change: Partial<Transaction> = {}): Transaction => ({
  id: 't',
  type: 'expense',
  category: 'Shopping',
  amount: 50,
  description: 'Shoes',
  date: '2026-12-10',
  paymentMethod: 'Card',
  createdAt: 0,
  ...change,
});

const TODAY = '2026-12-29';

describe('planPayoff', () => {
  test('clears an interest-free debt with the minimum', () => {
    const plan = planPayoff([debt()], 'avalanche', 0);
    assert.equal(plan.months, 10);
    assert.equal(plan.totalInterest, 0);
    assert.deepEqual(plan.cleared, [{ id: 'a', month: 10 }]);
    assert.equal(plan.balances[1], 900);
  });

  test('adds monthly interest before the payment', () => {
    const plan = planPayoff([debt({ annualRate: 12 })], 'avalanche', 0);
    assert.equal(plan.balances[1], 910);
    // 1000 at 1% a month with payments of 100 takes 11 months.
    assert.equal(plan.months, 11);
    assert.ok(Math.abs(plan.totalInterest - 58.98) < 0.05, String(plan.totalInterest));
  });

  test('extra money shortens the plan and lowers interest', () => {
    const slow = planPayoff([debt({ annualRate: 24 })], 'avalanche', 0);
    const fast = planPayoff([debt({ annualRate: 24 })], 'avalanche', 100);
    assert.ok(fast.months! < slow.months!);
    assert.ok(fast.totalInterest < slow.totalInterest);
  });

  test('moves a cleared debt’s payment to the next debt', () => {
    const debts = [debt({ balance: 100 }), debt({ id: 'b', balance: 1000 })];
    // 200 a month in total: 1,100 owed takes 6 months instead of 10.
    assert.equal(planPayoff(debts, 'snowball', 0).months, 6);
  });

  test('has no end date when payments do not cover the interest', () => {
    assert.equal(planPayoff([debt({ annualRate: 100, minimumPayment: 10 })], 'avalanche', 0).months, null);
  });

  test('handles having no debts', () => {
    assert.deepEqual(planPayoff([], 'avalanche', 100), { months: 0, totalInterest: 0, cleared: [], balances: [0] });
  });

  test('never changes the debts it is given', () => {
    const debts = Object.freeze([Object.freeze(debt()), Object.freeze(debt({ id: 'b', annualRate: 30 }))]);
    const before = JSON.stringify(debts);
    planPayoff(debts, 'avalanche', 50, 20);
    assert.equal(JSON.stringify(debts), before);
  });
});

test('orders debts by rate or by balance', () => {
  const debts = [debt({ balance: 50, annualRate: 5 }), debt({ id: 'b', balance: 900, annualRate: 30 })];
  assert.deepEqual(orderDebts(debts, 'avalanche').map((d) => d.id), ['b', 'a']);
  assert.deepEqual(orderDebts(debts, 'snowball').map((d) => d.id), ['a', 'b']);
});

test('shows what a purchase amount would do for the debt', () => {
  const debts = [debt({ annualRate: 24 })];
  const impact = getPurchaseImpact(debts, 'avalanche', 0, 300);
  assert.ok(impact && impact.monthsSooner >= 3 && impact.interestSaved > 0);
  assert.equal(getPurchaseImpact([debt({ annualRate: 100, minimumPayment: 1 })], 'avalanche', 0, 5), null);
});

describe('validateDebt', () => {
  const good = { name: ' Blue card ', kind: 'card', balance: '1,200.50', annualRate: '18.5', minimumPayment: 40 };

  test('accepts and cleans good input, and drops unknown fields', () => {
    assert.deepEqual(validateDebt({ ...good, isAdmin: true }).value, {
      name: 'Blue card',
      kind: 'card',
      balance: 1200.5,
      annualRate: 18.5,
      minimumPayment: 40,
    });
  });

  for (const change of [
    { name: '  ' },
    { name: 'x'.repeat(81) },
    { kind: 'mortgage' },
    { balance: '-5' },
    { balance: '1e9' },
    { balance: 0 },
    { balance: Number.NaN },
    { annualRate: '101' },
    { annualRate: '' },
    { minimumPayment: '10; DROP TABLE users' },
  ]) {
    test(`rejects ${JSON.stringify(change).slice(0, 50)}`, () => {
      const field = Object.keys(change)[0];
      const { value, errors } = validateDebt({ ...good, ...change });
      assert.equal(value, null);
      assert.deepEqual(Object.keys(errors ?? {}), [field]);
    });
  }

  test('rejects input that is not an object', () => {
    assert.equal(validateDebt(null).value, null);
    assert.equal(validateDebt('debt').value, null);
  });
});

describe('purchases', () => {
  const list = [
    tx({ id: '1', amount: 20 }),
    tx({ id: '2', amount: 90 }),
    tx({ id: '3', category: 'Food' }),
    tx({ id: '4', description: 'BLUE CARD payment', category: 'Other', amount: 100, paymentMethod: 'Bank transfer' }),
    tx({ id: '5', date: '2026-10-01' }),
    tx({ id: '6', date: '2027-01-01' }),
    tx({ id: '7', type: 'income', category: 'Other' }),
    tx({ id: '8', description: 'Car loan payment', category: 'Other' }),
  ];

  test('lists recent non-essential purchases, without debt payments', () => {
    assert.deepEqual(getRecentPurchases(list, [debt()], TODAY).map((item) => item.id), ['2', '1']);
  });

  test('adds up card spending and debt payments this month', () => {
    assert.equal(getCardSpending(list, [debt()], TODAY), 160);
    assert.equal(getPaidThisMonth(list, debt(), TODAY), 100);
  });

  test('leaves out bank payments, which may not be card payments', () => {
    assert.equal(getCardSpending([tx({ id: 'bank-1', description: 'Flat rent' })], [], TODAY), 0);
  });

  test('matches a debt name only as whole words', () => {
    const paid = (name: string, description: string) =>
      getPaidThisMonth([tx({ description })], debt({ name }), TODAY);
    assert.equal(paid('Car', 'Carrefour'), 0);
    assert.equal(paid('Car', 'car, December'), 50);
    assert.equal(paid('Card (blue)', 'Paid card (blue)'), 50);
  });
});

test('names the payoff month', () => {
  assert.equal(getPayoffMonth(0, TODAY), 'December 2026');
  assert.equal(getPayoffMonth(14, TODAY), 'February 2028');
});
