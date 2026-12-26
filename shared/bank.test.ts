import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { categorizeBankTransaction, prepareBankReview, sortInstitutions, type BankTransaction } from './bank.ts';
import { DEMO_INSTITUTIONS, getDemoTransactions } from './demoBank.ts';
import type { Transaction } from './types.ts';

const bankTx = (changes: Partial<BankTransaction> = {}): BankTransaction => ({
  id: 'a1',
  date: '2026-12-10',
  type: 'expense',
  amount: 250,
  description: 'Supermarket',
  ...changes,
});

const manualTx = (changes: Partial<Transaction> = {}): Transaction => ({
  id: 'tx-1',
  type: 'expense',
  category: 'Food',
  amount: 250,
  description: 'Weekly shop',
  date: '2026-12-09',
  paymentMethod: 'Card',
  createdAt: 1,
  ...changes,
});

describe('prepareBankReview', () => {
  test('turns bank payments into Pause transactions, newest first', () => {
    const review = prepareBankReview([bankTx(), bankTx({ id: 'a2', date: '2026-12-12', type: 'income', description: 'Salary' })], [], []);
    assert.deepEqual(
      review.map(({ transaction: tx }) => [tx.id, tx.category, tx.debitAccount]),
      [
        ['bank-a2', 'Salary', undefined],
        ['bank-a1', 'Food', 'personal'],
      ]
    );
  });

  test('leaves out payments already added or dismissed, and repeats', () => {
    const existing = [manualTx({ id: 'bank-a1', amount: 999 })];
    const incoming = [bankTx(), bankTx({ id: 'a2' }), bankTx({ id: 'a3' }), bankTx({ id: 'a3' })];
    assert.deepEqual(
      prepareBankReview(incoming, existing, ['bank-a2']).map((item) => item.transaction.id),
      ['bank-a3']
    );
  });

  test('flags one bank payment for each matching hand-written transaction', () => {
    const review = prepareBankReview([bankTx(), bankTx({ id: 'a2' })], [manualTx()], []);
    assert.deepEqual(review.map((item) => item.likelyDuplicateOf), ['Weekly shop', null]);
  });

  test('does not flag different amounts, types or distant dates', () => {
    const others = [manualTx({ amount: 251 }), manualTx({ type: 'income' }), manualTx({ date: '2026-12-01' })];
    assert.equal(prepareBankReview([bankTx()], others, [])[0].likelyDuplicateOf, null);
  });

  test('ignores broken records', () => {
    const broken = [
      bankTx({ amount: Number.NaN }),
      bankTx({ amount: -5 }),
      bankTx({ id: '../x' }),
      bankTx({ date: 'today' }),
    ];
    assert.deepEqual(prepareBankReview(broken, [], []), []);
  });
});

test('categorizeBankTransaction falls back to Other', () => {
  assert.equal(categorizeBankTransaction('expense', 'XYZ 123'), 'Other');
  assert.equal(categorizeBankTransaction('expense', 'Metro card'), 'Transport');
  assert.equal(categorizeBankTransaction('income', 'Client invoice'), 'Freelance Income');
});

test('sortInstitutions puts banks in both countries first', () => {
  assert.equal(sortInstitutions([...DEMO_INSTITUTIONS].reverse())[0].id, 'demo-in-mu');
});

test('demo transactions repeat exactly, stay in range and are limited in length', () => {
  const first = getDemoTransactions('demo-in', 'INR', '2026-12-01', '2026-12-26');
  assert.deepEqual(first, getDemoTransactions('demo-in', 'INR', '2026-12-01', '2026-12-26'));
  assert.ok(first.length > 5 && first.every((tx) => tx.date >= '2026-12-01' && tx.date <= '2026-12-26'));
  assert.equal(new Set(first.map((tx) => tx.id)).size, first.length);
  assert.ok(getDemoTransactions('demo-in', 'INR', '1990-01-01', '2026-12-26').every((tx) => tx.date >= '2026-09-01'));
  assert.deepEqual(getDemoTransactions('demo-in', 'INR', '2027-01-01', '2026-12-26'), []);
});
